import { Body, Controller, Get, Inject, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Db, Fail, parse, zPhone, zId, zPos, zNum, D, m2, setting, currentRate, bad, notFound, one, nextNo, emit, notifyStaff, type Q, type Row } from './core.ts';
import { limit } from './limit.ts';
import { priceOf, createOrder, customerFor, unitFactor } from './sales.service.ts';
import { unitChain } from '@amil/shared';

const PUBLIC = 'p.id,p.slug,p.sku,p.name,p.trade_name,p.e_code,p.source,p.manufacturer,p.country,p.summary,p.description,p.seo,p.industries,p.problems,p.swelling,p.acid,p.heat,p.frost,p.facts,p.photo,p.dosage,p.storage,p.shelf_months,p.min_order,p.bag_kg,p.popular,p.sort,p.oos_mode,p.price,p.price_currency,p.updated_at,p.search,(select k.slug from categories k where k.id=p.category_id) category,(select k.name from categories k where k.id=p.category_id) category_name';
const STOCK = `(select coalesce(sum(s.on_hand-s.reserved-s.quarantine),0) from stock_totals s where s.product_id=p.id) open_qty,(select coalesce(sum(s.in_transit),0) from stock_totals s where s.product_id=p.id) transit_qty,(select coalesce(sum(s.yellow),0) from stock_totals s where s.product_id=p.id) low_mark`;
const state = (r: Row) => (D(r.open_qty).gte(r.bag_kg) ? (D(r.open_qty).lte(D(r.low_mark).gt(0) ? r.low_mark : D(r.bag_kg).mul(4)) ? 'low' : 'in') : D(r.transit_qty).gt(0) ? 'transit' : 'order');
/** O'zbekcha tutuq belgilari va kirill/lotin farqi qidiruvga xalaqit bermasin. */
export const norm = (s: string) => s.toLowerCase().replace(/[‘’'`ʻʼ]/g, '').replace(/ё/g, 'е').replace(/\s+/g, ' ').replace(/[eе][\s-]?(\d{3,4})/g, 'e$1').trim();

async function present(q: Q, rows: Row[], rate: string, guest: string) {
  const out = []; for (const r of rows) {
    const pr = await priceOf(q, r, r.min_order, null, rate); const s = state(r); if (s === 'order' && r.oos_mode === 'hide') continue;
    const { price: _p, price_currency: _c, search: _s, open_qty: _o, transit_qty: _t, low_mark: _l, ...pub } = r; const hide = guest === 'hidden';
    out.push({ ...pub, stock: s, price: hide || !pr ? null : pr.price, list_price: hide || !pr ? null : pr.list });
  } return out;
}

@Controller()
export class ShopController {
  constructor(@Inject(Db) private db: Db) {}
  @Get('health') async health() { await this.db.q('select 1'); return { ok: true }; }
  @Get('files/:id') async file(@Param('id') id: string, @Res() res: Response) { const f = await one(this.db.q, 'select mime,bytes from files where id=$1', [parse(zId, id)], 'Rasm topilmadi'); res.setHeader('content-type', f.mime); res.setHeader('cache-control', 'public, max-age=31536000, immutable'); res.end(f.bytes); }
  @Get('catalog/config') async config() {
    const q = this.db.q; return { phone: await setting(q, 'phone', ''), phone2: await setting(q, 'phone2', ''), telegram: await setting(q, 'telegram', ''), address: await setting(q, 'address', {}), demo: await setting(q, 'demo', false), guestPrice: await setting(q, 'guest_price', 'from'), delivery: await setting(q, 'delivery', { fee: 0, freeFrom: 0 }), content: await setting(q, 'content', {}), categories: await q("select c.slug,c.name,count(p.id)::int n from categories c left join products p on p.category_id=c.id and p.status='published' and 'site'=any(p.channels) group by c.id order by c.sort") };
  }
  @Get('catalog/products') async list(@Query() qs: any) {
    const i = parse(z.object({ q: z.string().max(120).optional(), category: z.string().max(60).optional(), industry: z.string().max(40).optional(), problem: z.string().max(40).optional(), channel: z.enum(['site', 'bot']).default('site') }), qs);
    const v: unknown[] = [i.channel]; const w = ["p.status='published'", '$1=any(p.channels)']; const add = (s: string, x: unknown) => { v.push(x); w.push(s.replace('?', `$${v.length}`)); };
    if (i.category) add('p.category_id=(select id from categories where slug=?)', i.category); if (i.industry) add('?=any(p.industries)', i.industry); if (i.problem) add('?=any(p.problems)', i.problem);
    let order = 'p.sort,p.sku'; if (i.q?.trim()) { v.push(norm(i.q)); const n = v.length; w.push(`(p.search like '%'||replace(replace($${n},'%',''),'_','')||'%' or word_similarity($${n},p.search)>0.42)`); order = `(p.search like '%'||$${n}||'%') desc, word_similarity($${n},p.search) desc, p.sort`; }
    const rows = await this.db.q(`select ${PUBLIC},${STOCK} from products p where ${w.join(' and ')} order by ${order} limit 120`, v);
    return present(this.db.q, rows, await currentRate(this.db.q), await setting(this.db.q, 'guest_price', 'from'));
  }
  @Get('catalog/products/:slug') async item(@Param('slug') slug: string) {
    const q = this.db.q; const p = await one(q, `select ${PUBLIC},${STOCK} from products p where p.slug=$1 and p.status='published' and 'site'=any(p.channels)`, [slug], 'Mahsulot topilmadi');
    const rate = await currentRate(q); const [x] = await present(q, [p], rate, await setting(q, 'guest_price', 'from')); if (!x) throw notFound('Mahsulot topilmadi');
    const units = await q("select distinct on (unit) unit,factor,gross_factor from product_units where product_id=$1 and active and valid_from<=current_date order by unit,valid_from desc", [p.id]);
    const [eta] = await q("select min(o.eta) eta from purchase_orders o join purchase_items i on i.purchase_id=o.id where i.product_id=$1 and o.status in ('in_transit','partial')", [p.id]);
    return { ...x, units: units.sort((a, b) => Number(a.factor) - Number(b.factor)), eta: eta?.eta ?? null, docs: await q("select kind,title,url from documents where entity='product' and entity_id=$1", [p.id]) };
  }
  /** Savatni server narxi va qoldig'i bilan qayta hisoblaydi (FR-3.3). */
  @Post('catalog/quote') async quote(@Body() b: unknown) {
    const i = parse(z.object({ lines: z.array(z.object({ productId: zId, unit: z.string().max(12), qty: zPos })).max(60) }), b); const q = this.db.q; const rate = await currentRate(q); const out = []; let total = D(0), all = D(0);
    for (const l of i.lines) {
      const [p] = await q(`select ${PUBLIC},${STOCK} from products p where p.id=$1 and p.status='published'`, [l.productId]); if (!p) { out.push({ ...l, gone: true }); continue; }
      const qty = D(l.qty).mul(await unitFactor(q, p.id, l.unit)); const pr = await priceOf(q, p, qty.toString(), null, rate); const sum = m2(D(pr?.price ?? 0).mul(qty)); total = total.plus(sum); all = all.plus(qty);
      out.push({ ...l, name: p.name, slug: p.slug, photo: p.photo, kg: qty.toString(), price: pr?.price ?? null, sum, enough: D(p.open_qty).gte(qty), stock: state(p), minOrder: p.min_order, belowMin: qty.lt(p.min_order), chain: unitChain(Number(l.qty), l.unit, qty.div(l.qty).toNumber()) });
    }
    const d = await setting(q, 'delivery', { fee: 0, freeFrom: 0 }); return { lines: out, total: m2(total), kg: all.toString(), delivery: { fee: total.gte(d.freeFrom) ? 0 : d.fee, freeFrom: d.freeFrom } };
  }
  @Post('leads') async lead(@Body() b: any, @Req() req: Request) {
    limit(req, 'lead', 6); if (b?.website) return { ok: true, no: '' }; // bot tuzog'i: ko'rinmas maydon to'ldirilgan
    const i = parse(z.object({ kind: z.enum(['sample', 'callback', 'question']), name: z.string().trim().min(2, 'ismingizni yozing').max(120), phone: zPhone, company: z.string().max(200).optional(), productId: zId.nullish(), message: z.string().max(2000).optional(), source: z.string().max(80).default('site') }), b);
    return this.db.tx(async (q) => { const [r] = await q('insert into leads(no,kind,name,phone,company,product_id,message,source) values ($1,$2,$3,$4,$5,$6,$7,$8) returning no', [await nextNo(q, 'MRJ'), i.kind, i.name, i.phone, i.company ?? null, i.productId ?? null, i.message ?? null, i.source]); await emit(q, 'lead'); await notifyStaff(q, 'customers.write', 'lead_new', { name: i.name, phone: i.phone }); return { ok: true, no: r!.no }; });
  }
  @Post('catalog/notify-me') async sub(@Body() b: unknown, @Req() req: Request) { limit(req, 'lead', 10); const i = parse(z.object({ productId: zId, phone: zPhone }), b); await this.db.q('insert into stock_subscriptions(product_id,phone) values ($1,$2) on conflict (product_id,phone) do update set notified_at=null', [i.productId, i.phone]); return { ok: true }; }

  /** Saytdan yoki botdan buyurtma: ro'yxatdan o'tish yo'q, mijoz telefon raqami bo'yicha “Mijozlar”ga tushadi. */
  @Post('orders') async order(@Body() b: any, @Req() req: Request) {
    limit(req, 'order', 8); if (b?.website) return { no: '', total: '0' }; // bot tuzog'i
    const i = parse(z.object({ name: z.string().trim().min(2, 'ismingizni yozing').max(120), phone: zPhone, company: z.string().trim().max(200).optional(), lang: z.enum(['uz', 'ru', 'en']).default('uz'), lines: z.array(z.object({ productId: zId, unit: z.string().max(12), qty: zPos, expected: zNum.optional() })).min(1).max(60), method: z.enum(['cash', 'transfer']), delivery: z.enum(['pickup', 'delivery']), address: z.string().trim().max(400).optional(), comment: z.string().trim().max(1000).optional(), channel: z.enum(['site', 'bot']).default('site'), key: z.string().min(8).max(80) }), b);
    if (i.delivery === 'delivery' && !i.address) throw bad('Yetkazish manzilini yozing', 'ADDRESS');
    return this.db.tx(async (q) => {
      await q('select pg_advisory_xact_lock(hashtextextended($1,0))', [i.key]); const [dup] = await q('select id,no,total from orders where idempotency_key=$1', [i.key]); if (dup) return dup;
      const c = await customerFor(q, { name: i.name, phone: i.phone, company: i.company, address: i.address, lang: i.lang, source: i.channel });
      // Bitta raqam omborni band qilib tashlamasin
      const [w] = await q("select count(*)::int n from orders where contact_id=$1 and status='new' and channel in ('site','bot')", [c.contact]); if (w!.n >= 5) throw new Fail(429, 'WAITING', 'Bu raqamdan 5 ta buyurtma tasdiqlanishni kutyapti. Menejer tez orada qo‘ng‘iroq qiladi');
      const o = await createOrder(q, { channel: i.channel, company: c.company, contact: c.contact, guest: true, warehouse: await setting(q, 'site_warehouse', 1), lines: i.lines, method: i.method, delivery: i.delivery, address: i.address, comment: i.comment, key: i.key });
      await notifyStaff(q, 'orders.write', 'order_new', { no: o.no, total: D(o.total).toFixed(0) }); return { id: o.id, no: o.no, total: o.total };
    });
  }
}
