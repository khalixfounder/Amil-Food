import { D, sumBy, m2, q6, bad, can, conflict, denied, one, nextNo, emit, audit, requestApproval, notify, currentRate, type Q, type Row, type Staff } from './core.ts';
import { num } from '@amil/shared';
import * as stock from './stock.service.ts';
import * as money from './money.service.ts';

export async function createPurchase(q: Q, s: Staff, i: { supplierId: string; warehouseId: number; currency: string; rate?: string; eta?: string; note?: string; items: { productId: string; qty: string; price: string }[] }) {
  const rate = i.rate ?? (await currentRate(q));
  const [p] = await q("insert into purchase_orders(no,supplier_id,warehouse_id,currency,rate,status,eta,note,created_by) values ($1,$2,$3,$4,$5,'pending',$6,$7,$8) returning *", [await nextNo(q, 'XB'), i.supplierId, i.warehouseId, i.currency, rate, i.eta ?? null, i.note ?? null, s.id]);
  let sum = D(0); for (const x of i.items) { sum = sum.plus(D(x.qty).mul(x.price)); await q('insert into purchase_items(purchase_id,product_id,qty,price) values ($1,$2,$3,$4)', [p!.id, x.productId, x.qty, x.price]); }
  await audit(q, s.id, 'purchase.create', 'purchase', p!.id, null, { no: p!.no, sum: m2(sum), currency: i.currency });
  if (s.rank >= 90) await approvePurchase(q, p!.id, s.id);
  else { const [sp] = await q('select name from suppliers where id=$1', [i.supplierId]); await requestApproval(q, 'purchase', `${p!.no}: ${sp!.name}, ${num(m2(sum), 2)} ${i.currency === 'USD' ? '$' : 'so‘m'}`, { purchaseId: p!.id }, m2(i.currency === 'USD' ? sum.mul(rate) : sum), s.id); }
  return p!;
}
export async function approvePurchase(q: Q, id: string, user: string) {
  const p = await one(q, 'select * from purchase_orders where id=$1 for update', [id]); if (p.status !== 'pending') throw conflict('Xarid buyurtmasi allaqachon ko‘rilgan');
  await q("update purchase_orders set status='in_transit',approved_by=$2 where id=$1", [id, user]);
  for (const it of await q('select * from purchase_items where purchase_id=$1 order by product_id', [id])) { await stock.lockTotal(q, it.product_id, p.warehouse_id); await q('update stock_totals set in_transit=in_transit+$3 where product_id=$1 and warehouse_id=$2', [it.product_id, p.warehouse_id, it.qty]); await q("update tasks set status='done' where ref=$1 and status='open'", [`low:${it.product_id}:${p.warehouse_id}`]); await emit(q, 'stock', { productId: it.product_id, public: true }); }
  await audit(q, user, 'purchase.approve', 'purchase', id);
}
/** “Kelganda xabar bering” deganlarga aytadi. */
async function tellWaiting(q: Q, product: string) { for (const w of await q('update stock_subscriptions set notified_at=now() where product_id=$1 and notified_at is null returning phone', [product])) { const [n] = await q('select name from products where id=$1', [product]); const [c] = await q('select chat_id,lang from bot_chats where phone=$1 and not blocked order by seen_at desc limit 1', [w.phone]); await notify(q, { phone: w.phone, telegram: c?.chat_id, lang: c?.lang }, 'back_in_stock', { product: (c?.lang === 'ru' && n!.name.ru) || n!.name.uz }); } }
/** Xaridsiz partiya. Tannarx yozilmasa shu mahsulotning oxirgisi, muddat yozilmasa yaroqlilik oyi olinadi. */
async function newBatch(q: Q, s: Staff, product: string, qty: string, cost?: string | null, expiresAt?: string | null): Promise<string> {
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) throw bad('Yaroqlilik muddati o‘tgan yukni qabul qilib bo‘lmaydi', 'EXPIRED'); const [last] = await q('select unit_cost from batches where product_id=$1 and unit_cost>0 order by received_at desc limit 1', [product]); const c = cost && can(s, 'costs.read') ? cost : last?.unit_cost ?? '0'; const usd = q6(D(c).div(await currentRate(q)));
  const [b] = await q('insert into batches(code,product_id,received_qty,expires_at,base_cost_usd,unit_cost_usd,unit_cost) select $1,id,$3,coalesce($4::date,(current_date+make_interval(months=>shelf_months))::date),$5,$5,$6 from products where id=$2 returning id', [await nextNo(q, 'P'), product, qty, expiresAt ?? null, usd, q6(c)]); return b!.id;
}
const alive = (q: Q, id: string) => one(q, 'select id,name from products where id=$1 and deleted_at is null', [id], 'Mahsulot topilmadi');
export type Coming = { productId: string; qty: string; unit?: string; unitKg?: string | null; cost?: string | null; expiresAt?: string | null };
/** Og'irligi har xil bo'ladigan birliklar: oxirgi kirimda nechta kilo bo'lgani eslab qolinadi. */
export const LAST_UNIT = "(select jsonb_object_agg(x.unit,x.unit_kg) from (select distinct on (l.unit) l.unit,l.unit_kg from stock_doc_lines l join stock_docs d on d.id=l.doc_id where l.product_id=p.id and l.unit in ('barrel','l') order by l.unit,d.created_at desc) x)";
/** Bitta birlik necha kilo. Chegara barmoq xatosini ushlaydi: litrga 200 yozib yuborilmasin. */
async function unitKg(q: Q, i: Coming): Promise<string> {
  const u = i.unit ?? 'kg'; if (u === 'kg') return '1'; if (u === 't') return '1000'; const p = await one(q, `select bag_kg,density,${LAST_UNIT} last from products p where id=$1`, [i.productId]); if (u === 'bag' || u === 'can') return p.bag_kg;
  const v = i.unitKg ?? p.last?.[u] ?? (u === 'l' ? p.density : null); const [min, max, name] = u === 'l' ? [0.2, 5, 'litr'] : [5, 2000, 'bochka']; if (!v) throw bad(`1 ${name} necha kilo ekanini yozing`, 'UNIT_KG'); if (D(v).lt(min) || D(v).gt(max)) throw bad(`1 ${name} og‘irligi ${num(min, 1)} dan ${num(max, 0)} kg gacha bo‘ladi`, 'UNIT_KG'); return String(v);
}
export type GoodsPay = { how: 'now' | 'debt'; supplier?: string; accountId?: number; amount?: string; days?: number };
/** Yetkazib beruvchi nomi yozilsa shu topiladi, bo'lmasa ochiladi: kirim qilayotgan odam boshqa bo'limga o'tib yurmaydi. */
export async function supplierBy(q: Q, name?: string | null): Promise<string | null> { const n = name?.trim(); if (!n) return null; const [s] = await q('select id from suppliers where lower(name)=lower($1) order by active desc limit 1', [n]); if (s) { await q('update suppliers set active=true where id=$1', [s.id]); return s.id; } return (await q("insert into suppliers(name,currency,payment_days) values ($1,'UZS',14) returning id", [n]))[0]!.id; }
/** Mahsulot sotib olishga ketgan pul. Foydadan ayrilmaydi: tannarx sotilganda hisobga olinadi. */
export async function payGoods(q: Q, s: Staff, i: { accountId: number; amount: string; supplier: string | null; note?: string | null }) {
  if (!can(s, 'cash.write')) throw denied(); const a = await one(q, 'select * from cash_accounts where id=$1 and active', [i.accountId], 'Hisob topilmadi'); await money.mustHave(q, a.id, i.amount);
  const p = await money.addPayment(q, { direction: 'out', supplier: i.supplier, account: a.id, kind: 'goods', method: a.kind, currency: a.currency, amount: i.amount, rate: await currentRate(q), note: i.note ?? undefined, user: s.id }); await audit(q, s.id, 'payment.goods', 'payment', p.id, null, { no: p.no, amount: i.amount, note: i.note }); return p;
}
/** Kelgan tovarni to'g'ridan-to'g'ri omborga qo'shish. Birlik va tannarx kiloga o'giriladi. Puli shu yerning o'zida to'lanadi yoki qarzga yoziladi. */
export async function intake(q: Q, s: Staff, wh: number, items: Coming[], note?: string, key?: string, pay?: GoodsPay) {
  if (key) { const [was] = await q('select id,no from stock_docs where key=$1', [key]); if (was) return was; }
  await one(q, 'select id from warehouses where id=$1 and active', [wh], 'Ombor topilmadi'); const [d] = await q("insert into stock_docs(no,kind,status,warehouse_id,reason,created_by,approved_by,closed_at,key) values ($1,'intake','done',$2,$3,$4,$4,now(),$5) returning id,no", [await nextNo(q, 'KRM'), wh, note || null, s.id, key ?? null]);
  for (const i of [...items].sort((a, b) => (a.productId < b.productId ? -1 : 1))) {
    await alive(q, i.productId); const per = await unitKg(q, i); const qty = q6(D(i.qty).mul(per)); const b = await newBatch(q, s, i.productId, qty, i.cost ? q6(D(i.cost).div(per)) : null, i.expiresAt); await q('insert into stock_doc_lines(doc_id,product_id,batch_id,qty,unit,unit_qty,unit_kg) values ($1,$2,$3,$4,$5,$6,$7)', [d!.id, i.productId, b, qty, i.unit ?? 'kg', i.qty, per]);
    await stock.putBatch(q, i.productId, b, wh, qty, { no: d!.no, kind: 'receipt', user: s.id, note }); await tellWaiting(q, i.productId); await audit(q, s.id, 'stock.intake', 'product', i.productId, null, { qty, no: d!.no, ...(i.cost && can(s, 'costs.read') ? { cost: i.cost } : {}) });
  }
  const supplier = await supplierBy(q, pay?.supplier); if (supplier) { await q('update stock_docs set supplier_id=$2 where id=$1', [d!.id, supplier]); await q('update batches set supplier_id=$2 where id in (select batch_id from stock_doc_lines where doc_id=$1)', [d!.id, supplier]); } const say = [d!.no, note].filter(Boolean).join(', ');
  if (pay) {
    const [t] = await q('select coalesce(sum(l.qty*b.unit_cost),0)::numeric(18,2) v from stock_doc_lines l join batches b on b.id=l.batch_id where l.doc_id=$1', [d!.id]);
    if (pay.how === 'now') { if (!pay.accountId || !pay.amount) throw bad('Qaysi hisobdan qancha to‘langanini yozing', 'GOODS_PAY'); const p = await payGoods(q, s, { accountId: pay.accountId, amount: pay.amount, supplier, note: say }); await q('update stock_docs set payment_id=$2 where id=$1', [d!.id, p.id]); }
    else {
      if (!can(s, 'cash.write')) throw denied(); if (!supplier) throw bad('Kimdan qarzga olganingizni yozing', 'GOODS_SUPPLIER'); const sum = pay.amount ?? t!.v; if (D(sum).lte(0)) throw bad('Qarz summasini yozing', 'GOODS_PAY'); const [sp] = await q('select payment_days from suppliers where id=$1', [supplier]);
      const [v] = await q("insert into invoices(no,kind,supplier_id,currency,rate,amount,due_date) values ($1,'payable',$2,'UZS',1,$3,current_date+$4::int) returning id,no", [await nextNo(q, 'YH'), supplier, m2(sum), pay.days ?? sp!.payment_days]); await q('update stock_docs set invoice_id=$2 where id=$1', [d!.id, v!.id]); await audit(q, s.id, 'goods.debt', 'invoice', v!.id, null, { no: v!.no, amount: m2(sum) }); await emit(q, 'money');
    }
  }
  return d!;
}
export async function receivePurchase(q: Q, s: Staff, id: string, lines: { itemId: string; qty: string; expiresAt: string; code?: string; location?: string }[]) {
  const p = await one(q, 'select * from purchase_orders where id=$1 for update', [id]); if (!['in_transit', 'partial'].includes(p.status)) throw conflict('Yuk qabul qilishga tayyor emas');
  const batches: Row[] = []; let value = D(0), over = false; const toUsd = (v: string) => (p.currency === 'USD' ? D(v) : D(v).div(p.rate));
  for (const l of [...lines].sort((a, b) => (a.itemId < b.itemId ? -1 : 1))) {
    if (D(l.qty).lte(0)) continue; const it = await one(q, 'select * from purchase_items where id=$1 and purchase_id=$2 for update', [l.itemId, id]);
    if (Date.parse(l.expiresAt) <= Date.now()) throw bad('Yaroqlilik muddati o‘tgan yukni qabul qilib bo‘lmaydi', 'EXPIRED');
    const left = D(it.qty).minus(it.received_qty); if (D(l.qty).gt(left)) over = true; const usd = q6(toUsd(it.price));
    const [b] = await q(`insert into batches(code,product_id,supplier_id,purchase_id,purchase_item_id,received_qty,expires_at,location,base_cost_usd,unit_cost_usd,unit_cost) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10) returning *`, [l.code?.trim() || (await nextNo(q, 'P')), it.product_id, p.supplier_id, id, it.id, l.qty, l.expiresAt, l.location ?? null, usd, q6(D(usd).mul(p.rate))]);
    await stock.putBatch(q, it.product_id, b!.id, p.warehouse_id, l.qty, { no: p.no, kind: 'receipt', user: s.id }); const tr = left.lt(l.qty) ? (left.gt(0) ? left : D(0)) : D(l.qty);
    await q('update stock_totals set in_transit=greatest(in_transit-$3,0) where product_id=$1 and warehouse_id=$2', [it.product_id, p.warehouse_id, tr.toString()]);
    await q('update purchase_items set received_qty=received_qty+$2 where id=$1', [it.id, l.qty]); value = value.plus(D(l.qty).mul(it.price)); batches.push(b!);
    await tellWaiting(q, it.product_id);
  }
  if (!batches.length) throw bad('Qabul qilinadigan miqdorni kiriting');
  const [open] = await q('select 1 from purchase_items where purchase_id=$1 and received_qty<qty', [id]); await q('update purchase_orders set status=$2 where id=$1', [id, open ? 'partial' : 'received']);
  const [sp] = await q('select payment_days from suppliers where id=$1', [p.supplier_id]);
  const [inv] = await q("insert into invoices(no,kind,supplier_id,purchase_id,currency,rate,amount,due_date,hold) values ($1,'payable',$2,$3,$4,$5,$6,current_date+$7::int,$8) returning id,no", [await nextNo(q, 'YH'), p.supplier_id, id, p.currency, p.rate, m2(value), sp!.payment_days, over]);
  if (over) await requestApproval(q, 'purchase_mismatch', `${p.no}: buyurtmadagidan ko‘p keldi`, { invoiceId: inv!.id }, null, s.id);
  await spreadCosts(q, id); await audit(q, s.id, 'purchase.receive', 'purchase', id, null, { batches: batches.map((b) => b.code), value: m2(value) }); return q('select id,code,unit_cost,unit_cost_usd,expires_at from batches where id=any($1)', [batches.map((b) => b.id)]);
}
/** Fraxt, boj, broker va boshqa xarajatni partiyalarga vazn yoki qiymat bo'yicha taqsimlaydi. */
export async function spreadCosts(q: Q, id: string) {
  const [p] = await q('select * from purchase_orders where id=$1', [id]); const bs = await q('select * from batches where purchase_id=$1 order by id for update', [id]); if (!bs.length) return;
  const add = new Map<string, any>(bs.map((b) => [b.id, D(0)]));
  for (const c of await q('select * from landed_costs where purchase_id=$1 order by created_at', [id])) {
    const usd = c.currency === 'USD' ? D(c.amount) : D(c.amount).div(c.rate); const w = (b: Row) => (c.method === 'weight' ? D(b.received_qty) : D(b.received_qty).mul(b.base_cost_usd)); const all = sumBy(bs, (b) => w(b)); if (all.lte(0)) continue;
    for (const b of bs) {
      const share = usd.mul(w(b)).div(all); add.set(b.id, add.get(b.id).plus(share)); const [sold] = await q('select coalesce(sum(qty-returned_qty) filter (where at<$2),0) v from sale_lots where batch_id=$1', [b.id, c.created_at]);
      await q('insert into batch_costs(landed_cost_id,batch_id,amount_usd,sold_part_uzs) values ($1,$2,$3,$4) on conflict (landed_cost_id,batch_id) do update set amount_usd=$3', [c.id, b.id, q6(share), m2(share.div(b.received_qty).mul(sold!.v).mul(p!.rate))]);
    }
  }
  for (const b of bs) { const u = D(b.base_cost_usd).plus(add.get(b.id).div(b.received_qty)); await q('update batches set unit_cost_usd=$2,unit_cost=$3 where id=$1', [b.id, q6(u), q6(u.mul(p!.rate))]); }
}
// ── Ko'chirish, hisobdan chiqarish, inventarizatsiya ──
const lines = (q: Q, id: string) => q('select * from stock_doc_lines where doc_id=$1 order by product_id,id', [id]);
export async function sendTransfer(q: Q, s: Staff, from: number, to: number, ls: { productId: string; batchId: string; qty: string }[]) {
  if (from === to) throw bad('Boshqa omborni tanlang'); const [d] = await q("insert into stock_docs(no,kind,status,warehouse_id,to_warehouse_id,created_by) values ($1,'transfer','sent',$2,$3,$4) returning *", [await nextNo(q, 'KCH'), from, to, s.id]);
  for (const l of [...ls].sort((a, b) => (a.productId < b.productId ? -1 : 1))) { await q('insert into stock_doc_lines(doc_id,product_id,batch_id,qty) values ($1,$2,$3,$4)', [d!.id, l.productId, l.batchId, l.qty]); await stock.takeBatch(q, l.productId, l.batchId, from, l.qty, { no: d!.no, kind: 'transfer_out', user: s.id }); await stock.lockTotal(q, l.productId, to); await q('update stock_totals set in_transit=in_transit+$3 where product_id=$1 and warehouse_id=$2', [l.productId, to, l.qty]); }
  await audit(q, s.id, 'transfer.send', 'stock_doc', d!.id); return d!;
}
export async function receiveTransfer(q: Q, s: Staff, id: string, got: Record<string, string>) {
  const d = await one(q, "select * from stock_docs where id=$1 and kind='transfer' for update", [id]); if (d.status !== 'sent') throw conflict('Ko‘chirish allaqachon qabul qilingan');
  let diff = false; for (const l of await lines(q, id)) { const n = got[l.id] ?? l.qty; if (D(n).gt(l.qty)) throw bad('Jo‘natilgandan ko‘p qabul qilib bo‘lmaydi'); if (!D(n).eq(l.qty)) diff = true; await stock.lockTotal(q, l.product_id, d.to_warehouse_id); await q('update stock_totals set in_transit=in_transit-$3 where product_id=$1 and warehouse_id=$2', [l.product_id, d.to_warehouse_id, l.qty]); if (D(n).gt(0)) await stock.putBatch(q, l.product_id, l.batch_id, d.to_warehouse_id, n, { no: d.no, kind: 'transfer_in', user: s.id }); await q('update stock_doc_lines set received=$2 where id=$1', [l.id, n]); }
  await q('update stock_docs set status=$2,closed_at=now() where id=$1', [id, diff ? 'received_diff' : 'received']); await audit(q, s.id, 'transfer.receive', 'stock_doc', id, null, { diff });
}
export async function askWriteoff(q: Q, s: Staff, wh: number, l: { productId: string; batchId: string; qty: string }, reason: string, photo?: string) {
  const [d] = await q("insert into stock_docs(no,kind,status,warehouse_id,reason,photo,created_by) values ($1,'writeoff','pending',$2,$3,$4,$5) returning *", [await nextNo(q, 'HCH'), wh, reason, photo ?? null, s.id]);
  await q('insert into stock_doc_lines(doc_id,product_id,batch_id,qty) values ($1,$2,$3,$4)', [d!.id, l.productId, l.batchId, l.qty]);
  // Zararlangan tovar tasdiq kutilayotganda ham sotilmasin
  const [b] = await q('select b.code,b.unit_cost,p.name,s.quarantine from batches b join products p on p.id=b.product_id join batch_stock s on s.batch_id=b.id and s.warehouse_id=$2 where b.id=$1', [l.batchId, wh]); if (!b) throw bad('Bu omborda bunday partiya yo‘q');
  const extra = D(l.qty).minus(b.quarantine); if (extra.gt(0)) await stock.quarantine(q, l.productId, l.batchId, wh, extra.toString(), { no: d!.no, kind: 'quarantine', user: s.id, note: reason });
  await requestApproval(q, 'writeoff', `${d!.no}: ${b.name.uz}, ${num(l.qty, 3)} kg. ${reason}`, { docId: d!.id }, m2(D(l.qty).mul(b.unit_cost)), s.id); return d!;
}
export async function doWriteoff(q: Q, id: string, user: string, ok: boolean) {
  const d = await one(q, "select * from stock_docs where id=$1 and kind='writeoff' for update", [id]); if (d.status !== 'pending') throw conflict('Hujjat yopilgan');
  if (ok) for (const l of await lines(q, id)) await stock.takeBatch(q, l.product_id, l.batch_id, d.warehouse_id, l.qty, { no: d.no, kind: 'writeoff', user, note: d.reason }, true);
  await q('update stock_docs set status=$2,approved_by=$3,closed_at=now() where id=$1', [id, ok ? 'done' : 'rejected', user]);
}
export async function startCount(q: Q, s: Staff, wh: number, category?: number) {
  const [d] = await q("insert into stock_docs(no,kind,status,warehouse_id,created_by) values ($1,'count','counting',$2,$3) returning *", [await nextNo(q, 'INV'), wh, s.id]);
  await q('insert into stock_doc_lines(doc_id,product_id,batch_id) select $1,b.product_id,b.id from batch_stock x join batches b on b.id=x.batch_id join products p on p.id=b.product_id where x.warehouse_id=$2 and x.qty>0 and ($3::int is null or p.category_id=$3)', [d!.id, wh, category ?? null]); return d!;
}
/** Kutilgan son sanash paytida eslab qolinadi: keyingi sotuvlar farqqa kirmaydi, savdo to'xtamaydi. */
export async function countLine(q: Q, s: Staff, id: string, line: string, counted: string) {
  const d = await one(q, "select * from stock_docs where id=$1 and kind='count' for update", [id]); if (d.status !== 'counting') throw conflict('Inventarizatsiya yopilgan'); const l = await one(q, 'select * from stock_doc_lines where id=$1 and doc_id=$2', [line, id]);
  const [b] = await q('select qty from batch_stock where batch_id=$1 and warehouse_id=$2', [l.batch_id, d.warehouse_id]); await q('update stock_doc_lines set counted=$2,expected=$3,counted_at=now(),counted_by=$4 where id=$1', [line, counted, b?.qty ?? 0, s.id]);
}
/** Tez inventarizatsiya: har mahsulotga bitta son. Sanab bo'lgandan keyingi savdo (ago sekund ichida) farqqa kirmaydi.
 *  Kami muddati yaqin partiyadan ayriladi, ortig'i eng yangisiga qo'shiladi. Super Adminniki darrov, xodimniki Rahbar tasdig'idan keyin kuchga kiradi. */
export async function quickCount(q: Q, s: Staff, wh: number, items: { productId: string; counted: string; ago: number }[]) {
  const [d] = await q("insert into stock_docs(no,kind,status,warehouse_id,created_by) values ($1,'count','pending',$2,$3) returning *", [await nextNo(q, 'INV'), wh, s.id]); const diffs: string[] = [];
  for (const i of [...new Map(items.map((x) => [x.productId, x])).values()].sort((a, b) => (a.productId < b.productId ? -1 : 1))) {
    const p = await alive(q, i.productId); const t = await stock.lockTotal(q, i.productId, wh); const [m] = await q('select coalesce(sum(qty),0) v from stock_movements where product_id=$1 and warehouse_id=$2 and at>now()-make_interval(secs=>$3)', [i.productId, wh, i.ago]); const diff = D(i.counted).minus(D(t.on_hand).minus(m!.v));
    const bs = await q('select x.batch_id,x.qty,x.quarantine from batch_stock x join batches b on b.id=x.batch_id where b.product_id=$1 and x.warehouse_id=$2 and x.qty>0 order by b.expires_at,b.received_at,b.id for update of x', [i.productId, wh]); if (diff.isZero() && !bs.length) continue;
    if (diff.gt(0) && !bs.length) bs.push({ batch_id: await newBatch(q, s, i.productId, diff.toString()), qty: '0', quarantine: '0' }); let left = diff;
    const rows = bs.map((b, k) => { let part = D(0); if (diff.gt(0)) part = k === bs.length - 1 ? diff : D(0); else if (left.lt(0)) { const free = D(b.qty).minus(b.quarantine); part = (free.lt(left.neg()) ? free : left.neg()).neg(); left = left.minus(part); } return [b.batch_id, b.qty, D(b.qty).plus(part).toString()]; });
    if (diff.lt(0) && left.lt(0)) throw bad(`${p.name.uz}: karantinda turgan tovardan kam yozib bo‘lmaydi`);
    for (const [batch, was, now] of rows) await q('insert into stock_doc_lines(doc_id,product_id,batch_id,expected,counted,counted_at,counted_by) values ($1,$2,$3,$4,$5,now(),$6)', [d!.id, i.productId, batch, was, now, s.id]); if (!diff.isZero()) diffs.push(`${p.name.uz} ${diff.gt(0) ? '+' : '−'}${num(diff.abs().toString(), 3)} kg`);
  }
  if (!diffs.length || can(s, 'modules.write')) { await closeCount(q, d!.id, s.id, true, { self: true }); return { no: d!.no, changed: diffs.length, applied: true }; }
  await requestApproval(q, 'count', `${d!.no}: ${diffs.slice(0, 3).join(', ')}${diffs.length > 3 ? ` va yana ${diffs.length - 3} ta` : ''}`, { docId: d!.id, quick: true }, null, s.id); return { no: d!.no, changed: diffs.length, applied: false };
}
export async function submitCount(q: Q, s: Staff, id: string) { const d = await one(q, "update stock_docs set status='pending' where id=$1 and kind='count' and status='counting' returning *", [id]); const [x] = await q('select count(*) filter (where counted is not null)::int n, coalesce(sum(abs(counted-expected)),0) diff from stock_doc_lines where doc_id=$1', [id]); if (!x!.n) throw bad('Hali hech narsa sanalmagan'); if (can(s, 'modules.write')) return closeCount(q, id, s.id, true, { self: true }); await requestApproval(q, 'count', `${d.no}: ${x!.n} partiya sanaldi, farq ${num(x!.diff, 3)} kg`, { docId: id }, null, s.id); }
export async function closeCount(q: Q, id: string, user: string, ok: boolean, o: { self?: boolean; quick?: boolean } = {}) {
  const d = await one(q, "select * from stock_docs where id=$1 and kind='count' for update", [id]); if (d.status !== 'pending') throw conflict('Hujjat yopilgan'); const ls = (await lines(q, id)).filter((l) => l.counted != null);
  if (!ok) { await q('update stock_docs set status=$2 where id=$1', [id, o.quick ? 'rejected' : 'counting']); return; } if (!o.self && ls.some((l) => l.counted_by === user)) throw denied('Sanagan xodim natijani o‘zi tasdiqlay olmaydi');
  const [low] = await q("select p.name->>'uz' n,t.reserved,t.on_hand+sum(l.counted-l.expected) v from stock_doc_lines l join products p on p.id=l.product_id join stock_totals t on t.product_id=l.product_id and t.warehouse_id=$2 where l.doc_id=$1 and l.counted is not null group by p.id,t.reserved,t.quarantine,t.on_hand having t.on_hand+sum(l.counted-l.expected)<t.reserved+t.quarantine and sum(l.counted-l.expected)<0 limit 1", [id, d.warehouse_id]);
  if (low) throw conflict(`${low.n}: inventarizatsiyadan keyin ${num(low.v, 3)} kg qoladi, buyurtmalarga esa ${num(low.reserved, 3)} kg band. Avval ortiqcha buyurtmani bekor qiling`, 'RESERVED');
  for (const l of ls) { const diff = D(l.counted).minus(l.expected); const doc = { no: d.no, kind: 'count', user }; if (diff.gt(0)) await stock.putBatch(q, l.product_id, l.batch_id, d.warehouse_id, diff.toString(), doc); if (diff.lt(0)) await stock.takeBatch(q, l.product_id, l.batch_id, d.warehouse_id, diff.neg().toString(), doc); }
  await q("update stock_docs set status='done',approved_by=$2,closed_at=now() where id=$1", [id, user]); await audit(q, user, 'count.approve', 'stock_doc', id);
}
