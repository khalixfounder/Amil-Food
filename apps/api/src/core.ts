import { Injectable, Inject, HttpException, createParamDecorator, SetMetadata, UseGuards, applyDecorators, type CanActivate, type ExecutionContext, type OnModuleDestroy } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import pg from 'pg';
import { Decimal } from 'decimal.js';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { z } from 'zod';
import type { Permission } from '@amil/shared';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const D = (v: Decimal.Value | null | undefined) => new Decimal(v ?? 0);
export const m2 = (v: Decimal.Value) => D(v).toDecimalPlaces(2).toFixed(2);
export const q6 = (v: Decimal.Value) => D(v).toDecimalPlaces(6).toFixed(6);
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const code6 = () => String(randomInt(100000, 1000000));

pg.types.setTypeParser(1082, (v) => v); // date → 'YYYY-MM-DD', vaqt mintaqasi siljitmasin
export type Row = Record<string, any>;
export interface Q { (text: string, params?: unknown[]): Promise<Row[]> }

export class Fail extends HttpException {
  constructor(status: number, code: string, message: string, extra: Row = {}) { super({ code, message, ...extra }, status); }
}
export const bad = (m: string, code = 'BAD_REQUEST', extra?: Row) => new Fail(400, code, m, extra);
export const notFound = (m = 'Topilmadi') => new Fail(404, 'NOT_FOUND', m);
export const denied = (m = 'Ruxsat berilmagan') => new Fail(403, 'FORBIDDEN', m);
export const conflict = (m: string, code = 'CONFLICT', extra?: Row) => new Fail(409, code, m, extra);

@Injectable()
export class Db implements OnModuleDestroy {
  readonly pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
  q: Q = async (t, p) => (await this.pool.query(t, p as any[])).rows;
  async tx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const c = await this.pool.connect();
      try {
        await c.query('begin');
        const r = await fn(async (t, p) => (await c.query(t, p as any[])).rows);
        await c.query('commit');
        return r;
      } catch (e: any) {
        await c.query('rollback').catch(() => {});
        if (e?.code === '40P01' && attempt < 3) continue; // deadlock — qayta urinamiz
        if (e?.constraint === 'stock_never_oversold') throw conflict('Tovar tugadi', 'OUT_OF_STOCK');
        throw e;
      } finally { c.release(); }
    }
  }
  onModuleDestroy() { return this.pool.end(); }
}
export async function one(q: Q, t: string, p?: unknown[], msg?: string): Promise<Row> { const r = await q(t, p); if (!r[0]) throw notFound(msg); return r[0]; }

export type Staff = { id: string; name: string; phone: string; role: string; rank: number; permissions: string[]; warehouse_id: number | null; max_discount: string; max_credit: string };
export const can = (u: Staff, p: Permission) => u.permissions.includes(p);
/** Parollar, xodim ma'lumoti va Excel faqat asosiy Super Adminda. */
export const boss = (u: Staff) => { if (u.role !== 'super_admin') throw denied('Buni faqat Super Admin qila oladi'); };
export const need = (u: Staff, p: Permission) => { if (!can(u, p)) throw denied(); };

const ACCESS = 'access';
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(@Inject(Db) private db: Db, @Inject(Reflector) private ref: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const need = this.ref.getAllAndOverride<Permission[]>(ACCESS, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest();
    req.staff = await staffBy(this.db.q, req.cookies?.af_staff);
    if (!req.staff) throw new Fail(401, 'AUTH', 'Tizimga kiring');
    if (need.length && !need.some((p) => req.staff.permissions.includes(p))) throw denied();
    return true;
  }
}
export async function staffBy(q: Q, tok?: string): Promise<Staff | null> {
  if (!tok) return null;
  return ((await q(`select u.id,u.name,u.phone,u.warehouse_id,u.max_discount,u.max_credit,r.key role,r.rank,r.permissions from sessions s join users u on u.id=s.user_id join roles r on r.id=u.role_id
    where s.token_hash=$1 and s.kind='staff' and s.expires_at>now() and u.status='active'`, [sha(tok)]))[0] as Staff) ?? null;
}
/** Sanab o'tilgan ruxsatlardan kamida bittasi kerak. Bo'sh bo'lsa — har qanday xodim. */
export const StaffOnly = (...perms: Permission[]) => applyDecorators(SetMetadata(ACCESS, perms), UseGuards(AccessGuard));
export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): Staff => ctx.switchToHttp().getRequest().staff);

export function parse<S extends z.ZodType>(s: S, v: unknown): z.infer<S> {
  const r = s.safeParse(v ?? {});
  if (!r.success) { const i = r.error.issues[0]!; throw bad(`${i.path.join('.') || 'so‘rov'}: ${i.message}`, 'VALIDATION', { field: i.path.join('.') }); }
  return r.data;
}
/** Musbat o'nlik son: satr yoki raqam, o'zbekcha vergul ham qabul qilinadi. */
export const zNum = z.union([z.string(), z.number()]).transform((v, c) => { const s = String(v).replace(/[\s\u00a0]/g, '').replace(',', '.'); if (!/^\d+(\.\d+)?$/.test(s) || s.length > 20) { c.addIssue({ code: 'custom', message: 'musbat son kiriting' }); return '0'; } return s; });
export const zPos = zNum.refine((v) => Number(v) > 0, 'noldan katta bo‘lsin');
export const zPhone = z.string().transform((v) => '+' + v.replace(/\D/g, '')).refine((v) => /^\+998\d{9}$/.test(v), 'telefon +998 XX XXX XX XX ko‘rinishida bo‘lsin');
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'sana noto‘g‘ri').refine((v) => !Number.isNaN(Date.parse(v)), 'sana noto‘g‘ri');
export const zPass = z.string().min(8, 'parol kamida 8 belgi bo‘lsin').max(200);
export const zId = z.uuid('id noto‘g‘ri');

export async function nextNo(q: Q, prefix: string): Promise<string> {
  const y = new Date().getFullYear();
  const [r] = await q('insert into doc_counters(prefix,year,n) values ($1,$2,1) on conflict (prefix,year) do update set n=doc_counters.n+1 returning n', [prefix, y]);
  return `${prefix}-${String(y).slice(2)}-${String(r!.n).padStart(5, '0')}`;
}
export const audit = (q: Q, user: string | null, action: string, entity: string, id: string | number | null, before?: unknown, after?: unknown) =>
  q('insert into audit_log(user_id,action,entity,entity_id,before,after) values ($1,$2,$3,$4,$5,$6)', [user, action, entity, id == null ? null : String(id), before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after)]);
/** Hodisa tranzaksiya commit bo'lgandagina tarqaladi (Postgres NOTIFY). */
export const emit = (q: Q, type: string, data: Row = {}) => q("select pg_notify('amil',$1)", [JSON.stringify({ type, ...data })]);
export async function setting<T = any>(q: Q, key: string, def: T): Promise<T> { const [r] = await q('select value from settings where key=$1', [key]); return r ? (r.value as T) : def; }

const fill = (s: string, v: Row) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
export async function notify(q: Q, to: { phone?: string | null; telegram?: string | null; lang?: string }, template: string, vars: Row, urgent = false) {
  const recipient = to.telegram || to.phone; if (!recipient) return;
  const [t] = await q('select uz,ru from templates where key=$1', [template]); if (!t) return;
  const body = fill(to.lang === 'ru' ? t.ru : t.uz, vars);
  // 22:00–08:00 oralig'ida mijozga shoshilinch bo'lmagan xabar yuborilmaydi (FR-15.7)
  await q(`insert into notifications(channel,recipient,template,body,urgent,send_after) values ($1,$2,$3,$4,$5,
    case when $5 then now() else (select case when h>=22 then (date_trunc('day',l)+interval '32 hour') at time zone 'Asia/Tashkent' when h<8 then (date_trunc('day',l)+interval '8 hour') at time zone 'Asia/Tashkent' else now() end
      from (select now() at time zone 'Asia/Tashkent' l, extract(hour from now() at time zone 'Asia/Tashkent') h) x) end)`, [to.telegram ? 'telegram' : 'sms', recipient, template, body, urgent]);
}
/** Ruxsati bor xodimlarga (telegram yoki SMS). */
export async function notifyStaff(q: Q, perm: Permission, template: string, vars: Row) {
  for (const u of await q("select u.phone,u.telegram_id from users u join roles r on r.id=u.role_id where u.status='active' and $1=any(r.permissions)", [perm])) await notify(q, { phone: u.phone, telegram: u.telegram_id }, template, vars, true);
}
export async function currentRate(q: Q): Promise<string> {
  const mode = await setting(q, 'rate_source', 'cbu');
  const [r] = await q('select rate from exchange_rates where date<=current_date order by (source=$1) desc, date desc limit 1', [mode]);
  if (!r) throw bad('Dollar kursi kiritilmagan', 'NO_RATE'); return r.rate;
}
export async function requestApproval(q: Q, kind: string, title: string, payload: Row, amount: string | null, by: string | null) {
  const [a] = await q('insert into approvals(kind,title,payload,amount,requested_by) values ($1,$2,$3,$4,$5) returning id', [kind, title, JSON.stringify(payload), amount, by]);
  await emit(q, 'approval', { id: a!.id }); await notifyStaff(q, 'approvals.decide', 'approval_new', { title }); return a!.id as string;
}
export const sumBy = <T>(rows: T[], fn: (r: T) => Decimal.Value) => rows.reduce<Decimal>((s, r) => s.plus(fn(r)), new Decimal(0));
