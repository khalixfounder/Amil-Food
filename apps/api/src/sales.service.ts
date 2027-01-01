import { D, sumBy, m2, q6, bad, conflict, denied, notFound, one, nextNo, emit, audit, setting, currentRate, notify, notifyStaff, requestApproval, type Q, type Row, type Staff } from './core.ts';
import * as stock from './stock.service.ts';
import * as money from './money.service.ts';
import { fiscalSale, fiscalReturn } from './tax.service.ts';
import { FIXED_UNITS } from '@amil/shared';

/** Narx: shaxsiy → ulgurji pog'ona (tasdiqlangan kompaniya) → asosiy; aksiya arzonroq bo'lsa o'sha. */
export async function priceOf(q: Q, p: Row, qty: string, company: string | null, rate: string) {
  const uzs = (v: string, cur: string) => (cur === 'USD' ? D(v).mul(rate) : D(v)); if (p.price == null) return null;
  const list = uzs(p.price, p.price_currency); let price = list, kind = 'base';
  if (company) {
    const [c] = await q('select status from companies where id=$1', [company]);
    if (c?.status === 'approved') {
      const [t] = await q('select price from price_tiers where product_id=$1 and min_qty<=$2 order by min_qty desc limit 1', [p.id, qty]); if (t) { price = uzs(t.price, p.price_currency); kind = 'tier'; }
      const [s] = await q('select price,currency from customer_prices where company_id=$1 and product_id=$2 and (valid_to is null or valid_to>=current_date)', [company, p.id]); if (s) { price = uzs(s.price, s.currency); kind = 'personal'; }
    }
  }
  const [a] = await q('select percent from promotions where product_id=$1 and now() between starts_at and ends_at order by percent desc limit 1', [p.id]);
  if (a) { const x = list.mul(D(100).minus(a.percent)).div(100); if (x.lt(price)) { price = x; kind = 'promo'; } }
  return { list: m2(list), price: m2(price), kind };
}
export async function unitFactor(q: Q, product: string, unit: string): Promise<string> {
  const [u] = await q('select factor from product_units where product_id=$1 and unit=$2 and active and valid_from<=current_date order by valid_from desc,id desc limit 1', [product, unit]);
  if (u) return u.factor; if (FIXED_UNITS[unit]) return String(FIXED_UNITS[unit]);
  if (unit === 'l') { const [p] = await q('select density from products where id=$1', [product]); if (p?.density) return p.density; }
  throw bad(`“${unit}” birligi bu mahsulotda yo‘q`, 'UNIT');
}
export type Line = { productId: string; unit: string; qty: string; price?: string; expected?: string };
export type OrderIn = { channel: 'site' | 'bot' | 'pos' | 'manager'; company: string | null; contact: string | null; warehouse: number; lines: Line[]; method: string; delivery?: string; address?: string; comment?: string; due?: string | null; staff?: Staff | null; shift?: string | null; key?: string | null; guest?: boolean; approval?: string | null; offlineShift?: string | null };

/** Raqamini botda tasdiqlagan mijozga xabarlar Telegramga boradi. */
export async function linkTelegram(q: Q, phone: string) {
  const [c] = await q('select chat_id,lang from bot_chats where phone=$1 and not blocked order by seen_at desc limit 1', [phone]); if (!c) return;
  await q('update contacts set telegram_id=null where telegram_id=$1 and not (phone=$2 and active)', [c.chat_id, phone]); await q("update contacts set telegram_id=$1,lang=coalesce(nullif($3,''),lang) where phone=$2 and active", [c.chat_id, phone, c.lang]);
}
/** Mijoz telefoni bo'yicha topiladi. Yangi raqam bo'lsa “Mijozlar”ga qo'shiladi, mavjud mijoz ma'lumoti ustidan yozilmaydi. */
export async function customerFor(q: Q, i: { name: string; phone: string; company?: string | null; address?: string | null; lang?: string; source: 'site' | 'bot' }): Promise<{ company: string; contact: string }> {
  await q('select pg_advisory_xact_lock(hashtextextended($1,1))', [i.phone]); const [k] = await q('select id,company_id from contacts where phone=$1 and active', [i.phone]); if (k?.company_id) return { company: k.company_id, contact: k.id };
  const [c] = await q("insert into companies(name,address,status,source) values ($1,$2,'approved',$3) returning id", [i.company || i.name, i.address ?? null, i.source]);
  const [n] = await q('insert into contacts(company_id,name,phone,lang) values ($1,$2,$3,$4) on conflict (phone) where active do update set company_id=$1,name=$2,lang=$4 returning id', [c!.id, i.name, i.phone, i.lang ?? 'uz']); await linkTelegram(q, i.phone); await emit(q, 'customer'); return { company: c!.id, contact: n!.id };
}
export async function createOrder(q: Q, i: OrderIn): Promise<Row> {
  if (!i.lines.length) throw bad('Savat bo‘sh');
  const rate = await currentRate(q); const items: Row[] = []; let needOk: string[] = [];
  for (const l of i.lines) {
    const [p] = await q('select * from products where id=$1', [l.productId]); // Saytdan olingan mahsulotni xodim kassada va buyurtmada sotaveradi, mijozning o'zi esa buyurtma bera olmaydi
    const shown = ['pos', 'manager'].includes(i.channel) ? ['published', 'draft'] : ['published']; if (!p || p.deleted_at || !shown.includes(p.status) || !p.channels.includes(i.channel === 'manager' ? 'site' : i.channel)) throw notFound('Mahsulot sotuvda yo‘q');
    const f = await unitFactor(q, p.id, l.unit); const qty = q6(D(l.qty).mul(f)); if (D(qty).lte(0)) throw bad('Miqdor noldan katta bo‘lsin');
    if ((i.channel === 'site' || i.channel === 'bot') && D(qty).lt(p.min_order)) throw bad(`${p.name.uz}: eng kam buyurtma ${D(p.min_order).toString()} kg`, 'MIN_ORDER', { productId: p.id });
    const pr = await priceOf(q, p, qty, i.guest ? null : i.company, rate); if (!pr) throw bad(`${p.name.uz}: narx qo‘yilmagan`, 'NO_PRICE');
    if (l.expected != null && !D(l.expected).eq(pr.price)) throw conflict('Narx o‘zgardi, savatni tekshiring', 'PRICE_CHANGED', { productId: p.id, price: pr.price });
    let price = pr.price;
    if (l.price != null && i.staff && !D(l.price).eq(pr.price)) {
      price = m2(l.price); const off = D(pr.price).minus(price).div(pr.price).mul(100);
      if (p.max_price && D(price).gt(p.max_price)) throw bad(`${p.name.uz}: narx yuqori chegaradan oshdi`, 'MAX_PRICE');
      if (off.gt(i.staff.max_discount)) needOk.push(`${p.name.uz}: chegirma ${off.toFixed(1)} %`);
    }
    const [cost] = await q('select b.unit_cost from batches b join batch_stock s on s.batch_id=b.id where b.product_id=$1 and s.warehouse_id=$2 and s.qty>s.quarantine order by b.expires_at limit 1', [p.id, i.warehouse]);
    const margin = D(await setting(q, 'min_margin_pct', 0)); const floor = D(p.min_price ?? 0); const costFloor = cost ? D(cost.unit_cost).mul(margin.div(100).plus(1)) : D(0);
    if (i.staff && l.price != null && D(price).lt(floor.gt(costFloor) ? floor : costFloor)) needOk.push(`${p.name.uz}: narx minimaldan past`);
    items.push({ p, unit: l.unit, f, unitQty: l.qty, qty, list: pr.list, price, total: m2(D(price).mul(qty)) });
  }
  if (needOk.length && i.staff && i.staff.rank < 90) {
    const sig = JSON.stringify(items.map((x) => [x.p.id, x.qty, x.price]));
    const [a] = i.approval ? await q("select id from approvals where id=$1 and kind='discount' and status='approved' and payload->>'sig'=$2 for update", [i.approval, sig]) : [];
    if (!a) throw conflict('Rahbar tasdig‘i kerak: ' + needOk.join('; '), 'NEED_APPROVAL', { approval: { kind: 'discount', title: needOk.join('; '), sig, amount: m2(sumBy(items, (x) => x.total)) } });
    await q("update approvals set status='used' where id=$1", [a.id]);
  }
  const subtotal = sumBy(items, (x) => x.total); const list = sumBy(items, (x) => D(x.list).mul(x.qty));
  let fee = D(0); if (i.delivery === 'delivery' && i.channel !== 'pos') { const d = await setting(q, 'delivery', { fee: 0, freeFrom: 0 }); fee = subtotal.gte(d.freeFrom) ? D(0) : D(d.fee); }
  const total = subtotal.plus(fee);
  const hold = await setting(q, 'reserve_hours', 24); const [mgr] = i.company ? await q('select manager_id from companies where id=$1', [i.company]) : [];
  const [o] = await q(`insert into orders(no,channel,company_id,contact_id,warehouse_id,status,payment_method,rate,subtotal,discount,delivery_fee,total,delivery,address,comment,due_date,manager_id,shift_id,created_by,reserve_until,idempotency_key)
    values ($1,$2,$3,$4,$5,'new',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, case when $19::int is null then null else now()+make_interval(hours=>$19::int) end,$20) returning *`,
    [await nextNo(q, i.channel === 'pos' ? 'CHK' : 'BYR'), i.channel, i.company, i.contact, i.warehouse, i.method, rate, m2(subtotal), m2(list.gt(subtotal) ? list.minus(subtotal) : 0), m2(fee), m2(total), i.delivery ?? 'pickup', i.address ?? null, i.comment ?? null, i.due ?? null, i.staff?.id ?? mgr?.manager_id ?? null, i.shift ?? null, i.staff?.id ?? null, i.channel === 'pos' ? null : hold, i.key ?? null]);
  for (const x of [...items].sort((a, b) => (a.p.id < b.p.id ? -1 : 1))) {
    const [it] = await q('insert into order_items(order_id,product_id,unit,unit_factor,unit_qty,qty,list_price,price,total) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id', [o!.id, x.p.id, x.unit, x.f, x.unitQty, x.qty, x.list, x.price, x.total]);
    if (i.offlineShift) await stock.release(q, { shift: i.offlineShift, product: x.p.id }, x.qty); // oflayn kvotadan
    await stock.reserve(q, x.p.id, i.warehouse, x.qty, { item: it!.id });
  }
  await emit(q, 'order', { id: o!.id, no: o!.no }); return o!;
}
const lockOrder = (q: Q, id: string) => one(q, 'select * from orders where id=$1 for update', [id], 'Buyurtma topilmadi');

/** Limit yoki to'lovni tekshiradi, narx va kursni muzlatadi. */
export async function confirmOrder(q: Q, id: string, staff: Staff | null, override = false): Promise<Row> {
  const o = await lockOrder(q, id); if (o.status !== 'new') throw conflict('Buyurtma allaqachon ko‘rib chiqilgan');
  if (!override) {
    let reason = '';
    if (o.payment_method === 'credit') { if (!o.company_id) throw bad('Nasiya faqat kompaniyaga beriladi'); const c = await money.creditCheck(q, o.company_id, o.total); if (!c.ok) reason = c.reason!; }
    else if (o.payment_method !== 'cash') { const [p] = await q(`select coalesce(sum(${money.LEFT}),0) v from payments p where p.direction='in' and (p.order_id=$1 or p.company_id=$2)`, [id, o.company_id]); if (D(p!.v).lt(o.total)) reason = 'To‘lov hali tushmagan'; }
    if (reason) throw conflict(reason, 'NEED_APPROVAL', { approval: { kind: 'credit_override', title: `${o.no}: ${reason}`, orderId: id, amount: o.total } });
  }
  const [r] = await q("update orders set status='confirmed',confirmed_at=now(),reserve_until=null,manager_id=coalesce(manager_id,$2) where id=$1 returning *", [id, staff?.id ?? null]);
  await audit(q, staff?.id ?? null, override ? 'order.confirm_override' : 'order.confirm', 'order', id, { status: 'new' }, { status: 'confirmed', total: o.total, rate: o.rate });
  await tellCustomer(q, r!, 'order_confirmed'); await emit(q, 'order', { id }); return r!;
}
export async function tellCustomer(q: Q, o: Row, tpl: string, extra: Row = {}, urgent = false) { if (!o.contact_id) return; const [c] = await q('select phone,telegram_id,lang from contacts where id=$1', [o.contact_id]); if (c) await notify(q, { phone: c.phone, telegram: c.telegram_id, lang: c.lang }, tpl, { no: o.no, ...extra }, urgent); }

export type ShipLine = { itemId: string; qty: string; batchId?: string; reason?: string };
/** Jo'natish: band yechiladi, FEFO bo'yicha partiyadan ayiriladi, hisob (qarz) yoziladi. */
export async function shipOrder(q: Q, id: string, user: string | null, lines?: ShipLine[]): Promise<Row> {
  const o = await lockOrder(q, id); if (!['confirmed', 'picking', 'partial'].includes(o.status)) throw conflict('Buyurtma jo‘natishga tayyor emas');
  const items = await q('select * from order_items where order_id=$1 order by product_id', [id]); let value = D(0);
  for (const it of items) {
    const left = D(it.qty).minus(it.shipped_qty); const l = lines?.find((x) => x.itemId === it.id); const qty = lines ? D(l?.qty) : left;
    if (qty.lte(0)) continue; if (qty.gt(left)) throw bad('Buyurtmadagidan ko‘p jo‘natib bo‘lmaydi'); if (l?.batchId && !l.reason?.trim()) throw bad('Boshqa partiya tanlansa, sababini yozing', 'FEFO_REASON');
    await stock.release(q, { item: it.id }, qty.toString());
    const lots = await stock.takeFefo(q, it.product_id, o.warehouse_id, q6(qty), { no: o.no, kind: 'sale', user }, l?.batchId ? { batch: l.batchId, reason: l.reason! } : undefined);
    for (const x of lots) await q('insert into sale_lots(order_item_id,batch_id,qty,unit_cost) values ($1,$2,$3,$4)', [it.id, x.batch_id, x.qty, x.unit_cost]);
    await q('update order_items set shipped_qty=shipped_qty+$2 where id=$1', [it.id, q6(qty)]);
    // Qisman jo'natishda yaxlitlash farqi yig'ilmasin: yig'ma summadan ayiramiz
    const before = m2(D(it.shipped_qty).mul(it.price)), after = m2(D(it.shipped_qty).plus(qty).mul(it.price)); value = value.plus(after).minus(before);
  }
  if (value.lte(0)) throw bad('Jo‘natiladigan miqdor kiritilmagan');
  const [n] = await q('select 1 from invoices where order_id=$1', [id]); if (!n) value = value.plus(o.delivery_fee);
  const [c] = o.company_id ? await q('select payment_days from companies where id=$1', [o.company_id]) : [];
  const due = o.due_date ?? (o.payment_method === 'credit' ? (await q('select (current_date+$1::int)::date d', [c?.payment_days ?? 14]))[0]!.d : null);
  const inv = await money.makeInvoice(q, o, m2(value), due);
  if (o.company_id) await money.useAdvance(q, o.company_id, inv, o.rate);
  const [open] = await q('select 1 from order_items where order_id=$1 and shipped_qty<qty', [id]);
  const [r] = await q('update orders set status=$2 where id=$1 returning *', [id, open ? 'partial' : 'shipped']);
  await audit(q, user, 'order.ship', 'order', id, { status: o.status }, { status: r!.status, value: m2(value), invoice: inv.no });
  if (o.channel !== 'pos') await tellCustomer(q, r!, 'order_shipped'); await emit(q, 'order', { id }); return { ...r!, invoice: inv };
}
export async function deliverOrder(q: Q, id: string, user: string | null) {
  const o = await lockOrder(q, id); if (o.status !== 'shipped') throw conflict('Buyurtma hali jo‘natilmagan');
  await q("update orders set status='delivered' where id=$1", [id]); await money.closeIfPaid(q, id); await fiscalSale(q, id, user); await audit(q, user, 'order.deliver', 'order', id); await emit(q, 'order', { id });
}
export async function cancelOrder(q: Q, id: string, reason: string, user: string | null) {
  const o = await lockOrder(q, id); if (!['new', 'confirmed', 'picking', 'partial'].includes(o.status)) throw conflict('Bu bosqichda bekor qilib bo‘lmaydi, qaytarish hujjatini oching');
  for (const it of await q('select id from order_items where order_id=$1 order by product_id', [id])) await stock.release(q, { item: it.id });
  await q('update orders set status=$2,cancel_reason=$3 where id=$1', [id, o.status === 'partial' ? 'shipped' : 'cancelled', reason]);
  await audit(q, user, 'order.cancel', 'order', id, { status: o.status }, { reason }); await tellCustomer(q, o, 'order_cancelled', { reason }); await emit(q, 'order', { id });
}
export type RetLine = { itemId: string; qty: string };
/** Qaytarish: asl buyurtma, asl narx va asl partiyaga bog'lanadi. void=true — kassada bekor qilish, tovar darrov sotuvga qaytadi. */
export async function returnItems(q: Q, id: string, lines: RetLine[], refund: 'cash' | 'advance', reason: string, user: string, opt: { void?: boolean; shift?: Row | null } = {}) {
  const o = await lockOrder(q, id); if (!['partial', 'shipped', 'delivered', 'closed'].includes(o.status)) throw conflict('Bu buyurtmadan qaytarish mumkin emas');
  if (refund === 'advance' && !o.company_id) throw bad('Avansga o‘tkazish uchun mijoz tanlangan bo‘lishi kerak'); let sum = D(0); const back: { item: string; qty: string; amount: string }[] = [];
  for (const l of [...lines].sort((a, b) => (a.itemId < b.itemId ? -1 : 1))) {
    const it = await one(q, 'select * from order_items where id=$1 and order_id=$2 for update', [l.itemId, id]); const max = D(it.shipped_qty).minus(it.returned_qty); if (D(l.qty).lte(0)) continue; if (D(l.qty).gt(max)) throw bad(`Ko‘pi bilan ${max.toString()} kg qaytariladi`);
    let left = D(l.qty);
    for (const lot of await q('select * from sale_lots where order_item_id=$1 and qty>returned_qty order by at desc,id for update', [it.id])) {
      if (left.lte(0)) break; const free = D(lot.qty).minus(lot.returned_qty); const n = left.gt(free) ? free : left;
      await stock.putBatch(q, it.product_id, lot.batch_id, o.warehouse_id, q6(n), { no: o.no, kind: opt.void ? 'void' : 'return', user, note: reason }, !opt.void); await q('update sale_lots set returned_qty=returned_qty+$2 where id=$1', [lot.id, n.toString()]); left = left.minus(n);
    }
    const amt = D(m2(D(it.returned_qty).plus(l.qty).mul(it.price))).minus(m2(D(it.returned_qty).mul(it.price))); sum = sum.plus(amt); back.push({ item: it.id, qty: l.qty, amount: m2(amt) });
    await q('update order_items set returned_qty=returned_qty+$2 where id=$1', [it.id, l.qty]);
    await q('insert into returns(no,order_id,order_item_id,qty,amount,refund,reason,user_id) values ($1,$2,$3,$4,$5,$6,$7,$8)', [await nextNo(q, 'QYT'), id, it.id, l.qty, m2(amt), refund, reason, user]);
  }
  if (sum.lte(0)) throw bad('Qaytariladigan miqdor kiritilmagan');
  // Qaytgan qiymat kredit bo'ladi: avval shu buyurtma qarzini yopadi, ortgani pul yoki avans
  const rate = await currentRate(q); const cr = await money.addPayment(q, { company: o.company_id, order: id, kind: 'return', method: 'advance', amount: m2(sum), rate, note: reason, user });
  const left = await money.allocate(q, cr.id, await q("select * from invoices where order_id=$1 and status='open' order by created_at", [id]), rate);
  if (D(left).gt(0) && refund === 'cash') await money.addPayment(q, { direction: 'out', company: o.company_id, order: id, shift: opt.shift?.id, account: await money.accountFor(q, 'cash', 'UZS', o.warehouse_id), refundOf: cr.id, kind: 'refund', method: 'cash', amount: left, rate, note: reason, user });
  if (opt.void) await q("update orders set status='cancelled',cancel_reason=$2 where id=$1", [id, reason]); await fiscalReturn(q, id, back, refund, user);
  await audit(q, user, opt.void ? 'sale.void' : 'order.return', 'order', id, null, { sum: m2(sum), refund, reason }); await emit(q, 'order', { id }); return { amount: m2(sum), refunded: refund === 'cash' ? left : '0.00' };
}

export type PosPay = { method: string; currency: 'UZS' | 'USD'; amount: string };
export type PosIn = { lines: Line[]; company: string | null; payments: PosPay[]; due?: string | null; key: string; approval?: string | null; offline?: boolean };
/** Kassadagi sotuv. Bir xil kalit bilan qayta yuborilsa, ikkinchi marta yozilmaydi. */
export async function posSale(q: Q, staff: Staff, i: PosIn): Promise<Row> {
  await q('select pg_advisory_xact_lock(hashtextextended($1,0))', [i.key]);
  const [dup] = await q('select id,created_by from orders where idempotency_key=$1', [i.key]); if (dup) { if (dup.created_by !== staff.id) throw denied(); return { ...(await receipt(q, dup.id)), duplicate: true }; }
  const shift = await money.openShift(q, staff.id); const credit = sumBy(i.payments.filter((p) => p.method === 'credit'), (p) => p.amount);
  if (i.offline && (credit.gt(0) || i.payments.some((p) => p.method === 'advance'))) throw bad('Oflaynda nasiya yopiq');
  if (credit.gt(0) && !i.company) throw bad('Nasiya uchun mijozni tanlang'); if (credit.gt(0) && !i.due) throw bad('Nasiyaga to‘lov sanasini kiriting', 'DUE_REQUIRED');
  if (i.company) { const [c] = await q('select blacklist from companies where id=$1 and deleted_at is null', [i.company]); if (!c) throw notFound('Mijoz topilmadi'); if (c.blacklist === 'block') throw conflict('Mijoz qora ro‘yxatda, sotuv yopilgan', 'BLACKLIST'); }
  const o = await createOrder(q, { channel: 'pos', company: i.company, contact: null, warehouse: shift.warehouse_id, lines: i.lines, method: credit.gt(0) ? 'credit' : i.payments[0]?.method ?? 'cash', due: credit.gt(0) ? i.due : null, staff, shift: shift.id, key: i.key, approval: i.approval, offlineShift: i.offline ? shift.id : null });
  if (credit.gt(0)) {
    const lim = D(staff.max_credit); const c = await money.creditCheck(q, i.company!, m2(credit)); const why = !c.ok ? c.reason! : staff.rank < 90 && credit.gt(lim) ? 'Nasiya summasi sizning chegarangizdan oshdi' : '';
    if (why) { const [a] = i.approval ? await q("select id from approvals where id=$1 and kind='credit' and status='approved' and payload->>'company'=$2 and amount>=$3 for update", [i.approval, i.company, m2(credit)]) : [];
      if (!a) throw conflict(why, 'NEED_APPROVAL', { approval: { kind: 'credit', title: `Nasiya: ${why}`, company: i.company, amount: m2(credit) } }); await q("update approvals set status='used' where id=$1", [a.id]); }
  }
  const val = (p: PosPay) => (p.currency === 'USD' ? D(p.amount).mul(o.rate) : D(p.amount)); const real = i.payments.filter((p) => !['credit', 'advance'].includes(p.method));
  const adv = sumBy(i.payments.filter((p) => p.method === 'advance'), (p) => p.amount); const got = sumBy(real, (p) => val(p)); const change = got.plus(credit).plus(adv).minus(o.total);
  if (change.lt(0)) throw bad(`To‘lov yetmaydi: ${m2(change.neg())} so‘m`, 'UNDERPAID'); const cash = sumBy(real.filter((p) => p.method === 'cash'), (p) => val(p));
  if (change.gt(0) && (change.gt(cash) || credit.gt(0))) throw bad('Qaytim faqat naqd puldan beriladi', 'CHANGE');
  if (adv.gt(0)) { if (!i.company) throw bad('Avans uchun mijozni tanlang'); const d = await money.debtOf(q, i.company); if (D(d.advance).lt(adv)) throw bad(`Avansda ${d.advance} so‘m bor`, 'ADVANCE'); }
  await q("update orders set status='confirmed',confirmed_at=now() where id=$1", [o.id]);
  // To'lovlar hisobdan oldin yozilsa, jo'natishda avans sifatida yopiladi; mijozsiz sotuvda esa qo'lda yopamiz
  const pays: Row[] = []; for (const p of real) pays.push(await money.addPayment(q, { company: i.company, order: o.id, shift: shift.id, account: await money.accountFor(q, p.method, p.currency, shift.warehouse_id), method: p.method, currency: p.currency, amount: p.amount, rate: o.rate, user: staff.id }));
  if (change.gt(0)) { let left = change; for (const p of pays.filter((x) => x.method === 'cash')) { if (left.lte(0)) break; const n = left.gt(p.amount_uzs) ? D(p.amount_uzs) : left; await money.addPayment(q, { direction: 'out', company: i.company, order: o.id, shift: shift.id, account: await money.accountFor(q, 'cash', 'UZS', shift.warehouse_id), refundOf: p.id, kind: 'change', method: 'cash', amount: m2(n), rate: o.rate, user: staff.id }); left = left.minus(n); } }
  const inv = await shipPos(q, o, staff.id, pays, m2(adv)); void inv;
  await q("update orders set status='delivered' where id=$1", [o.id]); await money.closeIfPaid(q, o.id); await fiscalSale(q, o.id, staff.id); return { ...(await receipt(q, o.id)), change: m2(change.gt(0) ? change : 0), duplicate: false };
}
async function shipPos(q: Q, o: Row, user: string, pays: Row[], adv: string) {
  for (const it of await q('select * from order_items where order_id=$1 order by product_id', [o.id])) {
    await stock.release(q, { item: it.id }); for (const x of await stock.takeFefo(q, it.product_id, o.warehouse_id, it.qty, { no: o.no, kind: 'sale', user })) await q('insert into sale_lots(order_item_id,batch_id,qty,unit_cost) values ($1,$2,$3,$4)', [it.id, x.batch_id, x.qty, x.unit_cost]);
    await q('update order_items set shipped_qty=qty where id=$1', [it.id]);
  }
  const inv = await money.makeInvoice(q, o, o.total, o.due_date); for (const p of pays) await money.allocate(q, p.id, [inv], o.rate);
  let left = D(adv); // avansdan faqat kassir ko'rsatgan summa olinadi
  if (left.gt(0)) for (const p of await money.advances(q, o.company_id)) { if (left.lte(0)) break; const n = left.gt(p.left_uzs) ? D(p.left_uzs) : left; const [iv] = await q('select * from invoices where id=$1', [inv.id]); const k = iv!.currency === 'USD' ? D(o.rate) : D(1); const amt = m2(n.div(k)); await q('insert into payment_allocations(payment_id,invoice_id,amount,amount_uzs) values ($1,$2,$3,$4)', [p.id, inv.id, amt, m2(n)]); await q("update invoices set paid=paid+$2,status=case when paid+$2>=amount then 'paid' else status end where id=$1", [inv.id, amt]); left = left.minus(n); }
  return inv;
}
export async function orderFull(q: Q, id: string, costs = false): Promise<Row> {
  const o = await one(q, `select o.*,c.name company,c.inn,ct.name contact,ct.phone contact_phone,(select k.phone from contacts k where k.company_id=o.company_id and k.active order by k.created_at limit 1) company_phone,u.name manager,w.name warehouse from orders o left join companies c on c.id=o.company_id left join contacts ct on ct.id=o.contact_id left join users u on u.id=o.manager_id join warehouses w on w.id=o.warehouse_id where o.id=$1`, [id], 'Buyurtma topilmadi');
  const items = await q('select i.*,p.name,p.sku,p.slug,p.bag_kg,p.photo,p.e_code from order_items i join products p on p.id=i.product_id where order_id=$1 order by p.sort', [id]);
  const lots = await q('select l.order_item_id,l.batch_id,l.qty,l.returned_qty,b.code,b.expires_at,b.coa_url' + (costs ? ',l.unit_cost' : '') + ' from sale_lots l join batches b on b.id=l.batch_id join order_items i on i.id=l.order_item_id where i.order_id=$1 order by b.expires_at', [id]);
  const invoices = await q('select id,no,currency,amount,paid,due_date,status,created_at from invoices where order_id=$1 order by created_at', [id]); const payments = await q('select no,direction,kind,method,currency,amount,amount_uzs,created_at from payments where order_id=$1 order by created_at', [id]);
  const fiscal = await q('select id,no,kind,status,total,terminal,number,sign,url,fiscal_at,error from fiscal_receipts where order_id=$1 order by created_at', [id]); const einvoices = await q('select id,no,status,total,doc_date,outer_no,corrects from einvoices where order_id=$1 order by created_at', [id]);
  return { ...o, fiscal, einvoices, items: items.map((i) => ({ ...i, lots: lots.filter((l) => l.order_item_id === i.id) })), invoices, payments };
}
export const receipt = (q: Q, id: string) => orderFull(q, id);
export { requestApproval, notifyStaff };
