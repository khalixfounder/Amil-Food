import { Db, emit, notify, notifyStaff, setting, audit, type Q } from './core.ts';
import { cancelOrder, orderFull } from './sales.service.ts';
import { sweepExpired } from './stock.service.ts';
import { pumpFiscal, syncInvoices } from './tax.service.ts';
import { num } from '@amil/shared';
import { backupIfDue } from './backup.ts';

const log = (what: string, e: unknown) => console.error(`[worker] ${what}:`, e instanceof Error ? e.message : e);
export async function pullCbuRate(db: Db) {
  try { const r = await fetch('https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/', { signal: AbortSignal.timeout(10000) }); const [x] = (await r.json()) as { Rate: string }[]; const rate = Number(x?.Rate); if (!(rate > 1000 && rate < 1e6)) throw new Error('kurs formati kutilgandek emas');
    await db.tx(async (q) => { const [p] = await q("select rate from exchange_rates where source='cbu' and date<current_date order by date desc limit 1"); const [n] = await q("insert into exchange_rates(date,source,rate) values (current_date,'cbu',$1) on conflict (date,source) do update set rate=$1 returning (xmax=0) fresh", [rate]); const lim = await setting(q, 'rate_alert_pct', 2); if (n!.fresh && p && Math.abs(rate / Number(p.rate) - 1) * 100 >= lim) await notifyStaff(q, 'prices.write', 'rate_changed', { from: num(p.rate, 0), to: num(rate, 0) }); await emit(q, 'rate', { public: true }); }); return rate;
  } catch (e) { log('Markaziy bank kursi olinmadi', e); return null; }
}
export async function expireReservations(q: Q) { const rows = await q("select id from orders where status='new' and reserve_until<now() for update skip locked limit 50"); for (const o of rows) await cancelOrder(q, o.id, 'Band qilish muddati tugadi', null); return rows.length; }
/** 10 daqiqa javobsiz buyurtma barcha menejerlarga, 30 daqiqadan keyin Rahbarga boradi (FR-8.2). */
export async function escalate(q: Q) {
  for (const o of await q("update orders set escalated=1 where status='new' and channel in ('site','bot') and escalated=0 and created_at<now()-interval '10 minutes' returning no")) await notifyStaff(q, 'orders.write', 'order_waiting', { no: o.no, min: 10 });
  for (const o of await q("update orders set escalated=2 where status='new' and channel in ('site','bot') and escalated=1 and created_at<now()-interval '30 minutes' returning no")) await notifyStaff(q, 'approvals.decide', 'order_waiting', { no: o.no, min: 30 });
}
async function deliver(n: any) {
  if (n.channel === 'telegram' && process.env.TELEGRAM_BOT_TOKEN) { const r = await fetch(`${process.env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: n.recipient, text: n.body }), signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`Telegram ${r.status}`); return 'sent'; }
  if (n.channel === 'sms' && process.env.ESKIZ_TOKEN) { const f = new URLSearchParams({ mobile_phone: n.recipient.replace(/\D/g, ''), message: n.body, from: process.env.ESKIZ_FROM ?? '4546' }); const r = await fetch('https://notify.eskiz.uz/api/message/sms/send', { method: 'POST', headers: { authorization: `Bearer ${process.env.ESKIZ_TOKEN}` }, body: f, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`Eskiz ${r.status}`); return 'sent'; }
  return 'logged'; // provayder ulanmagan: xabar jurnalda qoladi
}
export async function flushNotifications(db: Db) {
  for (const n of await db.q("select * from notifications where status='queued' and send_after<=now() order by urgent desc,id limit 20")) { try { await db.q('update notifications set status=$2,attempts=attempts+1,sent_at=now(),error=null where id=$1', [n.id, await deliver(n)]); } catch (e: any) { await db.q("update notifications set attempts=attempts+1,error=$2,status=case when attempts>=2 then 'failed' else 'queued' end,send_after=now()+interval '1 minute'*(attempts+1) where id=$1", [n.id, String(e.message).slice(0, 200)]); } }
}
export async function daily(q: Q) {
  const lim = await setting(q, 'debt_days', { remind: 3, block: 7, problem: 30 });
  for (const s of await q("select distinct b.product_id,s.warehouse_id from batches b join batch_stock s on s.batch_id=b.id where b.expires_at<=current_date and s.qty>s.quarantine")) await sweepExpired(q, s.product_id, s.warehouse_id);
  for (const d of await q("select c.id,i.due_date,sum(i.amount-i.paid) v,i.currency from invoices i join companies c on c.id=i.company_id where i.kind='receivable' and i.status='open' and (i.due_date=current_date+$1::int or i.due_date=current_date-1) group by c.id,i.due_date,i.currency", [lim.remind])) for (const t of await q("select phone,telegram_id,lang from contacts where company_id=$1 and active and role<>'buyer'", [d.id])) await notify(q, { phone: t.phone, telegram: t.telegram_id, lang: t.lang }, 'debt_reminder', { debt: num(d.v, 0), date: d.due_date.split('-').reverse().join('.') });
  for (const p of await q("update promises p set status='broken' from companies c where c.id=p.company_id and p.status='open' and p.date<current_date returning p.id,c.name,c.manager_id")) await q("insert into tasks(title,assignee,kind,ref) values ($1,$2,'promise_broken',$3)", [`${p.name}: va’da qilingan to‘lov tushmadi, qo‘ng‘iroq qiling`, p.manager_id, `promise:${p.id}`]);
  for (const b of await q("select b.code,p.name->>'uz' name,b.expires_at-current_date days from batches b join products p on p.id=b.product_id where b.expires_at-current_date in (90,60,30) and exists(select 1 from batch_stock s where s.batch_id=b.id and s.qty>0)")) await notifyStaff(q, 'approvals.decide', 'batch_expiring', b);
}
async function evening(q: Q) { const [s] = await q(`select coalesce(sum((l.qty-l.returned_qty)*i.price),0) r,coalesce(sum((l.qty-l.returned_qty)*(i.price-l.unit_cost)),0) g from sale_lots l join order_items i on i.id=l.order_item_id where (l.at at time zone 'Asia/Tashkent')::date=(now() at time zone 'Asia/Tashkent')::date`); const [d] = await q("select coalesce(sum(case when currency='USD' then (amount-paid)*rate else amount-paid end),0) v from invoices where kind='receivable' and status='open'"); await notifyStaff(q, 'approvals.decide', 'daily_report', { sales: num(s!.r, 0), profit: num(s!.g, 0), debt: num(d!.v, 0) }); }
/** Bir kunda bir marta: bir nechta server ishlasa ham takrorlanmaydi. */
async function once(db: Db, key: string, fn: (q: Q) => Promise<unknown>) { await db.tx(async (q) => { const [r] = await q("insert into settings(key,value) values ($1,to_jsonb((now() at time zone 'Asia/Tashkent')::date::text)) on conflict (key) do update set value=excluded.value where settings.value<>excluded.value returning key", [`job:${key}`]); if (r) await fn(q); }); }
export function startWorker(db: Db) {
  let busy = false; const tick = async () => { if (busy) return; busy = true; try {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tashkent' }).format(new Date()));
    for (const [n, f] of [['band', () => db.tx(expireReservations)], ['javobsiz buyurtma', () => db.tx(escalate)], ['xabarlar', () => flushNotifications(db)], ['fiskal chek', () => pumpFiscal(db)], ['hisob-faktura holati', () => syncInvoices(db)], ['kunlik', async () => { if (h >= 8) await once(db, 'daily', daily); }], ['kechki hisobot', async () => { if (h >= 21) await once(db, 'evening', evening); }], ['zaxira nusxa', backupIfDue]] as [string, () => Promise<unknown>][]) await f().catch((e) => log(n, e)); } finally { busy = false; } };
  void pullCbuRate(db); void tick(); const a = setInterval(tick, 15000); const b = setInterval(() => void pullCbuRate(db), 6 * 36e5); return () => { clearInterval(a); clearInterval(b); };
}
export { audit, orderFull };
