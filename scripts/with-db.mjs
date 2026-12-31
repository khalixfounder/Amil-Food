import { spawn } from 'node:child_process';
import { startPg } from './pg.mjs';
const args = process.argv.slice(2); const test = args.includes('test'); const pg = startPg(test ? 'amil_test' : 'amil');
const c = spawn(args[0], args.slice(1), { stdio: 'inherit', env: { ...process.env, DATABASE_URL: pg.url, ...(test ? { NODE_ENV: 'test' } : {}) } }); c.on('exit', (code) => { pg.stop(); process.exit(code ?? 1); });
