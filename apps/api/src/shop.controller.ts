import { Body, Controller, Get, Inject, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Db, parse, zPhone, zId, zPos, zNum, setting, notFound, one, nextNo, emit, notifyStaff } from './core.ts';
import { limit } from './limit.ts';
import { findProducts, placeOrder, quoteOf, unitsOf } from './shop.service.ts';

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
    return findProducts(this.db.q, i);
  }
  @Get('catalog/products/:slug') async item(@Param('slug') slug: string) {
    const q = this.db.q; const [x] = await findProducts(q, { slug, channel: 'site' }); if (!x) throw notFound('Mahsulot topilmadi');
    const [eta] = await q("select min(o.eta) eta from purchase_orders o join purchase_items i on i.purchase_id=o.id where i.product_id=$1 and o.status in ('in_transit','partial')", [x.id]);
    return { ...x, units: await unitsOf(q, x.id), eta: eta?.eta ?? null, docs: await q("select kind,title,url from documents where entity='product' and entity_id=$1", [x.id]) };
  }
  @Post('catalog/quote') quote(@Body() b: unknown) { return quoteOf(this.db.q, parse(z.object({ lines: z.array(z.object({ productId: zId, unit: z.string().max(12), qty: zPos })).max(60) }), b).lines); }
  @Post('leads') async lead(@Body() b: any, @Req() req: Request) {
    limit(req, 'lead', 6); if (b?.website) return { ok: true, no: '' }; // bot tuzog'i: ko'rinmas maydon to'ldirilgan
    const i = parse(z.object({ kind: z.enum(['sample', 'callback', 'question']), name: z.string().trim().min(2, 'ismingizni yozing').max(120), phone: zPhone, company: z.string().max(200).optional(), productId: zId.nullish(), message: z.string().max(2000).optional(), source: z.string().max(80).default('site') }), b);
    return this.db.tx(async (q) => { const [r] = await q('insert into leads(no,kind,name,phone,company,product_id,message,source) values ($1,$2,$3,$4,$5,$6,$7,$8) returning no', [await nextNo(q, 'MRJ'), i.kind, i.name, i.phone, i.company ?? null, i.productId ?? null, i.message ?? null, i.source]); await emit(q, 'lead'); await notifyStaff(q, 'customers.write', 'lead_new', { name: i.name, phone: i.phone }); return { ok: true, no: r!.no }; });
  }
  @Post('catalog/notify-me') async sub(@Body() b: unknown, @Req() req: Request) { limit(req, 'lead', 10); const i = parse(z.object({ productId: zId, phone: zPhone }), b); await this.db.q('insert into stock_subscriptions(product_id,phone) values ($1,$2) on conflict (product_id,phone) do update set notified_at=null', [i.productId, i.phone]); return { ok: true }; }

  @Post('orders') async order(@Body() b: any, @Req() req: Request) {
    limit(req, 'order', 8); if (b?.website) return { no: '', total: '0' }; // bot tuzog'i
    const i = parse(z.object({ name: z.string().trim().min(2, 'ismingizni yozing').max(120), phone: zPhone, company: z.string().trim().max(200).optional(), lang: z.enum(['uz', 'ru', 'en']).default('uz'), lines: z.array(z.object({ productId: zId, unit: z.string().max(12), qty: zPos, expected: zNum.optional() })).min(1).max(60), method: z.enum(['cash', 'transfer']), delivery: z.enum(['pickup', 'delivery']), address: z.string().trim().max(400).optional(), comment: z.string().trim().max(1000).optional(), channel: z.enum(['site', 'bot']).default('site'), key: z.string().min(8).max(80) }), b);
    return this.db.tx((q) => placeOrder(q, i));
  }
}
