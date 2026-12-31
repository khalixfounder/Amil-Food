import { Body, Controller, Get, Inject, Post, Req, Res, Param } from '@nestjs/common';
import type { Request, Response } from 'express';
import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';
import { Db, Fail, StaffOnly, Me, parse, zPhone, zPass, zId, sha, token, code6, notify, bad, denied, conflict, audit, one, type Q, type Staff } from './core.ts';
import { limit } from './limit.ts';

const PROD = process.env.NODE_ENV === 'production';
const cookie = { httpOnly: true, sameSite: 'lax' as const, secure: PROD, path: '/' };
const DUMMY = await hash('amil-dummy-password');
/** Haqiqiy SMS provayder ulanmagan sinov muhitida kod javobda qaytadi. Productionda hech qachon. */
const devCode = (c: string) => (!PROD && !process.env.ESKIZ_TOKEN ? { devCode: c } : {});

async function sendCode(q: Q, purpose: string, phone: string, telegram?: string | null) {
  const [n] = await q("select count(*)::int n from otp_codes where phone=$1 and created_at>now()-interval '10 minutes'", [phone]);
  if (n!.n >= 5) throw new Fail(429, 'TOO_MANY', 'Kod ko‘p so‘raldi, 10 daqiqadan keyin urinib ko‘ring');
  const c = code6(); const [r] = await q("insert into otp_codes(purpose,phone,code_hash,expires_at) values ($1,$2,$3,now()+interval '5 minutes') returning id", [purpose, phone, sha(c + phone)]);
  await notify(q, { phone, telegram }, 'otp', { code: c }, true); return { challenge: r!.id as string, ...devCode(c) };
}
async function checkCode(db: Db, purpose: string, id: string, code: string): Promise<string> {
  // Urinishlar hisobi alohida yoziladi: xato bo'lsa ham rollback bo'lmasin
  const [r] = await db.q('update otp_codes set attempts=attempts+1 where id=$1 and purpose=$2 and not used and expires_at>now() and attempts<5 returning *', [id, purpose]);
  if (!r) throw bad('Kod eskirgan, yangisini so‘rang', 'CODE_EXPIRED'); if (r.code_hash !== sha(code + r.phone)) throw bad('Kod noto‘g‘ri', 'CODE_WRONG');
  const [u] = await db.q('update otp_codes set used=true where id=$1 and not used returning id', [id]); if (!u) throw bad('Kod ishlatilgan', 'CODE_EXPIRED'); return r.phone;
}
async function open(q: Q, res: Response, id: string) { const t = token(); await q("insert into sessions(token_hash,kind,user_id,expires_at) values ($1,'staff',$2,now()+interval '1 day')", [sha(t), id]); res.cookie('af_staff', t, { ...cookie, maxAge: 864e5 }); }
@Controller('auth')
export class AuthController {
  constructor(@Inject(Db) private db: Db) {}
  @Post('staff/login') async login(@Body() b: unknown, @Req() req: Request) {
    limit(req, 'login', 20); const { phone, password } = parse(z.object({ phone: zPhone, password: z.string().max(200) }), b);
    const [u] = await this.db.q('select * from users where phone=$1', [phone]);
    if (u?.locked_until && new Date(u.locked_until) > new Date()) throw new Fail(423, 'LOCKED', '5 marta xato kiritildi. 15 daqiqadan keyin urinib ko‘ring');
    const ok = await verify(u?.password_hash ?? DUMMY, password).catch(() => false);
    if (!u || !ok || u.status !== 'active') {
      if (u) await this.db.q("update users set failed_attempts=case when failed_attempts>=4 then 0 else failed_attempts+1 end, locked_until=case when failed_attempts>=4 then now()+interval '15 minutes' else null end where id=$1", [u.id]);
      throw new Fail(401, 'WRONG', 'Telefon yoki parol noto‘g‘ri');
    }
    await this.db.q('update users set failed_attempts=0,locked_until=null where id=$1', [u.id]); return sendCode(this.db.q, 'staff', phone, u.telegram_id);
  }
  @Post('staff/verify') async verify2(@Body() b: unknown, @Res({ passthrough: true }) res: Response) {
    const i = parse(z.object({ challenge: zId, code: z.string() }), b); const phone = await checkCode(this.db, 'staff', i.challenge, i.code);
    const [u] = await this.db.q("select id from users where phone=$1 and status='active'", [phone]); if (!u) throw denied(); await open(this.db.q, res, u.id); await audit(this.db.q, u.id, 'auth.login', 'user', u.id); return { ok: true };
  }
  @Get('staff/me') @StaffOnly() async me(@Me() me: Staff) {
    const [w] = await this.db.q('select name from warehouses where id=$1', [me.warehouse_id]); const mods = await this.db.q('select key from modules where enabled');
    return { ...me, warehouse: w?.name ?? null, modules: mods.map((m) => m.key) };
  }
  /** Xodim o'z ismi, kirish telefoni va parolini almashtiradi: joriy parol shart, boshqa qurilmalar tizimdan chiqariladi. */
  @Post('staff/profile') @StaffOnly() async profile(@Me() me: Staff, @Body() b: unknown, @Req() req: Request) {
    limit(req, 'login', 20); const i = parse(z.object({ name: z.string().trim().min(2).max(120), phone: zPhone, current: z.string().max(200), password: zPass.optional() }), b);
    const [u] = await this.db.q('select name,phone,password_hash from users where id=$1', [me.id]); if (!(await verify(u!.password_hash, i.current).catch(() => false))) throw bad('Hozirgi parol noto‘g‘ri', 'WRONG_PASSWORD');
    if ((await this.db.q('select 1 from users where phone=$1 and id<>$2', [i.phone, me.id]))[0]) throw conflict('Bu telefon boshqa xodimga ulangan'); const h = i.password ? await hash(i.password) : null;
    await this.db.tx(async (q) => { await q('update users set name=$2,phone=$3,password_hash=coalesce($4,password_hash) where id=$1', [me.id, i.name, i.phone, h]); if (h) await q('delete from sessions where user_id=$1 and token_hash<>$2', [me.id, sha(req.cookies.af_staff)]); await audit(q, me.id, 'user.self', 'user', me.id, { name: u!.name, phone: u!.phone }, { name: i.name, phone: i.phone, password: !!h }); }); return { ok: true };
  }
  @Get('invite/:t') async invite(@Param('t') t: string) { return one(this.db.q, "select name,phone from users where invite_hash=$1 and invite_expires>now() and status='invited'", [sha(t)], 'Taklif havolasi eskirgan. Rahbardan yangisini so‘rang'); }
  @Post('invite/:t') async accept(@Param('t') t: string, @Body() b: unknown) {
    const { password } = parse(z.object({ password: zPass }), b); const h = await hash(password);
    await one(this.db.q, "update users set password_hash=$2,status='active',invite_hash=null,invite_expires=null where invite_hash=$1 and invite_expires>now() and status='invited' returning id", [sha(t), h], 'Taklif havolasi eskirgan. Rahbardan yangisini so‘rang'); return { ok: true };
  }
  @Post('logout') async out(@Req() req: Request, @Res({ passthrough: true }) res: Response) { if (req.cookies?.af_staff) await this.db.q('delete from sessions where token_hash=$1', [sha(req.cookies.af_staff)]); res.clearCookie('af_staff', cookie); return { ok: true }; }
}
