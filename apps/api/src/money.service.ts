import { num, VOIDABLE } from '@amil/shared';
import { D, sumBy, m2, bad, conflict, denied, audit, one, nextNo, emit, currentRate, setting, type Q, type Row, type Staff } from './core.ts';

export async function accountFor(q: Q, method: string, currency: string, wh: number | null): Promise<number> {
  const kind = method === 'cash' ? 'cash' : method === 'card' ? 'card' : method === 'online' ? 'online' : 'bank';
  const [a] = await q('select id from cash_accounts where kind=$1 and currency=$2 and active order by (warehouse_id is not distinct from $3) desc, id limit 1', [kind, currency, wh]);
  if (!a) throw bad(`${currency} uchun ${kind} hisobi ochilmagan`, 'NO_ACCOUNT'); return a.id;
}
export type PayIn = { company?: string | null; order?: string | null; shift?: string | null; account?: number | null; kind?: string; method: string; currency?: string; amount: string; rate: string; note?: string; user: string | null; direction?: 'in' | 'out'; supplier?: string | null; refundOf?: string | null };
export async function addPayment(q: Q, p: PayIn): Promise<Row> {
  const cur = p.currency ?? 'UZS'; const uzs = cur === 'USD' ? m2(D(p.amount).mul(p.rate)) : m2(p.amount);
  const [r] = await q(`insert into payments(no,direction,company_id,supplier_id,order_id,shift_id,account_id,refund_of,kind,method,currency,rate,amount,amount_uzs,note,user_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
    [await nextNo(q, p.direction === 'out' ? 'CHQ' : 'TLV'), p.direction ?? 'in', p.company ?? null, p.supplier ?? null, p.order ?? null, p.shift ?? null, p.account ?? null, p.refundOf ?? null, p.kind ?? 'sale', p.method, cur, p.rate, m2(p.amount), uzs, p.note ?? null, p.user]);
  await emit(q, 'money'); return r!;
}
export const LEFT = `(p.amount_uzs - coalesce((select sum(a.amount_uzs) from payment_allocations a where a.payment_id=p.id),0) - coalesce((select sum(r.amount_uzs) from payments r where r.refund_of=p.id),0))`;
/** To'lovni qarzga yopadi: tanlangan hujjatga yoki eng eskisidan boshlab. Ortgani avans bo'lib qoladi. */
export async function allocate(q: Q, payment: string, invoices: Row[], rate: string): Promise<string> {
  const [p] = await q(`select p.id, ${LEFT} left_uzs from payments p where p.id=$1`, [payment]); let left = D(p!.left_uzs);
  for (const i of invoices) {
    if (left.lte(0)) break;
    const [inv] = await q('select * from invoices where id=$1 for update', [i.id]); const owe = D(inv!.amount).minus(inv!.paid); if (owe.lte(0) || inv!.status !== 'open') continue;
    const k = inv!.currency === 'USD' ? D(rate) : D(1); const oweUzs = D(m2(owe.mul(k)));
    const full = left.gte(oweUzs); const uzs = full ? oweUzs : left; const amt = full ? owe : D(m2(uzs.div(k))); if (amt.lte(0)) break;
    const fx = inv!.currency === 'USD' ? uzs.minus(amt.mul(inv!.rate)) : D(0);
    await q('insert into payment_allocations(payment_id,invoice_id,amount,amount_uzs,fx_diff) values ($1,$2,$3,$4,$5)', [payment, inv!.id, m2(amt), m2(uzs), m2(fx)]);
    await q("update invoices set paid=paid+$2, status=case when paid+$2>=amount then 'paid' else status end where id=$1", [inv!.id, m2(amt)]);
    left = left.minus(uzs);
    if (inv!.order_id) await closeIfPaid(q, inv!.order_id);
  }
  return m2(left);
}
export const openInvoices = (q: Q, company: string) => q("select * from invoices where company_id=$1 and kind='receivable' and status='open' order by due_date,created_at", [company]);
export async function closeIfPaid(q: Q, order: string) {
  await q(`update orders o set status='closed' where id=$1 and status='delivered' and not exists (select 1 from invoices i where i.order_id=o.id and i.status='open')`, [order]);
}
export async function advances(q: Q, company: string) { return q(`select * from (select p.*, ${LEFT} left_uzs from payments p where p.company_id=$1 and p.direction='in') x where left_uzs>0 order by created_at`, [company]); }
export async function useAdvance(q: Q, company: string, invoice: Row, rate: string) {
  for (const p of await advances(q, company)) { const [i] = await q('select * from invoices where id=$1', [invoice.id]); if (i!.status !== 'open') break; await allocate(q, p.id, [i!], rate); }
}
const OWE = `case when i.currency='USD' then (i.amount-i.paid)*$2::numeric else i.amount-i.paid end`;
export async function debtOf(q: Q, company: string): Promise<Row> {
  const rate = await currentRate(q).catch(() => '1');
  const [r] = await q(`select coalesce(sum(${OWE}),0)::numeric(18,2) debt, coalesce(sum(${OWE}) filter (where due_date<current_date),0)::numeric(18,2) overdue,
    coalesce(max(current_date-due_date) filter (where due_date<current_date),0) overdue_days, min(due_date) next_due from invoices i where company_id=$1 and kind='receivable' and status='open'`, [company, rate]);
  const [c] = await q('select credit_limit,payment_days,blacklist,status from companies where id=$1', [company]);
  // Tasdiqlangan, lekin hali jo'natilmagan nasiya buyurtmalar ham limitni band qiladi
  const [w] = await q(`select coalesce(sum((i.qty-i.shipped_qty)*i.price),0)::numeric(18,2) v from orders o join order_items i on i.order_id=o.id where o.company_id=$1 and o.payment_method='credit' and o.status in ('confirmed','picking','partial')`, [company]);
  const adv = sumBy((await advances(q, company)), (x) => x.left_uzs);
  const free = D(c!.credit_limit).minus(r!.debt).minus(w!.v);
  const lim = await setting(q, 'debt_days', { remind: 3, block: 7, problem: 30 });
  const d = Number(r!.overdue_days); const soon = r!.next_due && (Date.parse(r!.next_due) - Date.now()) / 864e5 <= lim.remind;
  const state = d > lim.problem ? 'problem' : d > lim.block ? 'blocked' : d > 0 ? 'late' : soon ? 'soon' : 'good';
  return { ...r, credit_limit: c!.credit_limit, payment_days: c!.payment_days, blacklist: c!.blacklist, company_status: c!.status, pending: w!.v, advance: m2(adv), free: m2(free.lt(0) ? 0 : free), state };
}
/** Nasiya mumkinmi? Kompaniya qatori bloklanadi, shunda ikki parallel sotuv bitta limitni ikki marta ishlatmaydi. */
export async function creditCheck(q: Q, company: string, amount: string): Promise<{ ok: boolean; reason?: string; debt: Row }> {
  await one(q, 'select id from companies where id=$1 for update', [company]); const d = await debtOf(q, company);
  if (d.blacklist === 'block') return { ok: false, reason: 'Mijoz qora ro‘yxatda', debt: d };
  if (d.state === 'blocked' || d.state === 'problem') return { ok: false, reason: `Qarz ${d.overdue_days} kun kechikkan, yangi nasiya yopilgan`, debt: d };
  if (D(d.free).lt(amount)) return { ok: false, reason: 'Kredit limiti yetmaydi', debt: d };
  return { ok: true, debt: d };
}
export async function makeInvoice(q: Q, o: Row, amount: string, due: string | null): Promise<Row> {
  let cur = 'UZS', amt = amount;
  if (o.company_id && o.payment_method === 'credit') { const [c] = await q('select debt_currency from companies where id=$1', [o.company_id]); if (c!.debt_currency === 'USD') { cur = 'USD'; amt = m2(D(amount).div(o.rate)); } }
  const [i] = await q("insert into invoices(no,kind,company_id,order_id,currency,rate,amount,due_date) values ($1,'receivable',$2,$3,$4,$5,$6,coalesce($7::date,current_date)) returning *", [await nextNo(q, 'HF'), o.company_id, o.id, cur, cur === 'USD' ? o.rate : 1, amt, due]);
  return i!;
}
export async function openShift(q: Q, user: string): Promise<Row> { const [s] = await q('select * from shifts where user_id=$1 and closed_at is null', [user]); if (!s) throw conflict('Avval smenani oching', 'NO_SHIFT'); return s; }
export async function shiftTotals(q: Q, s: Row) {
  const rows = await q("select method,currency,sum(case when direction='in' then amount else -amount end)::numeric(18,2) amount from payments where shift_id=$1 and account_id is not null group by 1,2 order by 1,2", [s.id]);
  const get = (c: string) => rows.find((r) => r.method === 'cash' && r.currency === c)?.amount ?? '0';
  const [n] = await q("select count(*)::int sales, coalesce(sum(total),0) total from orders where shift_id=$1 and status<>'cancelled'", [s.id]);
  return { rows, sales: n!.sales, total: n!.total, expected_uzs: m2(D(s.opening_uzs).plus(get('UZS'))), expected_usd: m2(D(s.opening_usd).plus(get('USD'))) };
}
/** Hisobda bor pulgina chiqadi. Bir vaqtdagi ikki chiqim bitta pulni ikki marta ishlatmasin deb hisob qulflanadi. */
export async function mustHave(q: Q, account: number, amount: string) {
  await one(q, 'select id from cash_accounts where id=$1 for update', [account]); const a = (await accountBalances(q)).find((x) => x.id === account); if (!a) throw bad('Hisob yopilgan');
  if (D(a.balance).lt(amount)) throw bad(`Pul yetmaydi. ${a.name}: ${num(a.balance, 2)} ${a.currency === 'USD' ? '$' : 'so‘m'}`, 'NO_FUNDS');
}
export async function accountBalances(q: Q) {
  return q(`select a.*, (coalesce((select sum(case when direction='in' then amount else -amount end) from payments p where p.account_id=a.id),0))::numeric(18,2) balance from cash_accounts a where active order by id`);
}
const STORNO = (p: string) => `exists(select 1 from payments s where s.refund_of=${p}.id and s.kind='storno')`; export const VOIDED = STORNO('p');
/** Xato yozilgan pulni qaytarish: hisobga teskari yozuv tushadi, yopilgan qarz qayta ochiladi. Xodim faqat bugungi o'z yozuvini, Rahbar istalganini bekor qiladi. */
export async function voidPayment(q: Q, id: string, me: Staff, reason: string) {
  const p = await one(q, `select p.*,a.name account,${VOIDED} voided,(p.user_id=$2 and p.created_at>=current_date) mine from payments p left join cash_accounts a on a.id=p.account_id where p.id=$1`, [id, me.id], 'Yozuv topilmadi'); if (!VOIDABLE.includes(p.kind)) throw bad('Savdo puli “Cheklar” yoki “Buyurtmalar”dan qaytariladi', 'VOID_KIND');
  if (me.rank < 90 && !p.mine) throw denied('O‘zingizning bugungi yozuvingiznigina bekor qila olasiz. Qolganini Rahbar bekor qiladi'); await q('select pg_advisory_xact_lock(hashtext($1))', [`void:${p.account_id}`]); if (p.voided || (await q("select 1 from payments where refund_of=$1 and kind='storno'", [id]))[0]) throw conflict('Bu yozuv allaqachon bekor qilingan', 'VOIDED');
  // O'tkazma ikki yozuvdan iborat, ikkalasi birga qaytadi
  const all = [p, ...(['transfer', 'exchange'].includes(p.kind) ? await q("select * from payments where kind=$2 and direction<>$3 and id<>$1 and created_at=(select created_at from payments where id=$1)", [id, p.kind, p.direction]) : [])];
  for (const x of all) {
    for (const a of await q('select invoice_id,sum(amount) amount,sum(amount_uzs) uzs,sum(fx_diff) fx from payment_allocations where payment_id=$1 group by 1 having sum(amount)<>0', [x.id])) {
      const inv = await one(q, 'select * from invoices where id=$1 for update', [a.invoice_id]); if (inv.status === 'written_off') throw conflict(`${inv.no}: qolgan qarzidan kechilgan, to‘lovini bekor qilib bo‘lmaydi`, 'WRITTEN_OFF');
      await q('insert into payment_allocations(payment_id,invoice_id,amount,amount_uzs,fx_diff,note) values ($1,$2,$3,$4,$5,$6)', [x.id, inv.id, D(a.amount).neg().toString(), D(a.uzs).neg().toString(), D(a.fx).neg().toString(), 'Bekor qilindi']);
      await q("update invoices set paid=paid-$2,status=case when paid-$2>=amount then 'paid' else 'open' end where id=$1", [inv.id, a.amount]); if (inv.order_id) await q("update orders o set status='delivered' where id=$1 and status='closed' and exists(select 1 from invoices i where i.order_id=o.id and i.status='open')", [inv.order_id]);
    }
    if (x.direction === 'in' && x.account_id) await mustHave(q, x.account_id, x.amount); const [s] = x.shift_id ? await q('select id from shifts where id=$1 and closed_at is null', [x.shift_id]) : [];
    await addPayment(q, { direction: x.direction === 'in' ? 'out' : 'in', company: x.company_id, supplier: x.supplier_id, order: x.order_id, shift: s?.id, account: x.account_id, kind: 'storno', method: x.method, currency: x.currency, amount: x.amount, rate: x.rate, note: reason, user: me.id, refundOf: x.id });
  }
  if (p.kind === 'expense') await q("update expenses set status='cancelled' where payment_id=$1", [id]); await audit(q, me.id, 'payment.void', 'payment', id, { no: p.no, amount: p.amount, kind: p.kind }, { reason }); return { ok: true };
}
