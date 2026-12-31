import type { Config, Product, ProductFull } from './types';
const BASE = process.env.API_URL ?? 'http://127.0.0.1:4250';
type Entry = { at: number; data: unknown; busy?: Promise<unknown> }; const mem = new Map<string, Entry>();
/** Qisqa kesh: kabinetda chiqarilgan mahsulot yarim soniyada saytga chiqadi, to'xtatilgani yo'qoladi. API to'xtab qolsa eski nusxa bilan sahifa ochilaveradi. */
async function get<T>(path: string, ttl = 500): Promise<T> {
  const e = mem.get(path); const load = async () => { const r = await fetch(`${BASE}/api/${path}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(`API ${r.status} ${path}`); const data = await r.json(); if (mem.size > 500) mem.clear(); mem.set(path, { at: Date.now(), data }); return data; };
  if (e && Date.now() - e.at < ttl) return e.data as T; if (!e) return (await load()) as T; e.busy ??= load().catch(() => e.data).finally(() => { e.busy = undefined; }); return (await e.busy) as T;
}
export const getConfig = () => get<Config>('catalog/config');
export const getProducts = (qs = '') => get<Product[]>(`catalog/products${qs ? `?${qs}` : ''}`);
export const getProduct = (slug: string) => get<ProductFull | null>(`catalog/products/${encodeURIComponent(slug)}`);
