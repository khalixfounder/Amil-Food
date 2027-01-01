// Zaxiradan tiklash: npm run restore -- .data/zaxira/amil-2027-01-01-0900.dump
// Hozirgi baza avval alohida nusxalanadi. Tiklash bitta tranzaksiyada: xato chiqsa, baza o'z holicha qoladi.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, join, resolve } from 'node:path';
const url = process.env.DATABASE_URL, file = process.argv[2] && resolve(process.argv[2]); const stop = (m) => { console.error(m); process.exit(1); };
if (!url) stop('DATABASE_URL berilmagan'); if (!file || !existsSync(file)) stop('Nusxa faylini ko‘rsating: npm run restore -- .data/zaxira/amil-….dump');
const dirs = [process.env.PG_BIN, ...['/opt/homebrew/opt', '/usr/local/opt'].flatMap((d) => (existsSync(d) ? readdirSync(d).filter((n) => /^postgresql(@\d+)?$/.test(n)).sort().reverse().map((n) => join(d, n, 'bin')) : [])), ...(existsSync('/usr/lib/postgresql') ? readdirSync('/usr/lib/postgresql').sort((a, b) => b - a).map((n) => `/usr/lib/postgresql/${n}/bin`) : []), ...(process.env.PATH ?? '').split(delimiter)].filter(Boolean);
const run = (n, args) => { const b = dirs.map((d) => join(d, n)).find((f) => existsSync(f)) ?? stop(`${n} topilmadi`); const r = spawnSync(b, args, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status) stop(`${n}: ${r.stderr.trim().slice(0, 600)}\nBaza o‘zgarmadi.`); return r.stdout; };
const others = Number(run('psql', ['-Atc', "select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and backend_type='client backend'", url]).trim()); if (others) stop('Dastur ishlab turibdi. Avval uni to‘xtating (Ctrl+C), keyin tiklang.');
const dir = process.env.BACKUP_DIR ?? resolve(import.meta.dirname, '../.data/zaxira'); mkdirSync(dir, { recursive: true, mode: 0o700 }); const safe = join(dir, `tiklashdan-oldin-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.dump`); run('pg_dump', ['-Fc', '--no-owner', '-f', safe, '-d', url]);
const tmp = mkdtempSync(join(tmpdir(), 'amil-')); try { const head = join(tmp, 'a.sql'), sql = join(tmp, 'b.sql'); writeFileSync(head, 'drop schema public cascade; create schema public;'); run('pg_restore', ['--no-owner', '--no-privileges', '-f', sql, file]); run('psql', ['-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', head, '-f', sql, url]); } finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(`Tiklandi: ${basename(file)}\nOldingi holat saqlandi: ${safe}`);
