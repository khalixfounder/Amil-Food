// TZ 20.1 qabul testlari uchun umumiy tayyorgarlik. Haqiqiy PostgreSQL va HTTP orqali.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import pg from 'pg';
// Har test fayli o'z bazasida ishlaydi, shuning uchun fayllar bir vaqtda yuradi: amil_test_savdo, amil_test_boshqaruv, amil_test_excel
const root = process.env.DATABASE_URL ?? ''; if (!/test/.test(new URL(root).pathname)) throw new Error('Testlar faqat nomida “test” bor bazada ishlaydi');
const name = `amil_test_${basename(process.argv[1]!, '.test.ts')}`; if (!/^[a-z_]+$/.test(name)) throw new Error('Test fayli nomi noto‘g‘ri');
{ const c = new pg.Client({ connectionString: root }); await c.connect(); await c.query(`drop database if exists ${name} with (force)`); await c.query(`create database ${name}`); await c.end(); }
const url = new URL(root); url.pathname = `/${name}`; process.env.DATABASE_URL = url.toString(); process.env.TELEGRAM_BOT_TOKEN = '123:test'; process.env.SECRET_KEY = 'faqat-test-uchun'; process.env.BACKUP_DIR = mkdtempSync(join(tmpdir(), 'amil-zaxira-')); process.env.TELEGRAM_API = 'http://127.0.0.1:9';
const { migrate } = await import('../src/migrate.ts'); const { createApp, realtime } = await import('../src/app.ts'); const { Db } = await import('../src/core.ts'); const { seedBase, seedUsers, DEMO_PASSWORD } = await import('../src/seed.ts'); 
await migrate(); const app = await createApp(); await app.listen(0, '127.0.0.1'); const db = app.get(Db); const base = `${await app.getUrl()}/api`; const stopWs = await realtime(app.getHttpServer(), db); const q = db.q;
export { base, db, q, DEMO_PASSWORD };
type R = { s: number; b: any; cookie: string };
export const call = async (m: string, p: string, body?: unknown, cookie = ''): Promise<R> => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let b: any = t; try { b = JSON.parse(t); } catch {} return { s: r.status, b, cookie: (r.headers.getSetCookie()[0] ?? '').split(';')[0]! }; };
export const ok = (r: R) => { assert.ok(r.s < 300, `${r.s} ${JSON.stringify(r.b)}`); return r.b; };
export const staff = async (n: number) => { await q('delete from otp_codes where phone=$1', [`+9989000000${String(n).padStart(2, '0')}`]); const l = ok(await call('POST', '/auth/staff/login', { phone: `+9989000000${String(n).padStart(2, '0')}`, password: DEMO_PASSWORD })); const v = await call('POST', '/auth/staff/verify', { challenge: l.challenge, code: l.devCode }); ok(v); return v.cookie; };
/** Saytdan buyurtma: kirish yo'q, faqat ism va telefon. */
export const site = (phone: string, slug: string, qty: number, extra: object = {}) => call('POST', '/orders', { name: 'Sayt mijozi', phone, lines: [{ productId: P[slug], unit: 'bag', qty }], method: 'cash', delivery: 'pickup', key: randomUUID(), ...extra });
export let dir = '', mgr = '', kas = '', store = '', acc = ''; export const P: Record<string, string> = {}; export let supplier = ''; export const far = '2028-06-01', near = '2027-06-01';
/** Mahsulotni TZdagidek xarid → kirim orqali omborga kiritadi. */
export const stockIn = async (slug: string, qty: number, price = '0.80', expiresAt = far, costs: [string, string][] = []) => { const po = ok(await call('POST', '/purchases', { supplierId: supplier, warehouseId: 1, currency: 'USD', rate: '12500', items: [{ productId: P[slug], qty, price }] }, dir)); const full = ok(await call('GET', `/purchases/${po.id}`, undefined, dir)); const b = ok(await call('POST', `/purchases/${po.id}/receive`, { lines: [{ itemId: full.items[0].id, qty, expiresAt }] }, store)); for (const [kind, amount] of costs) ok(await call('POST', `/purchases/${po.id}/landed-costs`, { kind, amount }, dir)); return { po, batch: b[0], }; };
export const open = async (slug: string) => Number((await q('select on_hand-reserved-quarantine v from stock_totals where product_id=$1 and warehouse_id=1', [P[slug]]))[0]?.v ?? 0);
export const sale = (slug: string, unit: string, qty: number | string, extra: object = {}, cookie = kas) => call('POST', '/pos/sales', { key: randomUUID(), lines: [{ productId: P[slug], unit, qty }], payments: [{ method: 'cash', amount: 1e9 }], ...extra }, cookie);
export const company = async (name: string, limit: number, phone: string) => { const c = ok(await call('POST', '/customers', { name, phone, contact: 'Test' }, mgr)); ok(await call('POST', `/customers/${c.id}`, { creditLimit: limit, paymentDays: 14 }, dir)); return c.id as string; };

await db.q("insert into exchange_rates values (current_date,'cbu',12500)"); await db.tx((t) => seedBase(t, true)); await db.tx(seedUsers); for (const r of await q('select id,slug from products')) P[r.slug] = r.id; await q('update products set offline_quota=0,min_price=null'); await q('update modules set enabled=true'); await q("insert into warehouses(name) values ('Ikkinchi ombor')");
[dir, mgr, kas, store, acc] = await Promise.all([2, 3, 4, 5, 7].map(staff)) as any; supplier = ok(await call('POST', '/purchases/suppliers', { name: 'Test yetkazib beruvchi' }, dir)).id; ok(await call('POST', '/pos/shift/open', { uzs: 100000 }, kas)); await q("update products set price=15000 where slug='kartoshka-kraxmali'"); await q('delete from price_tiers');
after(async () => { stopWs(); await app.close(); });

/** Har faylning oxirgi testi: yig'ma qoldiq, partiyalar va jurnal bir-biriga teng. */
export const balanced = async () => {const bad = await q(`select t.product_id from stock_totals t left join (select b.product_id,s.warehouse_id,sum(s.qty) v,sum(s.quarantine) k from batch_stock s join batches b on b.id=s.batch_id group by 1,2) x using(product_id,warehouse_id) left join (select product_id,warehouse_id,sum(qty) v from stock_movements group by 1,2) m using(product_id,warehouse_id) left join (select product_id,warehouse_id,sum(qty) v from reservations group by 1,2) r using(product_id,warehouse_id) where t.on_hand<>coalesce(x.v,0) or t.quarantine<>coalesce(x.k,0) or t.on_hand<>coalesce(m.v,0) or t.reserved<>coalesce(r.v,0)`); assert.deepEqual(bad, []); };
/** Bir nechta sotuv, sayt buyurtmasi, qarz va to'lov: hisobot va Excel bo'sh ma'lumotda tekshirilmasin. */
export const demo = async () => { await stockIn('kartoshka-kraxmali', 1000, '0.80', far, [['freight', '100']]); ok(await sale('kartoshka-kraxmali', 'bag', 2)); ok(await site('+998907770001', 'kartoshka-kraxmali', 2)); const co = await company('Namuna mijoz', 5000000, '+998907770002'); ok(await call('POST', '/pos/sales', { key: randomUUID(), companyId: co, due: '2027-12-01', lines: [{ productId: P['kartoshka-kraxmali'], unit: 'bag', qty: 4 }], payments: [{ method: 'credit', amount: 1500000 }] }, kas)); ok(await call('POST', '/payments', { companyId: co, method: 'transfer', amount: 500000 }, acc)); };
