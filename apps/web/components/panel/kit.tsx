'use client';
import { createContext, use, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { money, num, type Lang } from '@amil/shared';
import { Icon, type IconName } from '../icons';
import { ApiError, call, say, toast, useLoad } from '@/lib/client';

export type Row = Record<string, any>;
export type Me = { id: string; name: string; phone: string; role: string; rank: number; permissions: string[]; modules: string[]; warehouse_id: number | null; warehouse: string | null };
export type Meta = { warehouses: { id: number; name: string }[]; categories: { id: number; slug: string; name: Row }[]; accounts: { id: number; name: string; kind: string; currency: string }[]; managers: { id: string; name: string }[]; sms: boolean };
type C = { me: Me; meta: Meta; lang: 'uz' | 'ru'; path: string[]; go: (p?: string) => void; url: (p?: string) => string; reloadMe: () => void };
export const PanelCtx = createContext<C>(null!);
export function usePanel() { const c = use(PanelCtx); const t = (uz: string, ru: string) => (c.lang === 'uz' ? uz : ru); const on = (k: string) => c.me.modules.includes(k); return { ...c, t, on, /** Xarid dollarda bo'lgani uchun u yoqilsa dollar ham ochiladi. */ usd: on('usd') || on('purchases'), can: (...k: string[]) => k.some((x) => c.me.permissions.includes(x)), n: (v: Row | null | undefined) => v?.[c.lang] || v?.uz || v?.ru || '', sum: (v: any, cur = 'UZS') => money(v, c.lang as Lang, cur), kg: (v: any) => `${num(v, 2)} ${t('kg', 'кг')}` }; }
export const day = (v: string | null | undefined, time = false) => { if (!v) return ''; const d = new Date(v.length === 10 ? `${v}T12:00:00` : v); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}${time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : ''}`; };
/** Katta summani qisqa ko'rsatish: 634,9 mln so'm. */
export const brief = (v: number, lang: 'uz' | 'ru', cur = true) => { const [m, k, s] = lang === 'uz' ? ['mln', 'ming', 'so‘m'] : ['млн', 'тыс.', 'сум']; const x = Math.abs(v) >= 1e6 ? `${num(v / 1e6, Math.abs(v) < 1e8 ? 1 : 0)}\u00a0${m}` : Math.abs(v) >= 1e3 ? `${num(v / 1e3, 0)}\u00a0${k}` : num(v, 0); return cur ? `${x}\u00a0${s}` : x; };
export const iso = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Xabar: o'zbekchada serverning o'z matni, ruschada tarjimasi bo'lsa tarjimasi. */
export const useErr = () => { const { lang } = usePanel(); return (e: unknown) => { const x = e as ApiError; if (lang === 'uz') return x.message; const r = say(e, 'ru'); return r.startsWith('Не получилось.') ? x.message : r; }; };
/** Amalni bajarish: tugma band bo'ladi, natija yoki xato pastda ko'rinadi. */
export function useAct() { const [busy, set] = useState(false); const err = useErr(); const run = async (f: () => Promise<unknown>, ok?: string) => { if (busy) return false; set(true); try { await f(); if (ok) toast(ok); return true; } catch (e) { toast(err(e), { bad: true }); return false; } finally { set(false); } }; return [busy, run] as const; }

// ── Jonli hodisalar: buyurtma, qoldiq, tasdiq kelganda ochiq oyna o'zi yangilanadi ──
let ws: WebSocket | null = null; const subs = new Set<(t: string) => void>(); let wait = 1000;
const link = () => { if (ws || !subs.size) return; ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); ws.onmessage = (m) => { wait = 1000; const e = JSON.parse(m.data); if (e.type !== 'ready') subs.forEach((f) => f(e.type)); }; ws.onclose = () => { ws = null; if (subs.size) setTimeout(link, (wait = Math.min(wait * 2, 30000))); }; };
export function useWatch(types: string, fn: () => void) { const r = useRef(fn); r.current = fn; useEffect(() => { let id = 0; const f = (t: string) => { if (types.split(' ').includes(t)) { clearTimeout(id); id = window.setTimeout(() => r.current(), 300); } }; subs.add(f); link(); return () => { clearTimeout(id); subs.delete(f); if (!subs.size) setTimeout(() => { if (!subs.size) { ws?.close(); ws = null; } }, 500); }; }, [types]); }

// ── Excel: tugma faqat Super Adminda ko'rinadi, server ham boshqalarga bermaydi ──
const PERIOD = new Set(['buyurtmalar', 'kassa', 'sorovlar', 'ombor', 'xaridlar', 'yetkazish', 'pul', 'soliq', 'tasdiqlar', 'hammasi']);
export const isBoss = (me: Me) => me.role === 'super_admin';
export type Span = [string?, string?];
export const spans = (): Record<'all' | 'month' | 'last' | 'q', Span> => { const n = new Date(), y = n.getFullYear(), m = n.getMonth(); return { all: [], month: [iso(new Date(y, m, 1)), iso()], last: [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))], q: [iso(new Date(y, m, n.getDate() - 89)), iso()] }; };
export function useXls() {
  const { lang, t } = usePanel(); const err = useErr(); const [busy, set] = useState('');
  const get = async (key: string, [from, to]: Span = []) => {
    if (busy) return; set(key);
    try {
      const r = await fetch(`/api/export/${key}?${new URLSearchParams({ lang, ...(from ? { from } : {}), ...(to ? { to } : {}) })}`).catch(() => { throw new ApiError('OFFLINE', 'Internet aloqasi yo‘q', 0); });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new ApiError(d.code ?? 'ERROR', d.message ?? 'Xato', r.status, d); }
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? `${key}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      toast(t('Excel fayl yuklab olindi', 'Файл Excel скачан'));
    } catch (e) { toast(err(e), { bad: true }); } finally { set(''); }
  };
  return [busy, get] as const;
}
export function Xls({ k, span }: { k: string; span?: Span }) {
  const { t, me } = usePanel(); const [busy, get] = useXls(); const [open, set] = useState(false); const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) set(false); }; document.addEventListener('pointerdown', f); document.addEventListener('keydown', f); return () => { document.removeEventListener('pointerdown', f); document.removeEventListener('keydown', f); }; }, [open]);
  if (!isBoss(me)) return null; const ask = PERIOD.has(k) && !span; const s = spans(); const o: [Span, string][] = [[s.month, t('Shu oy', 'Этот месяц')], [s.last, t('O‘tgan oy', 'Прошлый месяц')], [s.q, t('Oxirgi 90 kun', 'Последние 90 дней')], [s.all, t('Butun davr', 'За всё время')]];
  return <div className="xl" ref={box}><button className="btn ghost" disabled={!!busy} aria-expanded={ask ? open : undefined} title={t('Excel faylga yuklab olish', 'Скачать в Excel')} onClick={() => (ask ? set(!open) : void get(k, span))}><Icon n="download" size={18} /><span>{busy ? t('Tayyorlanmoqda', 'Готовится') : t('Yuklab olish', 'Скачать')}</span></button>{open && <div className="pop" role="menu">{o.map(([p, l]) => <button key={l} role="menuitem" onClick={() => { set(false); void get(k, p); }}>{l}</button>)}</div>}</div>;
}

/** Raqam bir marta noldan yugurib chiqadi, keyin o'zgarsa eskisidan yangisiga o'tadi. */
export function Roll({ v, f }: { v: number; f: (n: number) => string }) {
  const [x, set] = useState(0); const at = useRef(0);
  useEffect(() => { const a = at.current; if (a === v || matchMedia('(prefers-reduced-motion: reduce)').matches) { at.current = v; set(v); return; } const t0 = performance.now(); let id = 0; const step = (now: number) => { const k = Math.min(1, (now - t0) / 650); at.current = k === 1 ? v : Math.round(a + (v - a) * (1 - (1 - k) ** 3)); set(at.current); if (k < 1) id = requestAnimationFrame(step); }; id = requestAnimationFrame(step); return () => cancelAnimationFrame(id); }, [v]);
  const m = /^(.*\d)[\s\u00a0](\D+)$/.exec(f(x)); return <>{m ? <>{m[1]}<i>{m[2]}</i></> : f(x)}</>;
}
/** Bo'lim tepasidagi asosiy raqamlar. `on` berilsa, bosib ro'yxatni saralaydi. */
export type Fig = { l: string; v?: ReactNode; n?: number; f?: (n: number) => string; s?: ReactNode; c?: 'bad' | 'ok'; on?: () => void; sel?: boolean };
export const Strip = ({ o, label }: { o: (Fig | false | null | undefined)[]; label?: string }) => { const a = o.filter(Boolean) as Fig[]; return <div className="st" data-n={a.length} data-few={a.length < 4 && a.every((x) => !x.f && !x.s && x.n !== undefined && x.n < 10000)} role={a[0]?.on ? 'group' : undefined} aria-label={label} style={{ '--n': a.length > 5 ? Math.ceil(a.length / 2) : a.length } as React.CSSProperties}>{a.map((x) => { const b = <><small>{x.l}</small><b data-c={x.c} data-long={Math.abs(x.n ?? 0) >= 1e9 || undefined}>{x.n !== undefined ? <Roll v={x.n} f={x.f ?? ((q) => num(q, 0))} /> : x.v}</b>{x.s && <span>{x.s}</span>}</>; return x.on ? <button key={x.l} aria-pressed={!!x.sel} onClick={x.on}>{b}</button> : <div key={x.l}>{b}</div>; })}</div>; };
export const Ava = ({ n, big }: { n: string; big?: boolean }) => { const w = n.replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/); const s = /^\d/.test(w[0] ?? '') ? w[0]!.slice(-2) : `${w[0]?.[0] ?? ''}${w[1]?.[0] ?? ''}`; let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 4; return <span className="ava" data-c={h} data-big={big} aria-hidden="true">{s.toUpperCase()}</span>; };
export const Bar = ({ v, max, c }: { v: number; max: number; c?: 'bad' | 'wait' }) => <i className="lv" data-c={c}><i style={{ width: `${max > 0 ? Math.max(2, Math.min(100, (v / max) * 100)) : 0}%` }} /></i>;
/** Bo'lim ichidagi menyu: kompyuterda chapda, telefonda tepada suriladi. */
/** Sig'magan tugmalar qatori: davomi bor tomoni xiralashadi (`data-a` chap, `data-z` o'ng), tanlangan tugma ko'rinadigan joyga suriladi. */
function useStrip<E extends HTMLElement>(v: unknown, o: readonly (readonly unknown[])[]): RefObject<E | null> {
  const r = useRef<E>(null); const k = o.map((x) => x.slice(1).join()).join('|');
  useEffect(() => { const w = r.current!; const f = () => { w.dataset.a = String(w.scrollLeft > 4); w.dataset.z = String(w.scrollLeft + w.clientWidth < w.scrollWidth - 4); }; f(); const s = new ResizeObserver(f); s.observe(w); w.addEventListener('scroll', f, { passive: true }); return () => { s.disconnect(); w.removeEventListener('scroll', f); }; }, [k]);
  useEffect(() => { const w = r.current!, a = w.querySelector<HTMLElement>('[aria-current], [aria-pressed=true]'); if (a && w.scrollWidth > w.clientWidth) { const x = a.getBoundingClientRect(), y = w.getBoundingClientRect(); w.scrollTo({ left: w.scrollLeft + x.left - y.left - (y.width - x.width) / 2, behavior: 'smooth' }); } }, [v]);
  return r;
}
export const Sub = <T extends string>({ v, set, o, label, children }: { v: T; set: (v: T) => void; o: [T, string, IconName?][]; label: string; children: ReactNode }) => { const nav = useStrip<HTMLElement>(v, o); return <div className="sub"><nav ref={nav} aria-label={label}>{o.map(([k, l, i]) => <button key={k} aria-current={v === k ? 'true' : undefined} onClick={() => set(k)}>{i && <Icon n={i} size={18} />}{l}</button>)}</nav><div className="sub-b">{children}</div></div>; };

export const Top = ({ t, d, back, x, children }: { t: string; d?: ReactNode; back?: () => void; x?: string; children?: ReactNode }) => { const { t: w, me } = usePanel(); return <header className="p-top">{back && <button className="ib line" onClick={back} aria-label={w('Orqaga', 'Назад')}><Icon n="back" /></button>}<div><h1>{t}</h1>{d && <p>{d}</p>}</div>{x && isBoss(me) && <Xls k={x} />}{children && <div className="p-act">{children}</div>}</header>; };
export const F = ({ l, hint, w, children }: { l: string; hint?: string; w?: boolean; children: ReactNode }) => <label className="f" data-w={w}><span>{l}</span>{children}{hint && <small>{hint}</small>}</label>;
/** Pul maydoni: yozish paytida mingliklarga ajratib ko'rsatadi. */
export function Money({ v, set, ...p }: { v: string; set: (s: string) => void; placeholder?: string; required?: boolean; autoFocus?: boolean; name?: string; 'aria-label'?: string }) { const show = v.replace(/^(\d+)/, (x) => x.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')).replace('.', ','); return <input inputMode="decimal" autoComplete="off" value={show} onChange={(e) => { const s = e.target.value.replace(/[\s\u00a0]/g, '').replace(',', '.'); if (/^\d*\.?\d{0,4}$/.test(s)) set(s); }} {...p} />; }
export const Tag = ({ c = 'mute', children }: { c?: 'ok' | 'wait' | 'bad' | 'mute' | 'dark'; children: ReactNode }) => <span className="tag" data-c={c}>{children}</span>;
export const Seg = <T extends string>({ v, set, o, label }: { v: T; set: (v: T) => void; o: [T, string, number?][]; label: string }) => { const r = useStrip<HTMLDivElement>(v, o); return <div ref={r} className="sg" role="group" aria-label={label}>{o.map(([k, t, n]) => <button type="button" key={k} aria-pressed={v === k} onClick={() => set(k)}>{t}{n !== undefined && <i>{n}</i>}</button>)}</div>; };
export const Switch = ({ on, set, label, busy }: { on: boolean; set: (v: boolean) => void; label: string; busy?: boolean }) => <button type="button" className="sw" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={(e) => { e.stopPropagation(); set(!on); }}><i /></button>;
export const Search = ({ v, set, ph }: { v: string; set: (s: string) => void; ph: string }) => <label className="p-q"><Icon n="search" size={18} /><input type="search" value={v} placeholder={ph} aria-label={ph} onChange={(e) => set(e.target.value)} /></label>;
export const Empty = ({ t, d, n = 'package', children }: { t: string; d?: string; n?: IconName; children?: ReactNode }) => <div className="p-em"><Icon n={n} size={34} /><b>{t}</b>{d && <p>{d}</p>}{children}</div>;
export const Box = ({ t, act, children, pad = true }: { t?: string; act?: ReactNode; children: ReactNode; pad?: boolean }) => <section className="bx" data-pad={pad}>{t && <header><h2>{t}</h2>{act}</header>}{children}</section>;
export const Kv = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="p-kv">{rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export type Col<T = Row> = { h: string; v: (r: T) => ReactNode; r?: boolean; main?: boolean; top?: boolean | ((r: T) => boolean); low?: boolean; sm?: boolean; hide?: boolean };
/** Jadval telefonda kartochkaga aylanadi: `top` ustun nom yonida chiqadi, `low` ustun kichik ekranda, `sm` esa telefonda yashirinadi. */
export function Table<T extends Row>({ cols, rows, on, id = (r) => r.id, empty, l }: { cols: Col<T>[]; rows: T[] | null | undefined; on?: (r: T) => void; id?: (r: T, i: number) => string | number; empty: ReactNode; l?: { error: unknown; reload: () => void } }) {
  const { t } = usePanel(); const err = useErr(); if (!rows) return l?.error ? <Empty n="warn" t={err(l.error)}><button className="btn" onClick={l.reload}>{t('Qayta urinish', 'Повторить')}</button></Empty> : <div className="p-sk" />; if (!rows.length) return <>{empty}</>; const c = cols.filter((x) => !x.hide);
  return <div className="p-tw"><table className="p-t"><thead><tr>{c.map((x, i) => <th key={i} data-low={x.low} className={x.r ? 'r' : undefined}>{x.h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={id(r, i)} data-on={!!on} tabIndex={on ? 0 : undefined} onClick={on ? (e) => { if (!(e.target as HTMLElement).closest('a,button,input,select')) on(r); } : undefined} onKeyDown={on ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) on(r); } : undefined}>{c.map((x, k) => <td key={k} data-l={x.h} data-main={x.main} data-top={typeof x.top === 'function' ? x.top(r) : x.top} data-low={x.low} data-sm={x.sm} className={x.r ? 'r' : undefined}>{x.v(r)}</td>)}</tr>)}</tbody></table></div>;
}
/** Yon oyna: Esc va tashqariga bosish yopadi, fokus ichida qoladi. */
export function Sheet({ t, sub, ava, close, children, wide }: { t: string; sub?: ReactNode; ava?: boolean; close: () => void; children: ReactNode; wide?: boolean }) { const d = useRef<HTMLDialogElement>(null); const id = useId(); useEffect(() => { const x = d.current!; if (!x.open) x.showModal(); if (document.activeElement?.parentElement?.parentElement?.parentElement === x) x.focus(); return () => x.close(); }, []); return <dialog ref={d} tabIndex={-1} className="sh" data-wide={wide} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); close(); }} onMouseDown={(e) => { if (e.target === d.current) close(); }}><div className="sh-i"><header>{ava && <Ava n={t} big />}<div><h2 id={id}>{t}</h2>{sub && <p>{sub}</p>}</div><button className="ib" onClick={close} aria-label="×"><Icon n="close" /></button></header><div className="sh-b">{children}</div></div></dialog>; }
export type Ask = { t: string; d?: ReactNode; yes: string; bad?: boolean; go: () => unknown };
/** Muhim amaldan oldin qayta so'raydi. Tasdiq tugmasi 0,4 soniyadan keyin ishlaydi: ikki marta tegib ketgan barmoq uni bosib yubormaydi. */
/** Botdan joylashuv yuborilsa, xarita aynan o'sha nuqtani ochadi. */
export const mapTo = (a: string) => `https://yandex.uz/maps/?text=${encodeURIComponent(/-?\d+\.\d+, ?-?\d+\.\d+/.exec(a)?.[0] ?? a)}`;
export function useAsk() { const [q, ask] = useState<Ask | null>(null); return [q && <Sure {...q} close={() => ask(null)} />, ask] as const; }
function Sure({ t: title, d, yes, bad, go, close }: Ask & { close: () => void }) {
  const { t } = usePanel(); const r = useRef<HTMLDialogElement>(null); const id = useId(); const [ready, set] = useState(false); useEffect(() => { const x = r.current!; if (!x.open) x.showModal(); x.focus(); const i = setTimeout(() => set(true), 400); return () => { clearTimeout(i); x.close(); }; }, []);
  return <dialog ref={r} tabIndex={-1} className="ask" role="alertdialog" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); close(); }} onMouseDown={(e) => { if (e.target === r.current) close(); }}><div><h2 id={id}>{title}</h2>{d && <div className="ask-d">{d}</div>}<div className="ask-b"><button type="button" className="btn ghost" onClick={close}>{t('Yo‘q', 'Нет')}</button><button type="button" className={`btn ${bad ? 'red' : 'leaf'}`} disabled={!ready} onClick={() => { close(); void go(); }}>{yes}</button></div></div></dialog>;
}
export const Pic = ({ src }: { src?: string | null }) => <span className="pic"><img src={src || '/pack/_yangi.webp'} alt="" width={40} height={52} loading="lazy" /></span>;
export const useFind = () => { const [v, set] = useState(''); const f = v.trim().toLowerCase().replace(/[‘’'`]/g, ''); return { v, set, ok: (...s: unknown[]) => !f || s.some((x) => String(x ?? '').toLowerCase().replace(/[‘’'`]/g, '').includes(f)) }; };
/** Mijozni nomi, STIR yoki telefoni bo'yicha topish. */
export function PickCompany({ v, set, auto }: { v: Row | null; set: (c: Row | null) => void; auto?: boolean }) {
  const { t } = usePanel(); const [q, setQ] = useState(''); const [k, setK] = useState(''); useEffect(() => { const i = setTimeout(() => setK(q.trim()), 220); return () => clearTimeout(i); }, [q]); const d = useLoad<Row[]>(v ? null : `pos/customers?q=${encodeURIComponent(k)}`);
  if (v) return <div className="ln box"><b>{v.name}{v.blacklist !== 'none' && <> <Tag c="bad">{v.blacklist === 'block' ? t('Qora ro‘yxat', 'Чёрный список') : t('Ehtiyot bo‘ling', 'Внимание')}</Tag></>}</b><button type="button" className="link" onClick={() => set(null)}>{t('Almashtirish', 'Изменить')}</button></div>;
  return <div className="pickc"><label className="p-q"><Icon n="search" size={18} /><input type="search" autoFocus={auto} value={q} placeholder={t('Kompaniya, STIR yoki telefon', 'Компания, ИНН или телефон')} aria-label={t('Mijozni topish', 'Найти клиента')} onChange={(e) => setQ(e.target.value)} /></label>{d.data && <div>{d.data.slice(0, k ? 8 : 5).map((c) => <button type="button" key={c.id} onClick={() => set(c)}><b>{c.name}</b><small>{c.inn}</small></button>)}{!d.data.length && <p className="hint">{t('Topilmadi. Uni “Mijozlar” bo‘limida qo‘shing.', 'Не найдено. Добавьте в разделе «Клиенты».')}</p>}</div>}</div>;
}
/** Rahbar tasdig'i: so'rov yuboriladi, ijobiy qaror kelishi bilan amal o'zi davom etadi. */
export function NeedOk({ a, close, done }: { a: Row; close: () => void; done: (id: string) => void }) {
  const { t, sum } = usePanel(); const [id, setId] = useState<string | null>(null); const [c, setC] = useState(''); const [st, setSt] = useState('pending'); const [busy, run] = useAct(); const check = async () => { if (!id) return; const r = await call<Row>(`approvals/${id}`).catch(() => null); if (!r) return; setSt(r.status); if (r.status === 'approved' || r.status === 'used') done(id); }; useWatch('approval', () => void check());
  return <Sheet t={t('Rahbar tasdig‘i kerak', 'Нужно согласование')} close={close}><div className="box warn"><b>{a.title}</b>{a.amount && <p>{sum(a.amount)}</p>}</div>{!id ? <form className="form-e" onSubmit={(e) => { e.preventDefault(); void run(async () => setId((await call('approvals', { ...a, comment: c || undefined })).id)); }}><F l={t('Izoh', 'Комментарий')}><textarea value={c} maxLength={300} onChange={(e) => setC(e.target.value)} placeholder={t('Nega bunday sotmoqchisiz?', 'Почему нужны такие условия?')} /></F><button className="btn" disabled={busy}><Icon n="send" size={18} />{t('Rahbarga yuborish', 'Отправить руководителю')}</button></form> : st === 'rejected' ? <div className="box bad">{t('Rahbar rad etdi. Shartni o‘zgartirib, qayta urinib ko‘ring.', 'Руководитель отклонил. Измените условия и повторите.')}</div> : <><p>{t('So‘rov yuborildi. Rahbar tasdiqlashi bilan savdo davom etadi, bu oynani yopmang.', 'Запрос отправлен. После согласования продажа продолжится, не закрывайте окно.')}</p><button className="btn ghost" onClick={() => void check()}>{t('Javobni tekshirish', 'Проверить ответ')}</button></>}</Sheet>;
}
export const PAY = { cash: ['Naqd', 'Наличные'], card: ['Karta', 'Карта'], transfer: ['O‘tkazma', 'Перечисление'], online: ['Onlayn', 'Онлайн'], credit: ['Nasiya', 'В долг'], advance: ['Avansdan', 'Из аванса'], driver: ['Haydovchida', 'У водителя'], bank: ['Bank', 'Банк'] } as Record<string, [string, string]>;
export { num, money };
