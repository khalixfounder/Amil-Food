import { createApp, realtime } from './app.ts';
import { Db } from './core.ts';
import { migrate } from './migrate.ts';
import { startWorker } from './worker.ts';
import { startBot } from './bot.ts';
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL kerak. Lokal ishga tushirish: npm run dev'); process.exit(1); }
await migrate(); const app = await createApp(); const port = Number(process.env.API_PORT ?? 4250); await app.listen(port, process.env.API_HOST ?? '127.0.0.1');
const stops = [await realtime(app.getHttpServer(), app.get(Db)), startWorker(app.get(Db)), startBot(app.get(Db))]; for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.once(s, () => { stops.forEach((f) => f()); setTimeout(() => process.exit(0), 5000).unref(); }); console.log(`API: http://localhost:${port}/api`);
