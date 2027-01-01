import { D, one, nextNo, audit, emit, bad, conflict, type Q, type Row } from './core.ts';
import * as stock from './stock.service.ts';
import { debtOf } from './money.service.ts';

const HAS = (t: string, parent: string) => `exists(select 1 from ${t} i where i.${parent}=o.id and i.product_id=$1)`;
/** O'chirishdan oldin ko'rsatiladi: nima xalaqit beradi, omborda qancha qolgan, eski savdosi bormi. */
export async function removalOf(q: Q, id: string): Promise<Row> {
  const p = await one(q, 'select id,name,sku,slug,photo,ext_id from products where id=$1 and deleted_at is null', [id], 'Mahsulot topilmadi');
  const busy = await q(`select o.no,'order' kind from orders o where o.status in ('new','confirmed','picking','partial') and ${HAS('order_items', 'order_id')}
    union all select o.no,'purchase' from purchase_orders o where o.status in ('draft','pending','in_transit','partial') and ${HAS('purchase_items', 'purchase_id')}
    union all select o.no,o.kind from stock_docs o where o.status in ('sent','pending','counting') and ${HAS('stock_doc_lines', 'doc_id')}
    union all select o.no,'shift' from shifts o where o.closed_at is null and ${HAS('reservations', 'shift_id')} order by 1`, [id]);
  const [s] = await q('select coalesce(sum(x.qty),0) qty,coalesce(sum(x.qty*b.unit_cost),0)::numeric(18,2) value from batch_stock x join batches b on b.id=x.batch_id where b.product_id=$1', [id]);
  const [h] = await q('select exists(select 1 from order_items where product_id=$1) or exists(select 1 from purchase_items where product_id=$1) or exists(select 1 from batches where product_id=$1) v', [id]);
  return { ...p, busy, qty: s!.qty, value: s!.value, history: h!.v };
}
/** Savdosi yo'q mahsulot bazadan butunlay o'chadi. Savdosi bori hamma ro'yxatdan yo'qoladi, eski chek va hisobotda nomi qoladi.
 *  1C kodi bor mahsulot ham yozuv bo'lib qoladi: aks holda keyingi almashinuvda qaytib kelardi. */
export async function removeProduct(q: Q, id: string, user: string, writeOff: boolean) {
  await one(q, 'select id from products where id=$1 and deleted_at is null for update', [id], 'Mahsulot topilmadi'); for (const w of await q('select warehouse_id from stock_totals where product_id=$1 order by 1', [id])) await stock.lockTotal(q, id, w.warehouse_id);
  const p = await removalOf(q, id); if (p.busy.length) throw conflict(`Avval yakunlang yoki bekor qiling: ${p.busy.map((x: Row) => x.no).join(', ')}`, 'PRODUCT_BUSY'); if (D(p.qty).gt(0) && !writeOff) throw conflict(`Omborda ${D(p.qty).toString()} kg qolgan`, 'HAS_STOCK');
  const left = await q('select x.warehouse_id,x.batch_id,x.qty,x.quarantine from batch_stock x join batches b on b.id=x.batch_id where b.product_id=$1 and x.qty>0 order by 1,2', [id]);
  for (const wh of new Set(left.map((x) => x.warehouse_id))) {
    const reason = 'Mahsulot o‘chirildi'; const [d] = await q("insert into stock_docs(no,kind,status,warehouse_id,reason,created_by,approved_by,closed_at) values ($1,'writeoff','done',$2,$3,$4,$4,now()) returning id,no", [await nextNo(q, 'HCH'), wh, reason, user]); const doc = { no: d!.no, kind: 'writeoff', user, note: reason };
    for (const x of left.filter((y) => y.warehouse_id === wh)) { await q('insert into stock_doc_lines(doc_id,product_id,batch_id,qty) values ($1,$2,$3,$4)', [d!.id, id, x.batch_id, x.qty]); const free = D(x.qty).minus(x.quarantine); if (free.gt(0)) await stock.takeBatch(q, id, x.batch_id, wh, free.toString(), doc); if (D(x.quarantine).gt(0)) await stock.takeBatch(q, id, x.batch_id, wh, x.quarantine, doc, true); }
  }
  for (const t of ['promotions', 'customer_prices', 'price_tiers', 'stock_subscriptions']) await q(`delete from ${t} where product_id=$1`, [id]); await q("update tasks set status='done' where status='open' and ref like $1", [`low:${id}:%`]); await q("delete from documents where entity='product' and entity_id=$1", [id]);
  const keep = p.history || !!p.ext_id; const tail = id.slice(0, 8);
  if (keep) { await q('update product_units set active=false,barcode=null where product_id=$1', [id]); await q("update products set status='archived',deleted_at=now(),popular=false,offline_quota=0,sku=left(sku,30)||' #'||$2,slug=left(slug,70)||'-'||$2,updated_at=now() where id=$1", [id, tail]); }
  else { await q('update leads set product_id=null where product_id=$1', [id]); await q('delete from stock_totals where product_id=$1', [id]); await q('delete from products where id=$1', [id]); const f = /^\/api\/files\/(.+)$/.exec(p.photo ?? '')?.[1]; if (f) await q('delete from files where id=$1', [f]); }
  await audit(q, user, 'product.delete', 'product', id, { name: p.name, sku: p.sku, ...(D(p.qty).gt(0) ? { qty: D(p.qty).toString() } : {}) }, null); await emit(q, 'product', { productId: id, public: true }); return { ok: true, gone: !keep };
}

const userOf = (q: Q, id: string, lock = '') => one(q, `select u.id,u.name,u.phone,u.status,r.key role from users u join roles r on r.id=u.role_id where u.id=$1 and u.deleted_at is null ${lock}`, [id], 'Xodim topilmadi');
/** Xodim zimmasida qolgan ish: ochiq smena, yo'ldagi reys, topshirilmagan naqd. Mijozlari boshqaga o'tkaziladi. */
export async function userRemovalOf(q: Q, id: string): Promise<Row> {
  const u = await userOf(q, id); const busy = await q("select no,'shift' kind from shifts where user_id=$1 and closed_at is null union all select no,'trip' from trips where driver_id=$1 and status<>'done' order by 1", [id]);
  const [c] = await q("select coalesce(sum(case when method='driver' then amount else -amount end),0) v from payments where user_id=$1 and (method='driver' or kind='driver_handover')", [id]); const [n] = await q("select (select count(*)::int from companies where manager_id=$1) customers,(select count(*)::int from tasks where assignee=$1 and status='open') tasks", [id]); return { ...u, busy, cash: D(c!.v).gt(0) ? c!.v : '0', ...n };
}
/** Hali hech narsa qilmagan xodim bazadan butunlay o'chadi. Ishlagani ro'yxatdan yo'qoladi, kira olmaydi, telefoni bo'shaydi; eski chek va tarixda ismi qoladi. */
export async function removeUser(q: Q, id: string, me: string, handTo: string | null) {
  if (id === me) throw bad('O‘zingizni o‘chira olmaysiz', 'SELF'); await userOf(q, id, 'for update of u'); const u = await userRemovalOf(q, id);
  if (u.busy.length) throw conflict(`Avval yakunlang: ${u.busy.map((x: Row) => x.no).join(', ')}`, 'USER_BUSY'); if (D(u.cash).gt(0)) throw conflict(`Zimmasida ${D(u.cash).toFixed(0)} so‘m naqd bor`, 'CASH_HELD');
  if (u.role === 'super_admin') { const [n] = await q("select count(*)::int n from users u join roles r on r.id=u.role_id where r.key='super_admin' and u.status='active' and u.id<>$1", [id]); if (!n!.n) throw conflict('Oxirgi Super Adminni o‘chirib bo‘lmaydi'); }
  const to = handTo ? (await one(q, "select id from users where id=$1 and status='active' and id<>$2", [handTo, id], 'Xodim topilmadi')).id : null; await q('update companies set manager_id=$2 where manager_id=$1', [id, to]); await q("update tasks set assignee=$2 where assignee=$1 and status='open'", [id, to]); await q('delete from sessions where user_id=$1', [id]);
  await q('savepoint gone'); let keep = false; try { await q('delete from users where id=$1', [id]); } catch (e: any) { if (e.code !== '23503') throw e; await q('rollback to savepoint gone'); keep = true; }
  if (keep) await q("update users set status='dismissed',deleted_at=now(),phone='x-'||id,password_hash=null,invite_hash=null,invite_expires=null,telegram_id=null where id=$1", [id]);
  await audit(q, me, 'user.delete', 'user', id, { name: u.name, phone: u.phone, role: u.role }, null); return { ok: true, gone: !keep };
}

const companyOf = (q: Q, id: string, lock = '') => one(q, `select * from companies where id=$1 and deleted_at is null ${lock}`, [id], 'Mijoz topilmadi');
/** Mijozni o'chirishga nima xalaqit beradi: tugamagan buyurtma, qarz yoki bizda turgan avansi. */
export async function companyRemovalOf(q: Q, id: string): Promise<Row> {
  const c = await companyOf(q, id); const d = await debtOf(q, id); const busy = await q("select no from orders where company_id=$1 and status in ('new','confirmed','picking','partial','shipped') order by created_at", [id]);
  const [h] = await q('select exists(select 1 from orders where company_id=$1) or exists(select 1 from invoices where company_id=$1) or exists(select 1 from payments where company_id=$1) or exists(select 1 from einvoices where company_id=$1) v', [id]); return { id: c.id, name: c.name, busy, debt: d.debt, advance: d.advance, history: h!.v };
}
/** Savdosi yo'q mijoz bazadan o'chadi. Savdosi bori ro'yxatdan yo'qoladi, telefoni va STIRi bo'shaydi, eski hujjatlarda nomi qoladi. */
export async function removeCompany(q: Q, id: string, user: string) {
  const c = await companyOf(q, id, 'for update'); const r = await companyRemovalOf(q, id); if (r.busy.length) throw conflict(`Avval yakunlang yoki bekor qiling: ${r.busy.map((x: Row) => x.no).join(', ')}`, 'COMPANY_BUSY'); if (D(r.debt).gt(0)) throw conflict(`Mijozning ${D(r.debt).toFixed(0)} so‘m qarzi bor`, 'HAS_DEBT'); if (D(r.advance).gt(0)) throw conflict(`Mijozning bizda ${D(r.advance).toFixed(0)} so‘m avansi turibdi`, 'HAS_ADVANCE');
  await q('delete from customer_prices where company_id=$1', [id]); await q('delete from promises where company_id=$1', [id]);
  if (r.history) { await q('update contacts set active=false,telegram_id=null where company_id=$1', [id]); await q('update companies set deleted_at=now() where id=$1', [id]); }
  else { const ks = (await q('select id from contacts where company_id=$1', [id])).map((x) => x.id); await q('update leads set contact_id=null where contact_id=any($1)', [ks]); await q('delete from sessions where contact_id=any($1)', [ks]); await q('update contacts set company_id=null where id=any($1) and exists(select 1 from orders o where o.contact_id=contacts.id)', [ks]); await q('delete from contacts where company_id=$1', [id]); await q('delete from companies where id=$1', [id]); }
  await audit(q, user, 'company.delete', 'company', id, { name: c.name, inn: c.inn }, null); await emit(q, 'customer'); return { ok: true, gone: !r.history };
}
const KEY = "regexp_replace(regexp_replace(lower(name),'\\m(mchj|ooo|ооо|llc|xk|хк|aj|ао|ip|ип|yatt|oak)\\M','','g'),'[^[:alnum:]]','','g')";
/** Nomi bir xil yozilgan (MCHJ, qo'shtirnoq va bo'sh joyni hisobga olmay) mijozlar. */
export const twins = (q: Q) => q(`with x as (select id,name,created_at,${KEY} k from companies where deleted_at is null), y as (select x.*,(select phone from contacts t where t.company_id=x.id and t.active order by created_at limit 1) phone,(select count(*)::int from orders o where o.company_id=x.id) orders from x where length(k)>=3 and k in (select k from x group by k having count(*)>1))
  select k,json_agg(json_build_object('id',id,'name',name,'phone',phone,'orders',orders,'created_at',created_at) order by orders desc,created_at) items from y group by k order by k limit 30`);
/** `from` mijozning hamma narsasi `into`ga o'tadi: buyurtma, qarz, to'lov, telefon, narx. Keyin `from` o'chadi. */
export async function mergeCompany(q: Q, from: string, into: string, user: string) {
  if (from === into) throw bad('Boshqa mijozni tanlang'); for (const id of [from, into].sort()) await companyOf(q, id, 'for update'); const a = await companyOf(q, from), b = await companyOf(q, into);
  await q("select set_config('amil.merge','on',true)"); for (const t of ['orders', 'invoices', 'payments', 'einvoices', 'promises', 'contacts']) await q(`update ${t} set company_id=$2 where company_id=$1`, [from, into]); await q("select set_config('amil.merge','off',true)");
  await q('insert into customer_prices(company_id,product_id,price,currency,valid_to) select $2,product_id,price,currency,valid_to from customer_prices where company_id=$1 on conflict do nothing', [from, into]); await q('delete from customer_prices where company_id=$1', [from]); await q("update approvals set payload=replace(payload::text,$1,$2)::jsonb where payload::text like '%'||$1||'%'", [from, into]); await q('delete from companies where id=$1', [from]);
  // Asosiy mijozda bo'sh turgan maydonlar ikkinchisidan to'ldiriladi
  const F = ['inn', 'address', 'industry', 'legal_name', 'vat_code', 'vat_status', 'bank_account', 'mfo', 'director', 'contract_no', 'contract_date', 'manager_id']; await q(`update companies set ${F.map((f, i) => `${f}=$${i + 2}`).join(',')},credit_limit=greatest(credit_limit,$${F.length + 2}),blacklist=case when 'block' in (blacklist,$${F.length + 3}) then 'block' when 'warn' in (blacklist,$${F.length + 3}) then 'warn' else 'none' end where id=$1`, [into, ...F.map((f) => (b[f] === null || b[f] === '' ? a[f] : b[f]) ?? null), a.credit_limit, a.blacklist]);
  await audit(q, user, 'company.merge', 'company', into, { name: a.name }, { name: b.name }); await emit(q, 'customer'); await emit(q, 'money'); return { ok: true, id: into };
}
