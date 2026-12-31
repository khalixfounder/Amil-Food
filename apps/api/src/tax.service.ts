import { D, sumBy, m2, bad, conflict, one, nextNo, audit, emit, setting, type Db, type Q, type Row } from './core.ts';
import { unseal } from './crypt.ts';
import * as didox from './didox.ts';
import { http, Remote } from './didox.ts';

// ───────── Umumiy ─────────
export type Legal = { since?: string; name: string; stir: string; vatPayer: boolean; vatCode: string; account: string; mfo: string; address: string; director: string; accountant: string; delivery: { mxik: string; name: string; code: string; pack: string } };
/** Yetkazish xizmati uchun Soliq tasnifidagi kod: tasnif.soliq.uz, “Mahsulotlarni yetkazib berish xizmati”. */
export const LEGAL: Legal = { name: '', stir: '', vatPayer: true, vatCode: '', account: '', mfo: '', address: '', director: '', accountant: '', delivery: { mxik: '10112006002000000', name: 'Махсулотларни етказиб бериш хизмати', code: '1542432', pack: 'хизмат (сўм)' } };
export const legal = async (q: Q): Promise<Legal> => ({ ...LEGAL, ...(await setting<Partial<Legal>>(q, 'legal', {})) });
export const link = async (q: Q, key: 'fiscal' | 'didox' | 'onec'): Promise<Row> => (await q('select config,secret from connections where key=$1', [key]))[0] ?? { config: {}, secret: null };
const vatIn = (total: string | number, rate: string | number) => m2(D(total).mul(rate).div(D(rate).plus(100)));

/** Hujjat qatori. Narxlar QQS bilan, `qty` — kg (yetkazishda 1 xizmat). */
export type Ln = { id: string | null; pid: string | null; name: string; sku: string; mxik: string; mxikName: string; pack: string; packName: string; packKg: string; origin: number; qty: string; price: string; total: string; rate: string; vat: string };
const toLine = (i: Row, qty: string, total: string, l: Legal): Ln => { const rate = l.vatPayer ? D(i.vat_rate).toString() : '0'; return { id: i.id, pid: i.product_id, name: i.name.uz || i.name.ru, sku: i.sku, mxik: i.mxik ?? '', mxikName: i.mxik_name ?? '', pack: i.package_code ?? '', packName: i.package_name ?? '', packKg: D(i.package_kg).toString(), origin: i.origin, qty: D(qty).toString(), price: i.price, total: m2(total), rate, vat: vatIn(total, rate) }; };
const ITEMS = 'select i.*,p.name,p.sku,p.mxik,p.mxik_name,p.package_code,p.package_name,p.package_kg,p.origin,p.vat_rate from order_items i join products p on p.id=i.product_id where i.order_id=$1 order by p.sort,i.id';
const ship = (o: Row, l: Legal): Ln => { const rate = l.vatPayer ? '12' : '0'; return { id: null, pid: null, name: 'Yetkazib berish xizmati', sku: '', mxik: l.delivery.mxik, mxikName: l.delivery.name, pack: l.delivery.code, packName: l.delivery.pack, packKg: '1', origin: 3, qty: '1', price: m2(o.delivery_fee), total: m2(o.delivery_fee), rate, vat: vatIn(o.delivery_fee, rate) }; };
/** Buyurtmaning hozirgi holati: jo'natilgan minus qaytgan. Tiyinlar qaytarish hujjati bilan bir xil yaxlitlanadi. */
export async function netLines(q: Q, o: Row, l: Legal): Promise<Ln[]> {
  const out: Ln[] = []; for (const i of await q(ITEMS, [o.id])) { const n = D(i.shipped_qty).minus(i.returned_qty); if (n.gt(0)) out.push(toLine(i, n.toString(), m2(D(m2(D(i.shipped_qty).mul(i.price))).minus(m2(D(i.returned_qty).mul(i.price)))), l)); }
  if (out.length && D(o.delivery_fee).gt(0)) out.push(ship(o, l)); return out;
}
const sums = (ls: Ln[]) => ({ total: m2(sumBy(ls, (x) => x.total)), vat: m2(sumBy(ls, (x) => x.vat)) });
const modOn = async (q: Q) => (await q("select enabled from modules where key='tax'"))[0]?.enabled === true;

// ───────── Fiskal chek ─────────
export type Mode = 'off' | 'manual' | 'api';
const orderOf = (q: Q, id: string, lock = '') => one(q, `select o.*,c.name company,c.inn from orders o left join companies c on c.id=o.company_id where o.id=$1${lock}`, [id], 'Buyurtma topilmadi');
/** Savdo yakunlanganda chaqiriladi. STIRli mijoz to'liq naqd/karta to'lamagan bo'lsa, chek emas, hisob-faktura kerak. */
export async function fiscalSale(q: Q, id: string, user: string | null) {
  const mode = (await link(q, 'fiscal')).config.mode as Mode | undefined; if (!mode || mode === 'off' || !(await modOn(q))) return; const o = await orderOf(q, id);
  if ((await q("select 1 from fiscal_receipts where order_id=$1 and kind='sale' and status<>'cancelled'", [id]))[0]) return; const ls = await netLines(q, o, await legal(q)); if (!ls.length) return; const s = sums(ls);
  const [p] = await q(`select coalesce(sum(v) filter (where method in ('cash','driver')),0) cash,coalesce(sum(v) filter (where method in ('card','online')),0) card,coalesce(sum(v) filter (where method='transfer'),0) bank from (select method,case when direction='in' then amount_uzs else -amount_uzs end v from payments where order_id=$1 and kind not in ('return','refund')) x`, [id]);
  let cash = D(p!.cash), card = D(p!.card); if (cash.plus(card).plus(p!.bank).isZero() && ['cash', 'card', 'online'].includes(o.payment_method)) { if (o.payment_method === 'cash') cash = D(s.total); else card = D(s.total); } // yetkazilganda to'lanadi
  if (o.inn) { if (cash.plus(card).lt(s.total)) return; } else { card = card.plus(p!.bank); if (cash.plus(card).isZero() && o.payment_method === 'transfer') card = D(s.total); }
  if (cash.gt(s.total)) cash = D(s.total); if (card.gt(D(s.total).minus(cash))) card = D(s.total).minus(cash);
  await q("insert into fiscal_receipts(no,order_id,kind,lines,total,vat,cash,card,by_user) values ($1,$2,'sale',$3,$4,$5,$6,$7,$8)", [await nextNo(q, 'FCH'), id, JSON.stringify(ls), s.total, s.vat, m2(cash), m2(card), user]); await emit(q, 'tax', { order: id });
}
/** Tovar qaytdi: chek hali urilmagan bo'lsa, summasi kamayadi; urilgan bo'lsa, qaytarish cheki kerak bo'ladi. */
export async function fiscalReturn(q: Q, id: string, back: { item: string; qty: string; amount: string }[], refund: 'cash' | 'advance', user: string | null) {
  const [r] = await q("select * from fiscal_receipts where order_id=$1 and kind='sale' and status<>'cancelled' for update", [id]); if (!r) return; const o = await orderOf(q, id); const l = await legal(q);
  if ((r.status === 'wait' || r.status === 'error') && !r.unsure) {
    const ls = await netLines(q, o, l); if (!ls.length) await q("update fiscal_receipts set status='cancelled',error='Savdo bekor qilindi' where id=$1", [r.id]);
    else { const s = sums(ls); const cash = D(r.cash).gt(s.total) ? D(s.total) : D(r.cash); const rest = D(s.total).minus(cash); await q('update fiscal_receipts set lines=$2,total=$3,vat=$4,cash=$5,card=$6 where id=$1', [r.id, JSON.stringify(ls), s.total, s.vat, m2(cash), m2(D(r.card).gt(rest) ? rest : r.card)]); }
  } else {
    const its = await q(ITEMS, [id]); const ls = back.map((b) => toLine(its.find((i) => i.id === b.item)!, b.qty, b.amount, l)); const s = sums(ls); if (D(s.total).lte(0)) return;
    await q("insert into fiscal_receipts(no,order_id,kind,refund_of,lines,total,vat,cash,card,by_user) values ($1,$2,'refund',$3,$4,$5,$6,$7,$8,$9)", [await nextNo(q, 'FCH'), id, r.id, JSON.stringify(ls), s.total, s.vat, refund === 'cash' ? s.total : 0, refund === 'cash' ? 0 : s.total, user]);
  } await emit(q, 'tax', { order: id });
}
/** Chekdagi QR havola: https://ofd.soliq.uz/check?t=terminal&r=raqam&c=yyyymmddhhmmss&s=belgi */
export function parseQr(raw: string): { terminal: string; number: string; sign: string; at: string; url: string } {
  let u: URL; try { u = new URL(raw.trim()); } catch { throw bad('Bu chekdagi QR havolaga o‘xshamaydi. QR kodni qayta skanerlang', 'QR'); }
  if (u.protocol !== 'https:' || !/(^|\.)(soliq\.uz|ofd\.uz)$/.test(u.hostname)) throw bad('Bu soliq cheki emas: QR havolasi ofd.soliq.uz bilan boshlanadi', 'QR'); const g = (k: string) => u.searchParams.get(k)?.trim() ?? ''; const t = g('t').toUpperCase(), r = g('r'), c = g('c'), s = g('s');
  if (!/^[A-Z0-9]{4,30}$/.test(t) || !/^\d{1,20}$/.test(r) || !/^\d{14}$/.test(c) || !/^\d{4,30}$/.test(s)) throw bad('QR havola to‘liq emas. Chekni qayta skanerlang', 'QR'); const at = `${c.slice(0, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}T${c.slice(8, 10)}:${c.slice(10, 12)}:${c.slice(12, 14)}+05:00`;
  if (Number.isNaN(Date.parse(at))) throw bad('Chekdagi sana noto‘g‘ri', 'QR'); return { terminal: t, number: r, sign: s, at, url: u.toString() };
}
export type Mark = { terminal: string; number: string; sign?: string | null; at?: string | null; url?: string | null };
async function markDone(q: Q, id: string, m: Mark) {
  const [x] = await q("select o.no from fiscal_receipts f join orders o on o.id=f.order_id where f.terminal=$1 and f.number=$2 and f.status='done' and f.id<>$3", [m.terminal, m.number, id]); if (x) throw conflict(`Bu chek ${x.no} savdosiga ulangan`, 'USED');
  const [r] = await q("update fiscal_receipts set status='done',terminal=$2,number=$3,sign=$4,fiscal_at=coalesce($5::timestamptz,now()),url=$6,error=null,unsure=false,done_at=now() where id=$1 returning order_id", [id, m.terminal, m.number, m.sign || null, m.at || null, m.url || null]); await emit(q, 'tax', { order: r!.order_id });
}
export async function attach(q: Q, id: string, m: Mark, user: string) { const r = await one(q, 'select * from fiscal_receipts where id=$1 for update', [id], 'Chek topilmadi'); if (r.status === 'done') throw conflict('Bu savdoga fiskal chek ulangan'); if (r.status === 'cancelled') throw conflict('Bu chek bekor qilingan'); if (r.status === 'sending') throw conflict('Chek hozir yuborilmoqda, biroz kuting'); await markDone(q, id, m); await audit(q, user, 'fiscal.attach', 'fiscal', id, null, { no: r.no, terminal: m.terminal, number: m.number }); }
export async function dropReceipt(q: Q, id: string, reason: string, user: string) { const r = await one(q, 'select * from fiscal_receipts where id=$1 for update', [id], 'Chek topilmadi'); if (r.status === 'done') throw conflict('Urilgan chek bekor qilinmaydi, tovarni qaytaring'); if (r.status === 'sending') throw conflict('Chek hozir yuborilmoqda, biroz kuting'); await q("update fiscal_receipts set status='cancelled',error=$2 where id=$1 or (refund_of=$1 and status in ('wait','error'))", [id, reason]); await audit(q, user, 'fiscal.drop', 'fiscal', id, { status: r.status }, { no: r.no, reason }); await emit(q, 'tax', { order: r.order_id }); }
export async function retry(q: Q, id: string, user: string) { const [r] = await q("update fiscal_receipts set status='wait',error=null,unsure=false,next_try=null where id=$1 and status='error' returning no,order_id", [id]); if (!r) throw conflict('Bu chekni qayta yuborib bo‘lmaydi'); await audit(q, user, 'fiscal.retry', 'fiscal', id, null, { no: r.no }); await emit(q, 'tax', { order: r.order_id }); }

const tiyin = (v: string | number) => Number(D(v).mul(100).toFixed(0)); const local = (d: Date) => new Date(d.getTime() + 5 * 36e5).toISOString().slice(0, 19).replace('T', ' ');
/** OFD chek maydonlari: pul tiyinda, miqdor mingdan birda. Shu tuzilmani ro'yxatdan o'tgan kassa dasturlari ishlatadi. */
export const ofdReceipt = (r: Row, sale: Row | null) => ({
  ExternalId: r.id, Number: r.no, IsRefund: r.kind === 'refund' ? 1 : 0, ReceiptType: D(r.cash).plus(r.card).lt(r.total) ? 2 : 0, Time: local(new Date()), ReceivedCash: tiyin(r.cash), ReceivedCard: tiyin(r.card), TotalVAT: tiyin(r.vat), Total: tiyin(r.total),
  Items: (r.lines as Ln[]).map((l) => { const n = D(l.qty).div(l.packKg); return { Name: l.name.slice(0, 63), Barcode: '', SPIC: l.mxik, PackageCode: l.pack, GoodPrice: tiyin(D(l.total).div(n).toString()), Price: tiyin(l.total), VAT: tiyin(l.vat), VATPercent: Number(l.rate), Amount: Number(n.mul(1000).toFixed(0)), Discount: 0, Other: 0 }; }),
  ...(sale ? { RefundInfo: { TerminalID: sale.terminal, ReceiptSeq: sale.number, DateTime: sale.fiscal_at ? local(new Date(sale.fiscal_at)).replace(/\D/g, '') : '', FiscalSign: sale.sign } } : {}),
});
/** Javobdagi maydonlar har xil ichma-ichlikda va harflarda kelishi mumkin. */
export function readFiscal(b: any): Mark | null {
  const m = new Map<string, unknown>(); const walk = (o: any, n = 0) => { if (!o || typeof o !== 'object' || n > 4) return; for (const [k, v] of Object.entries(o)) { const x = k.toLowerCase().replace(/[_-]/g, ''); if (v !== null && typeof v !== 'object' && !m.has(x)) m.set(x, v); walk(v, n + 1); } }; walk(b); const g = (...k: string[]) => { for (const x of k) { const v = m.get(x); if (v !== undefined && v !== '') return String(v).trim(); } return ''; };
  const url = g('qrcodeurl', 'qrurl', 'qrcode', 'receipturl', 'ofdurl'); let q: ReturnType<typeof parseQr> | null = null; try { if (url) q = parseQr(url); } catch {} const terminal = q?.terminal ?? g('terminalid', 'terminal'), number = q?.number ?? g('receiptseq', 'receiptid', 'receiptnumber'); if (!terminal || !number) return null; const c = g('datetime').replace(/\D/g, '');
  return { terminal, number, sign: q?.sign ?? g('fiscalsign', 'sign'), url: q?.url ?? null, at: q?.at ?? (/^20\d{12}$/.test(c) ? `${c.slice(0, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}T${c.slice(8, 10)}:${c.slice(10, 12)}:${c.slice(12, 14)}+05:00` : null) };
}
const blank = (ls: Ln[]) => ls.filter((l) => !/^\d{17}$/.test(l.mxik) || !l.pack);
let pumping: Promise<void> | null = null; let more = false;
/** Bir vaqtda bitta yuborish yuradi. Shu payt chaqirilsa, u tugagach navbat yana bir marta ko'riladi. */
export function pumpFiscal(db: Db): Promise<void> { more = true; return (pumping ??= (async () => { try { while (more) { more = false; await pump(db); } } finally { pumping = null; } })()); }
/** Kassa dasturiga navbatdagi cheklarni yuboradi. Natija noma'lum bo'lsa, ikkinchi chek chiqmasligi uchun o'zi takrorlamaydi. */
async function pump(db: Db) {
  const c = await link(db.q, 'fiscal'); if (c.config.mode !== 'api' || !c.config.url) return; await db.q("update fiscal_receipts set status='error',unsure=true,error='Kassa javob bermadi. Chek chiqqan bo‘lishi mumkin, avval tekshiring' where status='sending' and next_try<now()-interval '3 minutes'"); const tokenOf = c.secret ? unseal<{ token: string }>(c.secret).token : '';
  for (let n = 0; n < 20; n++) {
    const [r] = await db.q("update fiscal_receipts set status='sending',attempts=attempts+1,next_try=now() where id=(select f.id from fiscal_receipts f left join fiscal_receipts s on s.id=f.refund_of where f.status='wait' and (f.next_try is null or f.next_try<=now()) and (f.kind='sale' or s.status='done') order by f.created_at limit 1 for update of f skip locked) returning *"); if (!r) return;
    const fail = (status: 'wait' | 'error', error: string, unsure = false) => db.q("update fiscal_receipts set status=$2,error=$3,unsure=$4,next_try=now()+make_interval(mins=>least(attempts*2,30)) where id=$1", [r.id, status, error.slice(0, 300), unsure]);
    const no = blank(r.lines); if (no.length) { await fail('error', `MXIK yoki o‘lchov kodi yo‘q: ${no.map((l) => l.name).join(', ')}`); await emit(db.q, 'tax', { order: r.order_id }); continue; }
    try {
      const [sale] = r.refund_of ? await db.q('select terminal,number,sign,fiscal_at from fiscal_receipts where id=$1', [r.refund_of]) : []; const res = await http(c.config.url, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': r.id, ...(tokenOf ? { authorization: `Bearer ${tokenOf}` } : {}) }, body: JSON.stringify(ofdReceipt(r, sale ?? null)) }, 'Kassa dasturi', 25000); const raw = await res.text(); let b: any = null; try { b = JSON.parse(raw); } catch {}
      const m = res.ok ? readFiscal(b) : null; if (m) { await db.tx((q) => markDone(q, r.id, m)); continue; } const msg = String(b?.message ?? b?.error?.message ?? b?.error ?? '').slice(0, 200);
      if (res.ok || res.status >= 500) await fail('error', `Kassa dasturi tushunarsiz javob berdi (${res.status}). Chek chiqqan-chiqmaganini tekshiring${msg ? `: ${msg}` : ''}`, true); else await fail('error', `Kassa dasturi rad etdi: ${msg || res.status}`);
    } catch (e: any) { const u = !(e instanceof Remote) || e.unsure; await fail(u ? 'error' : 'wait', u ? `${e.message}. Chek chiqqan bo‘lishi mumkin, avval tekshiring` : `${e.message}. O‘zi qayta uriniladi`, u); if (!u) { await emit(db.q, 'tax', { order: r.order_id }); return; } }
    await emit(db.q, 'tax', { order: r.order_id });
  }
}

// ───────── Elektron hisob-faktura ─────────
/** Shu shartga tushgan buyurtma hisob-faktura kutadi: STIRli mijoz, tovar ketgan, pul naqd yoki karta bilan olinmagan. Hisob `since` kunidan yuritiladi. */
export const NEED = `c.inn is not null and o.status in ('shipped','delivered','closed') and (o.payment_method not in ('cash','card','online') or exists(select 1 from payments y where y.order_id=o.id and y.direction='in' and y.method='transfer')) and o.created_at>=coalesce((select (value->>'since')::date::timestamp at time zone 'Asia/Tashkent' from settings where key='legal'),now()-interval '60 days') and exists(select 1 from order_items i where i.order_id=o.id and i.shipped_qty>i.returned_qty) and not exists(select 1 from einvoices e where e.order_id=o.id and e.status not in ('cancelled','refused')) and not exists(select 1 from fiscal_receipts f where f.order_id=o.id and f.kind='sale' and f.status<>'cancelled')`;
/** Buyurtmaning qaytarishlardan keyingi summasi: hujjatdagi summa bilan solishtiriladi. */
export const NOW = `(select case when count(*) filter (where i.shipped_qty>i.returned_qty)=0 then 0 else sum(round(i.shipped_qty*i.price,2)-round(i.returned_qty*i.price,2))+o.delivery_fee end from order_items i where i.order_id=o.id)::numeric(18,2)`;
export type Buyer = { name: string; stir: string; vatCode: string; vatStatus: number | null; account: string; mfo: string; address: string; director: string };
const buyerOf = (c: Row): Buyer => ({ name: c.legal_name || c.name, stir: c.inn ?? '', vatCode: c.vat_code ?? '', vatStatus: c.vat_status ?? null, account: c.bank_account ?? '', mfo: c.mfo ?? '', address: c.address ?? '', director: c.director ?? '' });
export type Gap = { k: 'legal' | 'buyer' | 'product' | 'delivery'; id?: string; name?: string; f: string[] };
/** Didox va Soliq majburiy deb belgilagan maydonlardan nimalar yetishmayapti. */
export function gaps(l: Legal, b: Buyer, ls: Ln[]): Gap[] {
  const miss = (o: Row, k: string[]) => k.filter((x) => !String(o[x] ?? '').trim()); const out: Gap[] = []; const a = miss(l, ['name', 'stir', 'account', 'mfo', 'address', 'director', ...(l.vatPayer ? ['vatCode'] : [])]); if (a.length) out.push({ k: 'legal', f: a }); const c = miss(b, ['name', 'stir', 'account', 'mfo', 'address', 'director']); if (c.length) out.push({ k: 'buyer', f: c });
  for (const x of blank(ls)) if (x.pid && !out.some((g) => g.id === x.pid)) out.push({ k: 'product', id: x.pid, name: x.name, f: ['mxik'] }); else if (!x.pid) out.push({ k: 'delivery', f: ['mxik'] }); return out;
}
const side = (o: { name: string; vatCode: string; vatStatus?: number | null; account: string; mfo: string; address: string; director: string; accountant?: string }) => ({ Name: o.name, BranchCode: '', BranchName: '', VatRegCode: o.vatCode, Account: o.account, BankId: o.mfo, Address: o.address, Director: o.director, Accountant: o.accountant || o.director, VatRegStatus: o.vatCode ? o.vatStatus ?? 20 : null });
/** Didox qo'llanmasidagi 002-turdagi hujjat. Ortiqcha maydon taqiqlangan, ishlatilmagan obyekt null bo'ladi. */
export function facturaJson(v: Row, l: Legal, old: Row | null) {
  const ls = v.lines as Ln[]; const b = v.buyer as Buyer; const vat = l.vatPayer;
  return {
    Version: 1, WaybillLocalIds: [], HasMarking: false, HasRent: false, FacturaRentDoc: null, FacturaType: old ? 4 : 0,
    ProductList: { HasCommittent: false, HasLgota: false, Tin: l.stir, HideReportCommittent: false, HasExcise: false, HasVat: vat, Products: ls.map((x, n) => { const cnt = D(x.qty).div(x.packKg).toDecimalPlaces(6); const net = m2(D(x.total).minus(x.vat)); return { OrdNo: n + 1, LgotaId: null, CommittentName: '', CommittentTin: '', CommittentVatRegCode: '', CommittentVatRegStatus: null, Name: x.name, CatalogCode: x.mxik, CatalogName: x.mxikName || x.name, Marks: null, Barcode: '', PackageCode: x.pack, PackageName: x.packName, Count: cnt.toNumber(), Summa: m2(D(net).div(cnt)), DeliverySum: net, VatRate: x.rate, VatSum: x.vat, ExciseRate: 0, ExciseSum: 0, DeliverySumWithVat: x.total, ...(vat ? { WithoutVat: false } : {}), LgotaType: null, LgotaName: null, LgotaVatSum: null, WarehouseId: null, Origin: x.origin }; }) },
    FacturaDoc: { FacturaNo: v.no, FacturaDate: v.doc_date }, ContractDoc: { ContractNo: v.contract_no, ContractDate: v.contract_date }, ContractId: null, LotId: '', OldFacturaDoc: old ? { OldFacturaId: old.factura_id, OldFacturaNo: old.no, OldFacturaDate: old.doc_date } : null,
    SellerTin: l.stir, Seller: side({ ...l, vatCode: vat ? l.vatCode : '', vatStatus: 20 }), ItemReleasedDoc: null, BuyerTin: b.stir, Buyer: side(b), FacturaInvestmentObjectDoc: null, FacturaEmpowermentDoc: null, ForeignCompany: null,
  };
}
export async function preview(q: Q, orderId: string) {
  const o = await one(q, 'select o.*,c.name company,c.inn,c.contract_no,c.contract_date from orders o join companies c on c.id=o.company_id where o.id=$1', [orderId], 'Buyurtma topilmadi'); const [c] = await q('select * from companies where id=$1', [o.company_id]); const l = await legal(q); const ls = await netLines(q, o, l); const b = buyerOf(c!); const day = (await q("select (created_at at time zone 'Asia/Tashkent')::date d,(now() at time zone 'Asia/Tashkent')::date today from orders where id=$1", [orderId]))[0]!;
  return { order: { id: o.id, no: o.no, status: o.status, created_at: o.created_at, payment_method: o.payment_method, company_id: o.company_id }, buyer: b, lines: ls, ...sums(ls), gaps: gaps(l, b, ls), contract: { no: o.contract_no ?? o.no, date: o.contract_date ?? day.d, own: !!o.contract_no }, date: day.today, didox: await didox.didoxOn(q), vatPayer: l.vatPayer };
}
export type InvIn = { orderId: string; date: string; contractNo: string; contractDate: string; outerNo?: string | null; keep?: boolean };
/** Hisob-faktura yoziladi. `outerNo` — hujjat boshqa dasturda qilingan, bu yerda faqat hisobi yuradi. */
export async function makeInvoice(q: Q, i: InvIn, user: string, fix: Row | null = null): Promise<Row> {
  if (fix && fix.status !== 'signed') throw conflict('Tuzatish faqat imzolangan hujjatga yoziladi'); if (fix?.manual && !i.outerNo) throw bad('Avvalgi hujjat boshqa dasturda qilingan. Tuzatishni ham o‘sha yerda qilib, raqamini yozing', 'OUTER');
  const o = await one(q, 'select * from orders where id=$1 for update', [i.orderId], 'Buyurtma topilmadi'); if (!['shipped', 'delivered', 'closed'].includes(o.status)) throw conflict('Hisob-faktura tovar jo‘natilgandan keyin yoziladi'); if (!o.company_id) throw bad('Buyurtmada mijoz yo‘q');
  const p = await preview(q, o.id); if (!p.buyer.stir) throw bad('Mijozning STIRi kiritilmagan', 'GAPS', { gaps: p.gaps }); if (!p.lines.length) throw conflict('Tovar to‘liq qaytgan, hisob-faktura kerak emas'); if (i.date > p.date) throw bad('Hujjat sanasi bugundan keyin bo‘lmasin'); if (i.contractDate > i.date) throw bad('Shartnoma sanasi hujjat sanasidan keyin bo‘lmasin');
  const [has] = await q(`select no from einvoices where ${fix ? 'corrects=$1' : 'order_id=$1 and corrects is null'} and status not in ('cancelled','refused')`, [fix ? fix.id : o.id]); if (has) throw conflict(`Bu ${fix ? 'hujjatga tuzatish' : 'buyurtmaga hisob-faktura'} yozilgan: ${has.no}`); if (!i.outerNo && p.gaps.length) throw bad('Hujjat uchun ma’lumot yetishmayapti', 'GAPS', { gaps: p.gaps });
  const [v] = await q("insert into einvoices(no,order_id,company_id,corrects,status,doc_date,contract_no,contract_date,buyer,lines,total,vat,manual,outer_no,by_user,sent_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,case when $13 then now() end) returning *", [await nextNo(q, 'EHF'), o.id, o.company_id, fix?.id ?? null, i.outerNo ? 'signed' : 'draft', i.date, i.contractNo, i.contractDate, JSON.stringify(p.buyer), JSON.stringify(p.lines), p.total, p.vat, !!i.outerNo, i.outerNo ?? null, user]);
  if (i.keep) await q('update companies set contract_no=$2,contract_date=$3 where id=$1', [o.company_id, i.contractNo, i.contractDate]); await audit(q, user, fix ? 'invoice.fix' : 'invoice.create', 'einvoice', v!.id, null, { no: v!.no, total: v!.total, outer: i.outerNo ?? undefined }); await emit(q, 'tax', { order: o.id }); return v!;
}
const DOC: Record<number, string> = { 0: 'ready', 1: 'sent', 2: 'ready', 3: 'signed', 4: 'refused', 5: 'cancelled', 6: 'sent', 8: 'signed', 40: 'cancelled', 50: 'cancelled', 55: 'cancelled', 60: 'sent' };
/** Didoxga qoralama qilib qo'yadi. Imzo (E-IMZO) kompaniya kaliti bilan Didoxning o'zida qo'yiladi. */
export async function sendInvoice(db: Db, id: string) {
  const v = await db.tx(async (q) => { const x = await one(q, 'select * from einvoices where id=$1 for update', [id], 'Hujjat topilmadi'); if (x.manual) throw conflict('Bu hujjat boshqa dasturda qilingan'); if (x.status === 'sending' && Date.now() - Date.parse(x.synced_at) < 9e4) throw conflict('Hujjat hozir yuborilmoqda'); if (!['draft', 'ready', 'sending'].includes(x.status)) throw conflict('Bu hujjat Didoxga yuborilgan'); await q("update einvoices set status='sending',synced_at=now() where id=$1", [id]); return x; });
  const back = v.remote_id ? 'ready' : 'draft';
  try {
    const l = await legal(db.q); const g = gaps(l, v.buyer, v.lines); if (g.length) throw bad('Hujjat uchun ma’lumot yetishmayapti', 'GAPS', { gaps: g }); const [old] = v.corrects ? await db.q('select no,outer_no,factura_id,doc_date from einvoices where id=$1', [v.corrects]) : []; if (v.corrects && !old?.factura_id) throw bad('Avvalgi hujjatning Soliqdagi raqami yo‘q, tuzatishni Didoxda qiling'); const doc = facturaJson(v, l, old ?? null);
    const r = v.remote_id ? (await didox.updateDraft(db, v.remote_id, doc), { id: v.remote_id, factura: v.factura_id }) : await didox.createDraft(db, doc);
    await db.q("update einvoices set status='ready',remote_id=$2,factura_id=coalesce($3,factura_id),remote_status=0,error=null,unsure=false,sent_at=now(),synced_at=now() where id=$1", [id, r.id, r.factura]);
  } catch (e: any) { const unsure = e instanceof Remote && e.unsure && !v.remote_id; const m = unsure ? `${e.message}. Qoralama yaratilgan bo‘lishi mumkin: Didoxda ${v.no} raqamini tekshiring` : String(e.message); await db.q('update einvoices set status=$2,error=$3,unsure=$4 where id=$1', [id, back, m.slice(0, 400), unsure]); throw e instanceof Remote ? bad(m, 'DIDOX') : e; } finally { await emit(db.q, 'tax', { order: v.order_id }); }
}
/** Buyurtma o'zgargan bo'lsa, hali imzolanmagan hujjat qayta hisoblanadi. */
export async function rebuild(q: Q, id: string, user: string) { const v = await one(q, 'select * from einvoices where id=$1 for update', [id], 'Hujjat topilmadi'); if (v.manual || !['draft', 'ready'].includes(v.status)) throw conflict('Imzolangan hujjat o‘zgarmaydi, tuzatuvchi hujjat yozing'); const p = await preview(q, v.order_id); if (!p.lines.length) throw conflict('Tovar to‘liq qaytgan, hujjatni bekor qiling'); await q('update einvoices set buyer=$2,lines=$3,total=$4,vat=$5 where id=$1', [id, JSON.stringify(p.buyer), JSON.stringify(p.lines), p.total, p.vat]); await audit(q, user, 'invoice.update', 'einvoice', id, { total: v.total }, { no: v.no, total: p.total }); }
export async function cancelInvoice(db: Db, id: string, user: string) {
  const v = await one(db.q, 'select * from einvoices where id=$1', [id], 'Hujjat topilmadi'); if (['cancelled', 'refused'].includes(v.status)) throw conflict('Hujjat bekor qilingan'); if (!v.manual && ['sent', 'signed'].includes(v.status)) throw conflict('Yuborilgan hujjat Didoxning o‘zida bekor qilinadi, holati bu yerga o‘zi keladi'); if (v.status === 'sending') throw conflict('Hujjat hozir yuborilmoqda, biroz kuting');
  if (v.remote_id) await didox.deleteDraft(db, v.remote_id).catch((e) => { if (!(e instanceof Remote && e.status === 404)) throw didox.friendly(e); }); await db.tx(async (q) => { await q("update einvoices set status='cancelled',error=null where id=$1", [id]); await audit(q, user, 'invoice.cancel', 'einvoice', id, { status: v.status }, { no: v.no }); await emit(q, 'tax', { order: v.order_id }); });
}
export async function syncOne(db: Db, id: string) {
  const v = await one(db.q, 'select * from einvoices where id=$1', [id], 'Hujjat topilmadi'); if (!v.remote_id) throw conflict('Hujjat Didoxga yuborilmagan'); const s = await didox.docStatus(db, v.remote_id); const st = s ? DOC[s.status] ?? v.status : 'cancelled'; await db.q('update einvoices set status=$2,remote_status=$3,synced_at=now(),error=$4 where id=$1', [id, st, s?.status ?? 5, st === 'refused' || st === 'cancelled' ? s?.note ?? null : null]);
  if (st !== v.status) { await audit(db.q, null, 'invoice.status', 'einvoice', id, { status: v.status }, { no: v.no, status: st }); await emit(db.q, 'tax', { order: v.order_id }); } return st;
}
/** Imzo kutayotgan hujjatlar holati har 5 daqiqada Didoxdan olinadi. */
export async function syncInvoices(db: Db) { if (!(await didox.didoxOn(db.q)) || (await link(db.q, 'didox')).config.blocked) return; for (const v of await db.q("select id from einvoices where remote_id is not null and status in ('ready','sent') and (synced_at is null or synced_at<now()-interval '5 minutes') order by synced_at nulls first limit 15")) await syncOne(db, v.id); }
