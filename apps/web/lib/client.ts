'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Product } from './types';

export class ApiError extends Error { constructor(public code: string, message: string, public status: number, public data: any = {}) { super(message); } }
export async function call<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let r: Response; try { r = await fetch(`/api/${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); } catch { throw new ApiError('OFFLINE', 'Internet aloqasi yo‘q', 0); }
  const d = await r.json().catch(() => ({})); if (!r.ok) { throw new ApiError(d.code ?? 'ERROR', d.message ?? 'Xato', r.status, d); } return d as T;
}
const MSG: Record<string, [string, string]> = {
  VOIDED: ['Эта запись уже отменена', 'This entry is already cancelled'], VOID_KIND: ['Деньги за продажу возвращаются через «Чеки» или «Заказы»', 'Return sale money via receipts'], WRITTEN_OFF: ['Остаток долга по счёту списан, оплату отменить нельзя', 'The rest of this debt was written off'], HAS_DEBT: ['У клиента есть долг', 'The customer has a debt'], HAS_ADVANCE: ['У клиента есть аванс', 'The customer has an advance'], COMPANY_BUSY: ['У клиента есть незавершённые заказы', 'The customer has open orders'], NO_PG_DUMP: ['На сервере не найден pg_dump', 'pg_dump was not found on the server'],
  UNIT_KG: ['Проверьте вес одной бочки или литра', 'Check the weight of one barrel or litre'], USER_BUSY: ['У сотрудника есть незакрытая смена или рейс', 'The employee has an open shift or trip'], CASH_HELD: ['У сотрудника остались несданные наличные', 'The employee still holds cash'],
  NO_FUNDS: ['На счёте не хватает денег', 'Not enough money in the account'], OVERPAY: ['Сумма больше долга поставщику', 'The amount is more than the debt'], PRODUCT_BUSY: ['Товар есть в незакрытых документах. Сначала завершите или отмените их', 'The product is in open documents'], HAS_STOCK: ['На складе остался этот товар', 'There is still stock of this product'],
  OFFLINE: ['Нет связи с интернетом', 'No internet connection'], GAPS: ['Для документа не хватает данных', 'Some details are missing'], DIDOX: ['Didox не ответил или отклонил документ. Подробности в карточке документа', 'Didox rejected the document'], DIDOX_OFF: ['Didox не подключён', 'Didox is not connected'], DIDOX_LOGIN: ['Didox не принял ключ или пароль. Введите их заново в «Подключении»', 'Didox rejected the key or password'], NO_COMPANY: ['Компания с таким ИНН не найдена', 'Company not found'], LEGAL: ['Сначала сохраните ИНН компании', 'Save the company tax number first'], TASNIF: ['Каталог налоговой сейчас не отвечает. Код можно ввести вручную', 'The tax catalogue is not responding'], QR: ['Это не ссылка фискального чека. Считайте QR-код ещё раз', 'This is not a fiscal receipt link'], USED: ['Этот чек уже привязан к другой продаже', 'This receipt is already linked to another sale'], URL: ['Адрес кассовой программы должен начинаться с https://', 'The address must start with https://'], OUTER: ['Прежний документ сделан в другой программе. Исправьте его там и запишите номер', 'Fix it in the other program and enter its number'], NO_SECRET_KEY: ['На сервере не задан SECRET_KEY, ключи сохранить нельзя', 'SECRET_KEY is not set on the server'], CODE_WRONG: ['Неверный код', 'Wrong code'], CODE_EXPIRED: ['Код устарел, запросите новый', 'The code has expired, request a new one'], TOO_MANY: ['Слишком много попыток. Повторите через 10 минут', 'Too many attempts. Try again in 10 minutes'], RESERVED: ['После пересчёта остатка не хватит на забронированные заказы. Сначала отмените лишний заказ', 'After the count there is less stock than the orders hold. Cancel an extra order first'], OUT_OF_STOCK: ['Такого количества нет на складе', 'Not enough stock for this quantity'], PRICE_CHANGED: ['Цена изменилась. Проверьте новую сумму', 'The price has changed. Check the new total'], MIN_ORDER: ['Меньше минимального заказа', 'Below the minimum order'], ADDRESS: ['Укажите адрес доставки', 'Enter a delivery address'], WAITING: ['С этого номера уже ждут подтверждения 5 заказов. Менеджер скоро позвонит', 'Five orders from this number are waiting for confirmation. A manager will call soon'], AUTH: ['Войдите заново', 'Please sign in again'], INTERNAL: ['Ошибка на сервере. Повторите попытку', 'Server error. Please try again'], NEED_APPROVAL: ['Заказ превышает лимит. Менеджер свяжется с вами', 'The order exceeds your limit. A manager will contact you'],
};
export const say = (e: unknown, lang: 'uz' | 'ru' | 'en') => { const x = e as ApiError; if (lang === 'uz') return x.message; const m = MSG[x.code]; return m ? m[lang === 'ru' ? 0 : 1] : lang === 'ru' ? 'Не получилось. Проверьте данные и повторите' : 'That did not work. Check the details and try again'; };

// ── Kichik do'kon: localStorage + obuna ──
function store<T>(key: string, empty: T) {
  let v = empty; let ready = false; const subs = new Set<() => void>(); const read = () => { try { v = JSON.parse(localStorage.getItem(key) ?? 'null') ?? empty; } catch { v = empty; } };
  const sub = (f: () => void) => { if (!ready) { ready = true; read(); window.addEventListener('storage', (e) => { if (e.key === key) { read(); subs.forEach((s) => s()); } }); } subs.add(f); return () => { subs.delete(f); }; };
  const get = () => { if (!ready && typeof window !== 'undefined') { ready = true; read(); } return v; };
  return { get, set(n: T) { get(); v = n; try { localStorage.setItem(key, JSON.stringify(n)); } catch {} subs.forEach((s) => s()); }, use: () => useSyncExternalStore(sub, get, () => empty) };
}
export type Line = { id: string; slug: string; unit: string; qty: number; price: string | null };
export const cart = store<Line[]>('af_cart', []);
/** Keyingi buyurtmada qayta yozmaslik uchun: faqat shu qurilmada turadi. */
export type Who = { name: string; phone: string; company: string; address: string }; export const who = store<Who>('af_who', { name: '', phone: '+998 ', company: '', address: '' });
export function addLine(l: Line) { const c = cart.get(); const i = c.findIndex((x) => x.id === l.id && x.unit === l.unit); cart.set(i < 0 ? [...c, l] : c.map((x, n) => (n === i ? { ...x, qty: x.qty + l.qty, price: l.price } : x))); }

type Toast = { text: string; href?: string; link?: string; bad?: boolean; n: number } | null; let toastV: Toast = null; const tSubs = new Set<() => void>();
export const toast = (text: string, o: { href?: string; link?: string; bad?: boolean } = {}) => { toastV = { text, ...o, n: Date.now() }; tSubs.forEach((f) => f()); };
export const useToast = () => useSyncExternalStore((f) => { tSubs.add(f); return () => tSubs.delete(f); }, () => toastV, () => null);

// ── Jonli qoldiq va narx: server xabar yuborsa, ro'yxat qayta olinadi (TZ: 2 soniya ichida) ──
let live: Record<string, Product> = {}; let all: Product[] | null = null; const lSubs = new Set<() => void>(); let ws: WebSocket | null = null; let timer = 0; let wait = 1000;
const pull = () => { clearTimeout(timer); timer = window.setTimeout(async () => { try { const list = await call<Product[]>('catalog/products'); all = list; live = Object.fromEntries(list.map((p) => [p.slug, p])); lSubs.forEach((f) => f()); } catch {} }, 250); };
function connect() {
  if (ws || !lSubs.size) return; const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); ws = s;
  s.onmessage = (m) => { wait = 1000; const e = JSON.parse(m.data); if (['stock', 'product', 'price', 'rate', 'config'].includes(e.type)) pull(); }; s.onclose = () => { ws = null; if (lSubs.size) setTimeout(connect, (wait = Math.min(wait * 2, 30000))); };
}
const lSub = (f: () => void) => { lSubs.add(f); connect(); return () => { lSubs.delete(f); if (!lSubs.size) setTimeout(() => { if (!lSubs.size) { ws?.close(); ws = null; } }, 500); }; };
export function useLive<T extends Product>(p: T): T { const all = useSyncExternalStore(lSub, () => live, () => live); const n = all[p.slug]; return n ? { ...p, stock: n.stock, price: n.price, list_price: n.list_price } : p; }
/** Butun ro'yxat: kabinetda mahsulot chiqarilsa yoki to'xtatilsa, ochiq sahifada ham darhol o'zgaradi. */
export const useProducts = (first: Product[]) => useSyncExternalStore(lSub, () => all, () => null) ?? first;
export function useLoad<T>(path: string | null, deps: unknown[] = []) { const [s, set] = useState<{ data: T | null; error: ApiError | null; busy: boolean }>({ data: null, error: null, busy: !!path }); const [n, again] = useState(0); useEffect(() => { if (!path) return; let ok = true; set((x) => ({ ...x, busy: true })); call<T>(path).then((data) => ok && set({ data, error: null, busy: false }), (error) => ok && set((x) => ({ ...x, error, busy: false }))); return () => { ok = false; }; }, [path, n, ...deps]); return { ...s, reload: () => again((x) => x + 1) }; }
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
