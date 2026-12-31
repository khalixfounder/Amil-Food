import type { Request } from 'express';
import { Fail } from './core.ts';
const hits = new Map<string, number[]>();
setInterval(() => { const t = Date.now() - 6e4; for (const [k, v] of hits) if (v.at(-1)! < t) hits.delete(k); }, 6e4).unref();
/** Bir IP uchun daqiqasiga so'rovlar chegarasi. */
export function limit(req: Request, key: string, perMin: number) {
  if (process.env.NODE_ENV === 'test') return; const k = `${key}:${req.ip}`; const now = Date.now(); const a = (hits.get(k) ?? []).filter((t) => t > now - 6e4);
  if (a.length >= perMin) throw new Fail(429, 'TOO_MANY', 'So‘rov juda ko‘p. Bir daqiqadan keyin urinib ko‘ring'); a.push(now); hits.set(k, a);
}
