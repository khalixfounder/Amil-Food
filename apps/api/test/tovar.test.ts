// Mahsulot sotib olish puli: hisobdan chiqadi yoki qarzga yoziladi, foydadan ikki marta ayrilmaydi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { acc, balanced, call, dir, kas, ok, open, P, q, sale, staff, store } from './setup.ts';

const KR = 'kartoshka-kraxmali'; const bal = async (id = 1) => Number(ok(await call('GET', '/cash', undefined, acc)).accounts.find((a: any) => a.id === id).balance); const day = new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 10);
const pnl = async () => Object.fromEntries(ok(await call('GET', `/reports/pnl?from=${day}&to=${day}`, undefined, dir)).rows.map((r: any) => [r.what, Number(r.v)])) as Record<string, number>;
const come = (pay: object | undefined, cookie = dir, line: object = {}, key = randomUUID()) => call('POST', '/stock/intake', { key, warehouseId: 1, lines: [{ productId: P[KR], unit: 'bag', qty: 10, cost: '250000', ...line }], pay }, cookie);
ok(await call('POST', '/cash/income', { accountId: 1, amount: 5000000, kind: 'opening' }, acc));

test('Hozir to‘landi: tovar kiradi, pul tanlangan hisobdan chiqadi, qayta bosilsa ikki marta chiqmaydi', async () => {
  const b0 = await bal(), k0 = await open(KR), key = randomUUID(); const pay = { how: 'now', accountId: 1, amount: '2500000', supplier: 'Chust kraxmal' }; const d = ok(await come(pay, dir, {}, key)); ok(await come(pay, dir, {}, key)); assert.equal(await bal(), b0 - 2500000); assert.equal(await open(KR) - k0, 250);
  const c = ok(await call('GET', '/cash', undefined, acc)); const m = c.moves.find((x: any) => x.kind === 'goods'); assert.deepEqual([m.direction, Number(m.amount), m.supplier], ['out', 2500000, 'Chust kraxmal']); assert.match(m.note, new RegExp(d.no)); assert.equal(c.payables.length, 0); const i = ok(await call('GET', '/stock/pay', undefined, dir)); assert.equal(Number(i.balances[1]), b0 - 2500000); assert.ok(i.suppliers.some((s: any) => s.name === 'Chust kraxmal'));
  const [x] = await q('select d.supplier_id s,d.payment_id p,b.supplier_id b from stock_docs d join stock_doc_lines l on l.doc_id=d.id join batches b on b.id=l.batch_id where d.id=$1', [d.id]); assert.equal(x!.p, m.id); assert.ok(x!.s && x!.s === x!.b);
});
test('Foydadan ikki marta ayrilmaydi: pul chiqqani xarajat emas, tannarx faqat sotilganda ayriladi', async () => {
  const p = await pnl(); assert.deepEqual([p['Xarajatlar'], p['Tannarx'], p['Sof natija']], [0, 0, 0]); ok(await sale(KR, 'kg', 100)); const s = await pnl(); assert.deepEqual([s['Savdo tushumi'], s['Tannarx'], s['Xarajatlar'], s['Sof natija']], [1500000, -1000000, 0, 500000]);
  const f = ok(await call('GET', `/reports/cashflow?from=${day}&to=${day}`, undefined, dir)).rows.find((r: any) => r.kind === 'Mahsulot uchun'); assert.equal(Number(f.o), 2500000);
});
test('Pul yetmasa tovar ham kirmaydi: yarim yozuv qolmaydi', async () => { const b0 = await bal(), k0 = await open(KR); const r = await come({ how: 'now', accountId: 1, amount: '99000000', supplier: 'Yangi firma' }); assert.deepEqual([r.s, r.b.code], [400, 'NO_FUNDS']); assert.equal(await bal(), b0); assert.equal(await open(KR), k0); assert.equal((await q("select 1 from suppliers where name='Yangi firma'")).length, 0); const e = await come({ how: 'now', accountId: 1 }); assert.equal(e.b.code, 'GOODS_PAY'); });
test('Qarzga olindi: pul chiqmaydi, “Yetkazib beruvchiga qarz”da turadi, keyin qismlab to‘lanadi', async () => {
  const b0 = await bal(); assert.equal((await come({ how: 'debt' })).b.code, 'GOODS_SUPPLIER'); assert.equal((await come({ how: 'debt', supplier: 'X' }, dir, { cost: undefined, productId: P['modifikatsiyalangan-kraxmal'] ?? P[KR] })).s < 500, true); const d = ok(await come({ how: 'debt', supplier: ' chust KRAXMAL ', days: 10 })); assert.equal(await bal(), b0);
  const i = ok(await call('GET', '/cash', undefined, acc)).payables.find((x: any) => x.goods === d.no); assert.deepEqual([i.supplier, Number(i.amount), i.status], ['Chust kraxmal', 2500000, 'open']); const [w] = await q('select due_date-current_date d from invoices where id=$1', [i.id]); assert.equal(Number(w!.d), 10);
  ok(await call('POST', '/payments', { supplierId: i.supplier_id, invoiceId: i.id, method: 'cash', amount: 500000 }, acc)); assert.equal(await bal(), b0 - 500000); assert.equal((await call('POST', `/invoices/${i.id}/cancel`, {}, dir)).b.code, 'PAID_PART');
});
test('Xato yozuv tuzatiladi: to‘langan pul qaytadi, qarz bekor bo‘ladi, tovar joyida', async () => {
  const b0 = await bal(); ok(await come({ how: 'now', accountId: 1, amount: '300000' })); const k = await open(KR); const [p] = await q("select id from payments where kind='goods' order by created_at desc limit 1"); ok(await call('POST', `/payments/${p!.id}/void`, { reason: 'adashib yozildi' }, dir)); assert.equal(await bal(), b0); assert.equal(await open(KR), k);
  const d = ok(await come({ how: 'debt', supplier: 'Adashgan firma', amount: '100000' })); const i = ok(await call('GET', '/cash', undefined, acc)).payables.find((x: any) => x.goods === d.no); assert.equal((await call('POST', `/invoices/${i.id}/cancel`, {}, acc)).s, 403); ok(await call('POST', `/invoices/${i.id}/cancel`, {}, dir)); assert.ok(!ok(await call('GET', '/cash', undefined, acc)).payables.some((x: any) => x.id === i.id)); assert.equal((await call('POST', `/invoices/${i.id}/cancel`, {}, dir)).s, 404);
});
test('Ruxsat: omborchi pulsiz kirim qiladi, pul yoza olmaydi; sotuvchi umuman qila olmaydi', async () => {
  const b0 = await bal(); ok(await come(undefined, store)); assert.equal(await bal(), b0); for (const pay of [{ how: 'now', accountId: 1, amount: '1000' }, { how: 'debt', supplier: 'X', amount: '1000' }]) assert.equal((await come(pay, store)).s, 403); assert.equal((await call('GET', '/stock/pay', undefined, store)).s, 403); assert.equal((await come(undefined, kas)).s, 403); assert.equal((await call('POST', '/cash/goods', { accountId: 1, amount: 1000 }, kas)).s, 403);
});
test('“Tovar keldi”siz ham yoziladi; dollar hisobidan ham', async () => {
  const sup = await staff(1); const b0 = await bal(); ok(await call('POST', '/cash/goods', { accountId: 1, amount: 200000, supplier: 'Bozor', note: 'qop' }, acc)); assert.equal(await bal(), b0 - 200000); const [u] = await q("select id from cash_accounts where currency='USD' and kind='cash'"); ok(await call('POST', '/cash/income', { accountId: u!.id, amount: 300, kind: 'opening' }, acc)); ok(await come({ how: 'now', accountId: u!.id, amount: '200' }, sup)); assert.equal(await bal(u!.id), 100); assert.equal((await pnl())['Xarajatlar'], 0);
});
test('Yakuniy tekshiruv: qoldiq va jurnal teng', balanced);
