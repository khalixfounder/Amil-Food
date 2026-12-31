import { bad, type Db, type Q, type Row } from './core.ts';
import { unseal } from './crypt.ts';

/** `unsure` — so'rov ketdi, lekin javobi kelmadi: narigi tomonda bajarilgan bo'lishi mumkin, o'zi qayta yuborilmaydi. */
export class Remote extends Error { constructor(message: string, public status = 0, public unsure = false) { super(message); } }
const NOT_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'EHOSTDOWN', 'ENETDOWN', 'EADDRNOTAVAIL', 'UND_ERR_CONNECT_TIMEOUT', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID', 'ERR_INVALID_URL', 'bad port']);
export async function http(url: string, init: RequestInit, who: string, ms = 20000): Promise<Response> {
  try { return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(ms) }); }
  catch (e: any) { const sent = !NOT_SENT.has(e?.cause?.code ?? e?.code ?? e?.cause?.message); throw new Remote(sent ? `${who} javob bermadi` : `${who} bilan aloqa yo‘q`, 0, sent); }
}
const PROD = 'https://api-partners.didox.uz', TEST = 'https://testapi3.didox.uz';
type Conn = { base: string; tin: string; partner: string; password: string };
export async function didoxOn(q: Q): Promise<boolean> { const [c] = await q("select config,secret from connections where key='didox'"); return !!(c?.config.on && c.secret); }
async function conn(q: Q): Promise<Conn> {
  const [c] = await q("select config,secret from connections where key='didox'"); if (!c?.secret || !c.config.on) throw bad('Didox ulanmagan', 'DIDOX_OFF');
  // Parol xato bo'lsa, dastur o'zi qayta urinmaydi: Didox bir necha xato urinishdan keyin hisobni bloklaydi
  if (c.config.blocked) throw bad('Didox kalit yoki parolni qabul qilmadi. “Ulanish”da qaytadan kiriting', 'DIDOX_LOGIN'); const [l] = await q("select value->>'stir' stir from settings where key='legal'"); if (!l?.stir) throw bad('Avval kompaniya STIRini kiriting', 'LEGAL');
  return { base: process.env.DIDOX_API ?? (c.config.test ? TEST : PROD), tin: l.stir, ...unseal<{ partner: string; password: string }>(c.secret) };
}
const text = (b: any): string => { const d = b?.data ?? b; const m = d?.message ?? d?.error ?? (Array.isArray(d) ? d[0]?.message : d && typeof d === 'object' ? Object.values(d).flat()[0] : d); return String(typeof m === 'object' ? JSON.stringify(m) : m ?? '').slice(0, 300); };
let tok: { k: string; v: Promise<string>; till: number } | null = null; export const forget = () => { tok = null; };
async function login(db: Db, c: Conn): Promise<string> {
  const k = `${c.base}|${c.tin}|${c.partner}|${c.password}`; if (tok?.k === k && tok.till > Date.now()) return tok.v;
  const v = (async () => {
    const r = await http(`${c.base}/v1/auth/${c.tin}/password/uz`, { method: 'POST', headers: { 'content-type': 'application/json', 'partner-authorization': c.partner }, body: JSON.stringify({ password: c.password }) }, 'Didox'); const b: any = await r.json().catch(() => ({}));
    if (r.status >= 500) throw new Remote('Didox hozir ishlamayapti', r.status); if (r.status === 429) throw new Remote('Didox vaqtincha cheklab qo‘ydi, birozdan keyin urinib ko‘ring', 429); if (!r.ok || !b.token) { await db.q("update connections set config=config||jsonb_build_object('blocked',true,'error',$1::text) where key='didox'", [text(b) || `Didox: ${r.status}`]); throw new Remote(`Didoxga kirib bo‘lmadi: ${text(b) || r.status}`, r.status || 401); } return String(b.token);
  })(); tok = { k, v, till: Date.now() + 330 * 6e4 }; v.catch(() => { if (tok?.v === v) tok = null; }); return v;
}
async function ask(db: Db, path: string, init: RequestInit = {}, again = true): Promise<Response> {
  const c = await conn(db.q); const t = await login(db, c).catch((e) => { if (e instanceof Remote) e.unsure = false; throw e; }); const r = await http(c.base + path, { ...init, headers: { 'content-type': 'application/json', 'accept-language': 'uz', 'partner-authorization': c.partner, 'user-key': t } }, 'Didox');
  if (r.status === 401 && again) { forget(); return ask(db, path, init, false); } return r;
}
async function json(db: Db, path: string, init?: RequestInit): Promise<any> {
  const r = await ask(db, path, init); const raw = await r.text(); let b: any = null; try { b = JSON.parse(raw); } catch {}
  if (r.status >= 500) throw new Remote(`Didox xatosi (${r.status})`, r.status, init?.method === 'POST'); if (!r.ok || b?.data?.status === 'error' || b?.status === 'error') throw new Remote(`Didox: ${text(b) || r.status}`, r.status); return b;
}
export const createDraft = async (db: Db, doc: Row) => { const b = await json(db, '/v1/documents/002/create/uz', { method: 'POST', body: JSON.stringify(doc) }); if (!b?._id) throw new Remote('Didox javobida hujjat raqami yo‘q', 200, true); return { id: String(b._id), factura: b.pending_document?.document_json?.facturaid ? String(b.pending_document.document_json.facturaid) : null }; };
export const updateDraft = (db: Db, id: string, doc: Row) => json(db, `/v1/documents/${encodeURIComponent(id)}/update/002/uz`, { method: 'POST', body: JSON.stringify(doc) });
export const deleteDraft = (db: Db, id: string) => json(db, `/v1/documents/${encodeURIComponent(id)}/delete/draft`, { method: 'POST', body: '{}' });
/** null — hujjat Didoxda endi yo'q (qoralama o'chirilgan). */
export async function docStatus(db: Db, id: string): Promise<{ status: number; note: string | null } | null> { try { const b = await json(db, `/v1/documents/${encodeURIComponent(id)}?owner=1`); const d = b?.data?.document ?? {}; const s = Number(d.doc_status ?? d.status); if (!Number.isInteger(s)) throw new Remote('Didox holat qaytarmadi'); return { status: s, note: d.status_comment ? String(d.status_comment).slice(0, 300) : null }; } catch (e) { if (e instanceof Remote && e.status === 404) return null; throw e; } }
export async function docPdf(db: Db, id: string): Promise<Buffer> { const r = await ask(db, `/v1/documents/view/${encodeURIComponent(id)}/pdf/uz`); const b = Buffer.from(await r.arrayBuffer()); if (!r.ok || b.subarray(0, 4).toString() !== '%PDF') throw bad('Didox PDF bermadi. Keyinroq urinib ko‘ring', 'DIDOX'); return b; }
export type Info = { stir: string; name: string; address: string; account: string; mfo: string; director: string; accountant: string; vatCode: string; vatStatus: number | null };
/** Soliq bazasidan rekvizitlar: mijoz yoki o'z kompaniyamiz. */
export async function company(db: Db, tin: string, seller = false): Promise<Info> {
  const b = await json(db, `/v1/utils/info/${tin}${seller ? '?isSeller=true' : ''}`); const d = b?.data ?? b ?? {}; const s = (v: unknown) => (v == null ? '' : String(v).trim()); if (!s(d.name) && !s(d.shortName)) throw bad('Bu STIR bo‘yicha kompaniya topilmadi', 'NO_COMPANY');
  return { stir: tin, name: s(d.shortName) || s(d.name), address: s(d.address), account: s(d.account), mfo: s(d.mfo), director: s(d.director), accountant: s(d.accountant), vatCode: s(d.VATRegCode ?? d.vatRegCode), vatStatus: d.VATRegStatus == null || d.VATRegStatus === '' ? null : Number(d.VATRegStatus) };
}
export const friendly = (e: unknown) => (e instanceof Remote ? bad(e.message, 'DIDOX') : e);
