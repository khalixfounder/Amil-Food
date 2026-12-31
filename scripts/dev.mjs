// Bitta buyruq bilan hammasi: baza, API (4250), sayt va kabinet (4200)
import { spawn, spawnSync } from 'node:child_process';
import { startPg } from './pg.mjs';
const pg = startPg(); const env = { ...process.env, DATABASE_URL: pg.url }; const run = (w, script) => spawn('npm', ['run', script, '-w', w], { stdio: 'inherit', env, detached: true });
const s = spawnSync('npm', ['run', 'seed', '-w', '@amil/api'], { stdio: 'inherit', env }); if (s.status) { pg.stop(); process.exit(1); }
const kids = [run('@amil/api', 'dev'), run('@amil/web', 'dev')]; let done = false;
const stop = () => { if (done) return; done = true; for (const k of kids) try { process.kill(-k.pid, 'SIGTERM'); } catch {} setTimeout(() => { pg.stop(); process.exit(0); }, 1200); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); for (const k of kids) k.on('exit', (c) => { if (!done && c) { console.error('Jarayon to‘xtadi, hammasi yopilyapti'); stop(); } });
console.log('\n  Sayt    http://localhost:4200\n  Kabinet http://localhost:4200/uz/boshqaruv\n  API     http://localhost:4250/api\n');
