// Lokal PostgreSQL: DATABASE_URL berilmagan bo'lsa, .data/pg ichida alohida klaster ochiladi.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..'); const data = join(root, '.data/pg'); const PORT = process.env.AMIL_PG_PORT ?? '5544';
function bin() {
  const dirs = [process.env.PG_BIN, ...['/opt/homebrew/opt', '/usr/local/opt'].flatMap((d) => (existsSync(d) ? readdirSync(d).filter((n) => /^postgresql(@\d+)?$/.test(n)).sort().reverse().map((n) => join(d, n, 'bin')) : [])), ...(existsSync('/usr/lib/postgresql') ? readdirSync('/usr/lib/postgresql').sort().reverse().map((n) => `/usr/lib/postgresql/${n}/bin`) : [])];
  const d = dirs.find((x) => x && existsSync(join(x, 'initdb'))); if (!d) { console.error('PostgreSQL topilmadi. “brew install postgresql@18” qiling yoki DATABASE_URL bering.'); process.exit(1); } return d;
}
export function startPg(db = 'amil') {
  if (process.env.DATABASE_URL) return { url: process.env.DATABASE_URL, stop() {} };
  const b = bin(); const env = { ...process.env, LC_ALL: 'C' }; let mine = false;
  if (!existsSync(join(data, 'PG_VERSION'))) { mkdirSync(data, { recursive: true }); execFileSync(join(b, 'initdb'), ['-D', data, '-U', 'amil', '--auth=trust', '--encoding=UTF8', '--locale=C', '--lc-ctype=en_US.UTF-8', '-c', 'shared_buffers=64MB', '-c', 'max_wal_size=128MB', '-c', 'min_wal_size=32MB'], { stdio: 'ignore', env }); }
  if (spawnSync(join(b, 'pg_ctl'), ['-D', data, 'status'], { stdio: 'ignore' }).status !== 0) { execFileSync(join(b, 'pg_ctl'), ['-D', data, '-w', '-l', join(root, '.data/pg.log'), '-o', `-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, 'start'], { stdio: 'ignore', env }); mine = true; }
  const url = (n) => `postgres://amil@127.0.0.1:${PORT}/${n}`; if (!execFileSync(join(b, 'psql'), [url('postgres'), '-Atc', `select 1 from pg_database where datname='${db}'`]).toString().trim()) execFileSync(join(b, 'createdb'), ['-h', '127.0.0.1', '-p', PORT, '-U', 'amil', db]);
  return { url: url(db), stop() { if (mine) spawnSync(join(b, 'pg_ctl'), ['-D', data, '-m', 'fast', 'stop'], { stdio: 'ignore' }); } };
}
