import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { bad } from './core.ts';

let cached: Buffer | null = null;
/** Kalit bazada turmaydi: serverda SECRET_KEY, o'z kompyuterda esa .data/secret.key (git'ga tushmaydi). */
function key(): Buffer {
  if (cached) return cached; let raw = process.env.SECRET_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === 'production') throw bad('Serverda SECRET_KEY qo‘yilmagan, maxfiy kalitni saqlab bo‘lmaydi', 'NO_SECRET_KEY');
    const dir = new URL('../../../.data/', import.meta.url), file = new URL('secret.key', dir);
    if (!existsSync(file)) { mkdirSync(dir, { recursive: true }); writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 }); } raw = readFileSync(file, 'utf8').trim();
  }
  return (cached = createHash('sha256').update(raw).digest());
}
/** AES-256-GCM: bazadagi yozuv o'zgartirilsa, ochilmaydi. */
export function seal(v: unknown): string { const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key(), iv); const d = Buffer.concat([c.update(JSON.stringify(v), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); }
export function unseal<T>(s: string): T {
  try { const b = Buffer.from(s, 'base64'); const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')); }
  catch (e: any) { if (e?.getStatus) throw e; throw bad('Saqlangan kalitni ochib bo‘lmadi. “Ulanish”da qaytadan kiriting', 'SECRET_BROKEN'); }
}
