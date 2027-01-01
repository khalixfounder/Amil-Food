import { D, m2, bad, Fail, notifyStaff, setting, currentRate, type Q, type Row } from './core.ts';
import { priceOf, createOrder, customerFor, unitFactor } from './sales.service.ts';
import { num, unitChain } from '@amil/shared';

/** Sayt va Telegram bot bitta katalog, narx, qoldiq va buyurtma navbatidan foydalanadi. */
const PUBLIC = 'p.id,p.slug,p.sku,p.name,p.trade_name,p.e_code,p.source,p.manufacturer,p.country,p.summary,p.description,p.seo,p.industries,p.problems,p.swelling,p.acid,p.heat,p.frost,p.facts,p.photo,p.dosage,p.storage,p.shelf_months,p.min_order,p.bag_kg,p.popular,p.sort,p.oos_mode,p.price,p.price_currency,p.updated_at,p.search,(select k.slug from categories k where k.id=p.category_id) category,(select k.name from categories k where k.id=p.category_id) category_name';
const STOCK = `(select coalesce(sum(s.on_hand-s.reserved-s.quarantine),0) from stock_totals s where s.product_id=p.id) open_qty,(select coalesce(sum(s.in_transit),0) from stock_totals s where s.product_id=p.id) transit_qty,(select coalesce(sum(s.yellow),0) from stock_totals s where s.product_id=p.id) low_mark`;
const state = (r: Row) => (D(r.open_qty).gte(r.bag_kg) ? (D(r.open_qty).lte(D(r.low_mark).gt(0) ? r.low_mark : D(r.bag_kg).mul(4)) ? 'low' : 'in') : D(r.transit_qty).gt(0) ? 'transit' : 'order');
/** O'zbekcha tutuq belgilari va kirill/lotin farqi qidiruvga xalaqit bermasin. */
export const norm = (s: string) => s.toLowerCase().replace(/[‘’'`ʻʼ]/g, '').replace(/ё/g, 'е').replace(/\s+/g, ' ').replace(/[eе][\s-]?(\d{3,4})/g, 'e$1').trim();

async function present(q: Q, rows: Row[], rate: string, guest: string): Promise<Row[]> {
  const out: Row[] = []; for (const r of rows) {
    const pr = await priceOf(q, r, r.min_order, null, rate); const s = state(r); if (s === 'order' && r.oos_mode === 'hide') continue;
    const { price: _p, price_currency: _c, search: _s, open_qty: _o, transit_qty: _t, low_mark: _l, ...pub } = r; const hide = guest === 'hidden';
    out.push({ ...pub, stock: s, price: hide || !pr ? null : pr.price, list_price: hide || !pr ? null : pr.list });
  } return out;
}
export async function findProducts(q: Q, i: { q?: string; category?: string; industry?: string; problem?: string; slug?: string; id?: string; channel: 'site' | 'bot' }, max = 120) {
  const v: unknown[] = [i.channel]; const w = ["p.status='published'", '$1=any(p.channels)']; const add = (s: string, x: unknown) => { v.push(x); w.push(s.replace('?', `$${v.length}`)); };
  if (i.category) add('p.category_id=(select id from categories where slug=?)', i.category); if (i.industry) add('?=any(p.industries)', i.industry); if (i.problem) add('?=any(p.problems)', i.problem); if (i.slug) add('p.slug=?', i.slug); if (i.id) add('p.id=?', i.id);
  let order = 'p.sort,p.sku'; if (i.q?.trim()) { v.push(norm(i.q)); const n = v.length; w.push(`(p.search like '%'||replace(replace($${n},'%',''),'_','')||'%' or word_similarity($${n},p.search)>0.42)`); order = `(p.search like '%'||$${n}||'%') desc, word_similarity($${n},p.search) desc, p.sort`; }
  return present(q, await q(`select ${PUBLIC},${STOCK} from products p where ${w.join(' and ')} order by ${order} limit ${max}`, v), await currentRate(q), await setting(q, 'guest_price', 'from'));
}
export async function unitsOf(q: Q, product: string) { return (await q('select distinct on (unit) unit,factor,gross_factor from product_units where product_id=$1 and active and valid_from<=current_date order by unit,valid_from desc', [product])).sort((a, b) => Number(a.factor) - Number(b.factor)); }
/** Onlayn buyurtma shu ombordan band qilinadi. */
export const shopStore = (q: Q) => setting(q, 'site_warehouse', 1); export const freeKg = async (q: Q, product: string): Promise<string> => (await q('select on_hand-reserved-quarantine v from stock_totals where product_id=$1 and warehouse_id=$2', [product, await shopStore(q)]))[0]?.v ?? '0';
/** Savatni server narxi va qoldig'i bilan qayta hisoblaydi (FR-3.3). */
export async function quoteOf(q: Q, lines: { productId: string; unit: string; qty: string }[]) {
  const rate = await currentRate(q); const out: Row[] = []; let total = D(0), all = D(0);
  for (const l of lines) {
    const [p] = await q(`select ${PUBLIC},${STOCK} from products p where p.id=$1 and p.status='published'`, [l.productId]); if (!p) { out.push({ ...l, gone: true }); continue; }
    const qty = D(l.qty).mul(await unitFactor(q, p.id, l.unit)); const pr = await priceOf(q, p, qty.toString(), null, rate); const sum = m2(D(pr?.price ?? 0).mul(qty)); total = total.plus(sum); all = all.plus(qty);
    out.push({ ...l, name: p.name, slug: p.slug, photo: p.photo, kg: qty.toString(), price: pr?.price ?? null, sum, enough: D(await freeKg(q, p.id)).gte(qty), stock: state(p), minOrder: p.min_order, belowMin: qty.lt(p.min_order), chain: unitChain(Number(l.qty), l.unit, qty.div(l.qty).toNumber()) });
  }
  const d = await setting(q, 'delivery', { fee: 0, freeFrom: 0 }); return { lines: out, total: m2(total), kg: all.toString(), delivery: { fee: total.gte(d.freeFrom) ? 0 : Number(d.fee), freeFrom: Number(d.freeFrom) } };
}
export type Basket = { name: string; phone: string; company?: string; lang: string; lines: { productId: string; unit: string; qty: string; expected?: string }[]; method: 'cash' | 'transfer'; delivery: 'pickup' | 'delivery'; address?: string; comment?: string; channel: 'site' | 'bot'; key: string };
/** Saytdan yoki botdan buyurtma: ro'yxatdan o'tish yo'q, mijoz telefon raqami bo'yicha “Mijozlar”ga tushadi. */
export async function placeOrder(q: Q, i: Basket): Promise<Row> {
  if (i.delivery === 'delivery' && !i.address) throw bad('Yetkazish manzilini yozing', 'ADDRESS');
  await q('select pg_advisory_xact_lock(hashtextextended($1,0))', [i.key]); const [dup] = await q('select id,no,total from orders where idempotency_key=$1', [i.key]); if (dup) return dup;
  const c = await customerFor(q, { name: i.name, phone: i.phone, company: i.company, address: i.address, lang: i.lang, source: i.channel });
  // Bitta raqam omborni band qilib tashlamasin
  const [w] = await q("select count(*)::int n from orders where contact_id=$1 and status='new' and channel in ('site','bot')", [c.contact]); if (w!.n >= 5) throw new Fail(429, 'WAITING', 'Bu raqamdan 5 ta buyurtma tasdiqlanishni kutyapti. Menejer tez orada qo‘ng‘iroq qiladi');
  const o = await createOrder(q, { channel: i.channel, company: c.company, contact: c.contact, guest: true, warehouse: await shopStore(q), lines: i.lines, method: i.method, delivery: i.delivery, address: i.address, comment: i.comment, key: i.key });
  await notifyStaff(q, 'orders.write', 'order_new', { no: o.no, total: num(o.total, 0) }); return { id: o.id, no: o.no, total: o.total };
}
