import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { D, sumBy, m2, one, type Q, type Row } from './core.ts';
import { num } from '@amil/shared';

/** Solishtirma dalolatnoma: davr boshidagi qoldiq, har hujjat va davr oxiridagi qoldiq. So'mda. */
export async function statement(q: Q, company: string, from: string, to: string) {
  const c = await one(q, 'select name,inn,address from companies where id=$1', [company]);
  const src = `select created_at at,no,'Hisob' what,(case when currency='USD' then amount*rate else amount end)::numeric(18,2) debit,0::numeric credit from invoices where company_id=$1 and kind='receivable'
    union all select created_at,no,case kind when 'return' then 'Qaytarish' when 'refund' then 'Pul qaytarildi' when 'change' then 'Qaytim' when 'storno' then 'To‘lov bekor qilindi' else 'To‘lov' end,case when direction='out' then amount_uzs else 0 end,case when direction='in' then amount_uzs else 0 end from payments where company_id=$1
    union all select a.created_at,'—',case when a.payment_id is null then coalesce(a.note,'Hisobdan chiqarildi') else 'Kurs farqi' end,case when a.payment_id is null then 0 else a.fx_diff end,case when a.payment_id is null then a.amount_uzs else 0 end from payment_allocations a join invoices i on i.id=a.invoice_id where i.company_id=$1 and i.kind='receivable' and (a.payment_id is null or a.fx_diff<>0)`;
  const [o] = await q(`select coalesce(sum(debit-credit),0) v from (${src}) x where (at at time zone 'Asia/Tashkent')::date<$2`, [company, from]);
  const rows = await q(`select * from (${src}) x where (at at time zone 'Asia/Tashkent')::date between $2 and $3 order by at`, [company, from, to]); let bal = D(o!.v);
  const lines = rows.map((r) => ({ ...r, balance: m2((bal = bal.plus(r.debit).minus(r.credit))) }) as Row); return { company: c, from, to, opening: m2(o!.v), lines, closing: m2(bal), debit: m2(sumBy(rows, (r) => r.debit)), credit: m2(sumBy(rows, (r) => r.credit)) };
}
const FONT = [process.env.PDF_FONT, '/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf'].find((f) => f && existsSync(f));
void createRequire;
export function statementPdf(s: Awaited<ReturnType<typeof statement>>) {
  const d = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'Solishtirma dalolatnoma' } }); if (FONT) d.font(FONT); const W = 499; const day = (x: string) => x.split('-').reverse().join('.');
  d.fillColor('#04512E').fontSize(18).text('Solishtirma dalolatnoma'); d.moveDown(0.4).fillColor('#10261B').fontSize(10).text(`Amil Food va ${s.company.name}${s.company.inn ? `, STIR ${s.company.inn}` : ''}`).text(`Davr: ${day(s.from)} dan ${day(s.to)} gacha. Summalar so‘mda.`).moveDown();
  const cols = [70, 95, 124, 70, 70, 70]; const row = (c: string[], head = false) => { if (d.y > 760) d.addPage(); const y = d.y; let x = 48; d.fontSize(8.5).fillColor(head ? '#4c5a53' : '#10261B'); c.forEach((t, i) => { d.text(t, x, y, { width: cols[i]! - 6, align: i > 2 ? 'right' : 'left', lineBreak: false }); x += cols[i]!; }); d.moveTo(48, y + 14).lineTo(48 + W, y + 14).lineWidth(0.5).stroke('#DDD8CB'); d.x = 48; d.y = y + 19; };
  row(['Sana', 'Hujjat', 'Mazmuni', 'Debet', 'Kredit', 'Qoldiq'], true); row(['', '', 'Davr boshidagi qoldiq', '', '', num(s.opening)]);
  for (const l of s.lines) row([new Date(l.at).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' }), l.no, l.what, num(l.debit), num(l.credit), num(l.balance)]);
  row(['', '', 'Jami', num(s.debit), num(s.credit), num(s.closing)]); d.moveDown().fontSize(11).text(Number(s.closing) >= 0 ? `Davr oxirida ${s.company.name} qarzi: ${num(s.closing)} so‘m` : `Davr oxirida mijoz avansi: ${num(-Number(s.closing))} so‘m`, 48);
  d.moveDown(3).fontSize(10).text('Amil Food  ______________________', 48).moveDown(1.5).text(`${s.company.name}  ______________________`); d.end(); return d;
}
