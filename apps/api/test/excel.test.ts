import test from 'node:test';
import assert from 'node:assert/strict';
import { acc, balanced, base, call, demo, dir, kas, mgr, ok, P, q, staff } from './setup.ts';

await demo();

test('Hisobotlar PDFga chiqadi, smena farqi izohsiz yopilmaydi', async () => {
  const sup = await staff(1);
  for (const k of ok(await call('GET', '/reports', undefined, dir)).map((r: any) => r.key)) { ok(await call('GET', `/reports/${k}?from=2026-01-01&to=2035-01-01`, undefined, dir)); for (const [f, sig] of [['pdf', '%P']] as const) { const u = `${base}/reports/${k}?from=2026-01-01&to=2035-01-01&format=${f}`; assert.equal((await fetch(u, { headers: { cookie: dir } })).status, 403, 'faylni faqat Super Admin oladi'); const r = await fetch(u, { headers: { cookie: sup } }); assert.equal(r.status, 200, k); assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 2).toString(), sig, `${k} ${f}`); } }
  const t = ok(await call('GET', '/pos/shift', undefined, kas)).totals; assert.equal((await call('POST', '/pos/shift/close', { uzs: Number(t.expected_uzs) - 5000, usd: t.expected_usd }, kas)).b.code, 'NOTE_REQUIRED'); const r = ok(await call('POST', '/pos/shift/close', { uzs: Number(t.expected_uzs) - 5000, usd: t.expected_usd, note: 'Qaytim xatosi' }, kas)); assert.equal(Number(r.report.diff_uzs), -5000);
});
test('Excel faqat Super Adminda: har bo‘lim, har hisobot va hammasi bitta faylda', async () => {
  const sup = await staff(1); const { EXPORT_GROUPS } = await import('../src/export.ts'); const { REPORTS } = await import('../src/reports.ts'); const get = async (k: string, qs = '', ck = sup) => { const r = await fetch(`${base}/export/${k}${qs}`, { headers: { cookie: ck } }); return { s: r.status, b: Buffer.from(await r.arrayBuffer()), n: r.headers.get('content-disposition') ?? '' }; };
  for (const ck of [dir, mgr, acc]) assert.equal((await get('buyurtmalar', '', ck)).s, 403); assert.equal((await get('buyurtmalar', '', '')).s, 401); assert.equal((await get('yoq')).s, 404);
  for (const k of [...EXPORT_GROUPS, ...Object.keys(REPORTS).map((x) => `r_${x}`), 'hammasi']) for (const s of ['', '?from=2026-01-01&to=2035-01-01&lang=ru']) { const r = await get(k, s); assert.equal(r.s, 200, `${k}${s} ${r.b.subarray(0, 200)}`); assert.equal(r.b.subarray(0, 2).toString(), 'PK'); assert.match(r.n, /Amil-Food-.*\.xlsx/); }
  assert.ok((await q("select count(*)::int n from audit_log where action='export.excel'"))[0]!.n > 10);
});
test('Yakuniy tekshiruv: yig‘ma qoldiq, partiyalar va jurnal bir-biriga teng', balanced);
