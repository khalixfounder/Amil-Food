import { D, one, nextNo, audit, emit, conflict, type Q, type Row } from './core.ts';
import * as stock from './stock.service.ts';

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
