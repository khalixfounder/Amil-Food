import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bad } from './core.ts';

/** Kunlik zaxira: butun baza bitta faylda (pg_dump). Oxirgi 14 tasi saqlanadi, tiklash `npm run restore` bilan. */
export const DIR = process.env.BACKUP_DIR ?? fileURLToPath(new URL('../../../.data/zaxira/', import.meta.url)); const KEEP = 14; const NAME = /^amil-\d{4}-\d{2}-\d{2}-\d{4}\.dump$/;
export type Copy = { name: string; size: number; at: string };
let last: { at: string; error: string } | null = null; let running: Promise<Copy> | null = null;
/** pg_dump serverdagi PostgreSQL bilan bir xil yoki yangiroq bo'lishi kerak, shuning uchun eng yangisi olinadi. */
export function tool(n: 'pg_dump' | 'pg_restore' = 'pg_dump') {
  const brew = ['/opt/homebrew/opt', '/usr/local/opt'].flatMap((d) => (existsSync(d) ? readdirSync(d).filter((x) => /^postgresql(@\d+)?$/.test(x)).sort().reverse().map((x) => join(d, x, 'bin')) : [])); const deb = existsSync('/usr/lib/postgresql') ? readdirSync('/usr/lib/postgresql').sort((a, b) => Number(b) - Number(a)).map((v) => `/usr/lib/postgresql/${v}/bin`) : [];
  return [process.env.PG_BIN, ...brew, ...deb, ...(process.env.PATH ?? '').split(delimiter)].filter((d): d is string => !!d).map((d) => join(d, n)).find((f) => existsSync(f));
}
export const copies = (): Copy[] => (existsSync(DIR) ? readdirSync(DIR).filter((n) => NAME.test(n)).sort().reverse().map((name) => { const s = statSync(join(DIR, name)); return { name, size: s.size, at: s.mtime.toISOString() }; }) : []);
/** Nom tashqaridan keladi: faqat o'zimiz yaratgan fayl ochiladi. */
export function pathOf(name: string) { if (!NAME.test(name) || !existsSync(join(DIR, name))) throw bad('Bunday nusxa yo‘q', 'NO_COPY'); return join(DIR, name); }
export const state = () => ({ ready: !!tool(), error: last, copies: copies(), keep: KEEP });
async function make(): Promise<Copy> {
  const bin = tool(); if (!bin) throw bad('Serverda pg_dump topilmadi. PG_BIN yo‘lini ko‘rsating', 'NO_PG_DUMP'); mkdirSync(DIR, { recursive: true, mode: 0o700 }); const p = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(' ', '-').replace(':', '');
  const name = `amil-${p}.dump`, tmp = join(DIR, `${name}.yozilmoqda`); await new Promise<void>((ok, no) => { const c = spawn(bin, ['-Fc', '--no-owner', '-f', tmp, '-d', process.env.DATABASE_URL!], { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; c.stderr.on('data', (d) => (e += d)); c.on('error', no); c.on('exit', (code) => (code === 0 ? ok() : no(new Error(e.replace(/postgres(ql)?:\/\/\S+/g, 'baza').trim().slice(0, 300) || `pg_dump ${code}`)))); }).catch((e) => { rmSync(tmp, { force: true }); throw e; });
  chmodSync(tmp, 0o600); renameSync(tmp, join(DIR, name)); for (const x of copies().slice(KEEP)) rmSync(join(DIR, x.name)); return copies().find((x) => x.name === name)!;
}
/** Ikki marta bosilsa bitta nusxa olinadi. */
export function backup(): Promise<Copy> { return (running ??= make().then((c) => { last = null; return c; }, (e) => { last = { at: new Date().toISOString(), error: e?.getResponse?.().message ?? String(e.message ?? e) }; throw e; }).finally(() => { running = null; })); }
/** Kuniga bir marta. Kompyuter tunda o'chiq bo'lsa, yonganda oladi. Xato bo'lsa bir soatdan keyin qayta urinadi. */
export async function backupIfDue() { const c = copies()[0]; const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' }); if (c && day(new Date(c.at)) === day(new Date())) return; if (last && Date.now() - Date.parse(last.at) < 36e5) return; await backup(); }
