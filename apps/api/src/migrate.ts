import pg from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('../migrations/', import.meta.url);
export async function migrate(url = process.env.DATABASE_URL) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { await c.query('select pg_advisory_lock(815)'); await c.query('create table if not exists migrations(name text primary key, at timestamptz default now())'); const done = new Set((await c.query('select name from migrations')).rows.map((r) => r.name)); for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) { if (done.has(f)) continue; await c.query('begin'); try { await c.query(readFileSync(new URL(f, dir), 'utf8')); await c.query('insert into migrations(name) values ($1)', [f]); await c.query('commit'); } catch (e) { await c.query('rollback'); throw e; } } } finally { await c.end(); }
}
