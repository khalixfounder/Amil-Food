import 'reflect-metadata';
import { Module, Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { WebSocketServer, WebSocket } from 'ws';
import pg from 'pg';
import { Db, AccessGuard, staffBy } from './core.ts';
import { AuthController } from './auth.controller.ts';
import { ShopController } from './shop.controller.ts';
import { OrdersController, PosController, StockController, PurchasesController, TripsController } from './work.controller.ts';
import { FinanceController } from './finance.controller.ts';
import { AdminController } from './admin.controller.ts';
import { TaxController, OneCController } from './tax.controller.ts';

@Catch() class Errors implements ExceptionFilter {
  catch(e: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse(); if (res.headersSent) return res.end();
    if (e instanceof HttpException) { const b: any = e.getResponse(); return res.status(e.getStatus()).json(typeof b === 'object' && b.code ? b : { code: 'ERROR', message: e.getStatus() === 404 ? 'Bunday manzil yo‘q' : e.message }); }
    if (e?.code === '23505') return res.status(409).json({ code: 'DUPLICATE', message: 'Bunday yozuv allaqachon bor' }); if (['22P02', '23503', '22003', '22008'].includes(e?.code)) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Ma’lumot noto‘g‘ri' }); if (e?.type === 'entity.too.large') return res.status(413).json({ code: 'TOO_LARGE', message: 'Fayl juda katta' }); if (e?.type === 'entity.parse.failed') return res.status(400).json({ code: 'BAD_JSON', message: 'So‘rov formati noto‘g‘ri' });
    console.error('[api]', e); res.status(500).json({ code: 'INTERNAL', message: 'Serverda xato. Qayta urinib ko‘ring' });
  }
}
// Buyurtmalar kontrolleri mijoz yo'llaridan alohida (/staff/orders)
@Module({ controllers: [AuthController, ShopController, OrdersController, PosController, StockController, PurchasesController, TripsController, FinanceController, AdminController, TaxController, OneCController], providers: [Db, AccessGuard, Reflector] }) export class AppModule {}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'], bodyParser: false }); app.set('trust proxy', 1); app.disable('x-powered-by'); app.useBodyParser('json', { limit: '600kb' }); app.useBodyParser('raw', { type: (r: any) => /^\/api\/(1c_exchange|tax\/1c\/upload)\b/.test(r.url), limit: '12mb' }); app.use(cookieParser()); // 1C fayllari xom holda keladi
  const allowed = new Set([process.env.SITE_URL ?? 'http://localhost:4200']);
  app.use((req: any, res: any, next: () => void) => { res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('cache-control', 'no-store'); const o = req.headers.origin; if (o && !['GET', 'HEAD'].includes(req.method) && !allowed.has(o) && process.env.NODE_ENV === 'production') return res.status(403).json({ code: 'ORIGIN', message: 'So‘rov manbasi noto‘g‘ri' }); next(); });
  app.setGlobalPrefix('api'); app.useGlobalFilters(new Errors()); app.enableShutdownHooks(); return app;
}
/** Real vaqt: Postgres NOTIFY → WebSocket. Ochiq hodisalar hammaga, qolgani faqat xodimlarga. */
export async function realtime(server: any, db: Db) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 }); const staff = new WeakSet<WebSocket>();
  wss.on('connection', async (ws, req) => { ws.on('error', () => {}); const t = /(?:^|;\s*)af_staff=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]; if (t && (await staffBy(db.q, decodeURIComponent(t)).catch(() => null))) staff.add(ws); if (ws.readyState === ws.OPEN) ws.send('{"type":"ready"}'); });
  let stop = false; let client: pg.Client | null = null; const listen = async () => { if (stop) return; const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); client = c; c.on('error', () => { void c.end().catch(() => {}); if (!stop) setTimeout(listen, 2000); }); c.on('notification', (m) => { const e = JSON.parse(m.payload!); for (const ws of wss.clients) if (ws.readyState === ws.OPEN && (e.public || staff.has(ws))) ws.send(m.payload!); }); try { await c.connect(); await c.query('listen amil'); } catch { if (!stop) setTimeout(listen, 2000); } };
  await listen(); const ping = setInterval(() => wss.clients.forEach((w) => w.ping()), 30000); return () => { stop = true; clearInterval(ping); wss.close(); for (const w of wss.clients) w.terminate(); void client?.end().catch(() => {}); };
}
