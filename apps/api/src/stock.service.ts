import { D, q6, conflict, bad, emit, type Q, type Row } from './core.ts';

/** Qoldiq faqat shu fayldagi funksiyalar orqali o'zgaradi. Hammasi tranzaksiya ichida chaqiriladi. */
export type Doc = { no: string; kind: string; user: string | null; note?: string };
export type Lot = { batch_id: string; qty: string; unit_cost: string };

export async function lockTotal(q: Q, product: string, wh: number): Promise<Row> {
  await q('insert into stock_totals(product_id,warehouse_id) values ($1,$2) on conflict do nothing', [product, wh]);
  return (await q('select * from stock_totals where product_id=$1 and warehouse_id=$2 for update', [product, wh]))[0]!;
}
const move = (q: Q, p: string, b: string, w: number, qty: string, bucket: string, d: Doc) =>
  q('insert into stock_movements(product_id,batch_id,warehouse_id,qty,bucket,kind,doc_no,user_id,note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [p, b, w, qty, bucket, d.kind, d.no, d.user, d.note ?? null]);
const changed = (q: Q, product: string) => emit(q, 'stock', { productId: product, public: true });

/** Muddati o'tgan partiyalarni sotuvdan yopadi (FR-9.4). */
export async function sweepExpired(q: Q, product: string, wh: number) {
  await lockTotal(q, product, wh);
  for (const r of await q('select s.batch_id,s.qty-s.quarantine free from batch_stock s join batches b on b.id=s.batch_id where b.product_id=$1 and s.warehouse_id=$2 and b.expires_at<=current_date and s.qty>s.quarantine for update of s', [product, wh])) {
    const t = await lockTotal(q, product, wh);
    const open = D(t.on_hand).minus(t.reserved).minus(t.quarantine); const n = D(r.free).gt(open) ? open : D(r.free); // band qismi bo'lsa, u terishda rad etiladi
    if (n.gt(0)) await quarantine(q, product, r.batch_id, wh, n.toString(), { no: 'MUDDAT', kind: 'expired', user: null });
  }
}
export const available = (t: Row) => D(t.on_hand).minus(t.reserved).minus(t.quarantine);

export async function reserve(q: Q, product: string, wh: number, qty: string, ref: { item?: string; shift?: string }) {
  await sweepExpired(q, product, wh);
  const t = await lockTotal(q, product, wh);
  if (available(t).lt(qty)) {
    const other = await q('select w.name, s.on_hand-s.reserved-s.quarantine free from stock_totals s join warehouses w on w.id=s.warehouse_id where s.product_id=$1 and s.warehouse_id<>$2 and s.on_hand-s.reserved-s.quarantine>0', [product, wh]);
    const [eta] = await q("select min(p.eta) eta from purchase_orders p join purchase_items i on i.purchase_id=p.id where i.product_id=$1 and p.status in ('in_transit','partial')", [product]);
    throw conflict(available(t).lte(0) ? 'Tovar tugadi' : `Qoldiq yetmaydi: ${available(t).toString()} kg bor`, 'OUT_OF_STOCK', { productId: product, available: available(t).toString(), other, eta: eta?.eta ?? null });
  }
  await q('update stock_totals set reserved=reserved+$3 where product_id=$1 and warehouse_id=$2', [product, wh, qty]);
  await q('insert into reservations(order_item_id,shift_id,product_id,warehouse_id,qty) values ($1,$2,$3,$4,$5)', [ref.item ?? null, ref.shift ?? null, product, wh, qty]);
  await changed(q, product);
}
/** Bandni (to'liq yoki qisman) yechadi. */
export async function release(q: Q, where: { item?: string; shift?: string; product?: string }, qty?: string) {
  const rows = where.item ? await q('select * from reservations where order_item_id=$1', [where.item]) : await q('select * from reservations where shift_id=$1 and ($2::uuid is null or product_id=$2) order by product_id', [where.shift, where.product ?? null]);
  for (const r of rows) {
    await lockTotal(q, r.product_id, r.warehouse_id);
    const [cur] = await q('select * from reservations where id=$1 for update', [r.id]); if (!cur) continue;
    const n = qty == null || D(qty).gt(cur.qty) ? D(cur.qty) : D(qty);
    await q('update stock_totals set reserved=reserved-$3 where product_id=$1 and warehouse_id=$2', [r.product_id, r.warehouse_id, n.toString()]);
    if (n.eq(cur.qty)) await q('delete from reservations where id=$1', [r.id]); else await q('update reservations set qty=qty-$2 where id=$1', [r.id, n.toString()]);
    await changed(q, r.product_id);
  }
}
/** FEFO: muddati eng yaqin partiya birinchi chiqadi. Belgilangan partiya berilsa, chetlashish sababi shart. */
export async function takeFefo(q: Q, product: string, wh: number, qty: string, d: Doc, pick?: { batch: string; reason: string }): Promise<Lot[]> {
  const t = await lockTotal(q, product, wh);
  if (available(t).lt(qty)) throw conflict('Tovar tugadi', 'OUT_OF_STOCK', { productId: product, available: available(t).toString() });
  const rows = await q(`select s.batch_id,s.qty-s.quarantine free,b.unit_cost,b.code from batch_stock s join batches b on b.id=s.batch_id
    where b.product_id=$1 and s.warehouse_id=$2 and s.qty>s.quarantine and b.expires_at>current_date and ($3::uuid is null or b.id=$3) order by b.expires_at,b.received_at,b.id for update of s`, [product, wh, pick?.batch ?? null]);
  let left = D(qty); const lots: Lot[] = [];
  for (const r of rows) {
    if (left.lte(0)) break; const n = left.gt(r.free) ? D(r.free) : left;
    await q('update batch_stock set qty=qty-$3 where batch_id=$1 and warehouse_id=$2', [r.batch_id, wh, n.toString()]);
    await move(q, product, r.batch_id, wh, n.neg().toString(), 'stock', pick ? { ...d, note: `FEFOdan chetlashish: ${pick.reason}` } : d);
    lots.push({ batch_id: r.batch_id, qty: q6(n), unit_cost: r.unit_cost }); left = left.minus(n);
  }
  if (left.gt(0)) throw conflict('Yaroqli partiya yetmaydi', 'OUT_OF_STOCK', { productId: product });
  await q('update stock_totals set on_hand=on_hand-$3 where product_id=$1 and warehouse_id=$2', [product, wh, qty]);
  await checkLow(q, product, wh); await changed(q, product); return lots;
}
/** Partiyaga kirim. quarantine=true bo'lsa sotuvga ochilmaydi. */
export async function putBatch(q: Q, product: string, batch: string, wh: number, qty: string, d: Doc, toQuarantine = false) {
  await lockTotal(q, product, wh); const k = toQuarantine ? qty : '0';
  await q('insert into batch_stock(batch_id,warehouse_id,qty,quarantine) values ($1,$2,$3,$4) on conflict (batch_id,warehouse_id) do update set qty=batch_stock.qty+$3, quarantine=batch_stock.quarantine+$4', [batch, wh, qty, k]);
  await q('update stock_totals set on_hand=on_hand+$3, quarantine=quarantine+$4 where product_id=$1 and warehouse_id=$2', [product, wh, qty, k]);
  await move(q, product, batch, wh, qty, toQuarantine ? 'quarantine' : 'stock', d); await changed(q, product);
}
/** Muayyan partiyadan chiqim: ko'chirish, hisobdan chiqarish, sanoq farqi. */
export async function takeBatch(q: Q, product: string, batch: string, wh: number, qty: string, d: Doc, fromQuarantine = false) {
  await lockTotal(q, product, wh);
  const [s] = await q('select qty,quarantine from batch_stock where batch_id=$1 and warehouse_id=$2 for update', [batch, wh]);
  const free = s ? (fromQuarantine ? D(s.quarantine) : D(s.qty).minus(s.quarantine)) : D(0);
  if (free.lt(qty)) throw conflict(`Partiyada yetarli qoldiq yo‘q: ${free.toString()} kg`, 'OUT_OF_STOCK');
  const k = fromQuarantine ? qty : '0';
  await q('update batch_stock set qty=qty-$3, quarantine=quarantine-$4 where batch_id=$1 and warehouse_id=$2', [batch, wh, qty, k]);
  await q('update stock_totals set on_hand=on_hand-$3, quarantine=quarantine-$4 where product_id=$1 and warehouse_id=$2', [product, wh, qty, k]);
  await move(q, product, batch, wh, D(qty).neg().toString(), fromQuarantine ? 'quarantine' : 'stock', d); await checkLow(q, product, wh); await changed(q, product);
}
/** Sotuvdan karantinga (+) yoki karantindan sotuvga (−). Umumiy qoldiq o'zgarmaydi. */
export async function quarantine(q: Q, product: string, batch: string, wh: number, qty: string, d: Doc) {
  await lockTotal(q, product, wh); if (D(qty).isZero()) throw bad('Miqdor kiriting');
  const [s] = await q('select qty,quarantine from batch_stock where batch_id=$1 and warehouse_id=$2 for update', [batch, wh]); const next = D(s?.quarantine).plus(qty);
  if (!s || next.lt(0) || next.gt(s.qty)) throw conflict('Partiyada bunday miqdor yo‘q', 'OUT_OF_STOCK');
  await q('update batch_stock set quarantine=quarantine+$3 where batch_id=$1 and warehouse_id=$2', [batch, wh, qty]);
  await q('update stock_totals set quarantine=quarantine+$3 where product_id=$1 and warehouse_id=$2', [product, wh, qty]);
  await move(q, product, batch, wh, D(qty).neg().toString(), 'stock', d); await move(q, product, batch, wh, qty, 'quarantine', d); await changed(q, product);
}
async function checkLow(q: Q, product: string, wh: number) {
  const [t] = await q('select s.*,p.name from stock_totals s join products p on p.id=s.product_id where product_id=$1 and warehouse_id=$2', [product, wh]);
  if (!t || D(t.yellow).lte(0) || available(t).gte(t.yellow)) return;
  const ref = `low:${product}:${wh}`; const [has] = await q("select 1 from tasks where ref=$1 and status='open'", [ref]); if (has) return;
  await q("insert into tasks(title,kind,ref) values ($1,'purchase_suggest',$2)", [`${t.name.uz}: qoldiq minimaldan tushdi, xarid kerak`, ref]);
}
