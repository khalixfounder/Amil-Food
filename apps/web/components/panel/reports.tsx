'use client';
import { useState } from 'react';
import { REPORT_RU } from '@amil/shared';
import { Icon, type IconName } from '../icons';
import { useLoad } from '@/lib/client';
import { Bar, Empty, F, Seg, Sub, Table, Top, Xls, day, isBoss, iso, num, useErr, usePanel, type Row } from './kit';

const ICO: Record<string, IconName> = { pnl: 'chart', products: 'package', customers: 'users', managers: 'user', deviation: 'percent', slow: 'clock', cashflow: 'wallet', suppliers: 'factory' };
const back = (n: number) => iso(new Date(Date.now() - n * 864e5));
export function Reports() {
  const { t, lang, me, path, go } = usePanel(); const err = useErr(); const ls = useLoad<Row[]>('reports'); const y = new Date(); const P: Record<string, [string, string]> = { month: [iso(new Date(y.getFullYear(), y.getMonth(), 1)), iso()], last: [iso(new Date(y.getFullYear(), y.getMonth() - 1, 1)), iso(new Date(y.getFullYear(), y.getMonth(), 0))], q: [back(89), iso()], year: [back(364), iso()] };
  const [p, setP] = useState('d30'); const [from, setF] = useState(back(29)); const [to, setT] = useState(iso()); const w = (s: string) => (lang === 'uz' ? s : REPORT_RU[s] ?? s); const key = ls.data?.find((x) => x.key === path[0])?.key ?? ls.data?.[0]?.key; const q = `from=${from}&to=${to}&lang=${lang}`; const d = useLoad<Row>(key && from && to && from <= to ? `reports/${key}?${q}` : null); const r = d.data?.key === key ? d.data : null; const name = ls.data?.find((x) => x.key === key)?.name;
  return <><Top t={t('Hisobotlar', 'Отчёты')}>{key && isBoss(me) && <><Xls k={`r_${key}`} span={[from, to]} /><a className="btn ghost" href={`/api/reports/${key}?${q}&format=pdf`}><Icon n="file" size={18} />PDF</a></>}</Top>
    <div className="bar"><Seg v={p} set={(k) => { setP(k); const s = k === 'd30' ? [back(29), iso()] as const : P[k]; if (s) { setF(s[0]); setT(s[1]); } }} label={t('Davr', 'Период')} o={[['d30', t('30 kun', '30 дней')], ['month', t('Shu oy', 'Этот месяц')], ['last', t('O‘tgan oy', 'Прошлый месяц')], ['q', t('90 kun', '90 дней')], ['year', t('1 yil', '1 год')], ['own', t('Boshqa', 'Другой')]]} />{p === 'own' ? <div className="row dates"><F l={t('Boshlanishi', 'С')}><input type="date" value={from} max={to} onChange={(e) => setF(e.target.value)} /></F><F l={t('Tugashi', 'По')}><input type="date" value={to} min={from} onChange={(e) => setT(e.target.value)} /></F></div> : <span className="hint">{day(from)} – {day(to)}</span>}</div>
    {!ls.data || !key ? <div className="p-sk" /> : <Sub v={key as string} set={(k) => go(`hisobotlar/${k}`)} o={ls.data.map((x) => [x.key, w(x.name), ICO[x.key]] as [string, string, IconName])} label={t('Hisobot turi', 'Вид отчёта')}>
      {d.error ? <Empty n="warn" t={err(d.error)} /> : !r ? <div className="p-sk" /> : key === 'pnl' ? <Pnl rows={r.rows} w={w} /> : <Rep r={r} w={w} name={w(name)} />}</Sub>}</>;
}
/** Foyda va zarar: daftardagidek yuqoridan pastga, yakuni ajratib ko'rsatiladi. */
function Pnl({ rows, w }: { rows: Row[]; w: (s: string) => string }) {
  const { sum, t } = usePanel(); const strong = new Set([1, 3, 9]); const net = rows.find((x) => x.n === 9); const rev = Number(rows.find((x) => x.n === 1)?.v ?? 0); if (!rev && !Number(net?.v)) return <Empty n="chart" t={t('Bu davrda savdo bo‘lmagan', 'За этот период продаж не было')} />;
  return <section className="pnl"><header data-c={Number(net?.v) < 0 ? 'bad' : undefined}><small>{w(net?.what ?? '')}</small><p>{sum(net?.v)}</p>{rev > 0 && <span>{t(`Savdoning ${num((Number(net?.v) / rev) * 100, 1)} foizi`, `${num((Number(net?.v) / rev) * 100, 1)} % от продаж`)}</span>}</header><dl>{rows.filter((x) => x.n !== 9 && (strong.has(x.n) || Number(x.v))).map((x) => <div key={x.n} data-b={strong.has(x.n)}><dt>{w(x.what)}</dt><dd className={strong.has(x.n) && Number(x.v) < 0 ? 'bad' : undefined}>{sum(x.v)}</dd></div>)}</dl></section>;
}
/** Jadvalda birinchi pul ustuni yonida ustuncha chiqadi: kattasi bir qarashda ko'rinadi. */
function Rep({ r, w, name }: { r: Row; w: (s: string) => string; name: string }) {
  const { t, sum } = usePanel(); const main = r.columns.find((c: Row) => c.type === 'money' && c.key === 'r') ?? r.columns.find((c: Row) => c.type === 'money') ?? r.columns.find((c: Row) => c.type === 'num'); const max = Math.max(1, ...r.rows.map((x: Row) => Math.abs(Number(x[main?.key] ?? 0)))); const total = main?.type === 'money' && r.key !== 'cashflow' ? r.rows.reduce((a: number, x: Row) => a + Number(x[main.key] ?? 0), 0) : null;
  const head = (c: Row) => w(c.name) + (c.type === 'money' && r.key !== 'cashflow' ? t(', so‘m', ', сум') : '');
  const cell = (c: Row, v: any) => (v === null || v === undefined || v === '' ? '' : c.type === 'money' ? num(v, 0) : c.type === 'num' ? num(v, 2) : c.type === 'pct' ? `${num(v, 1)} %` : c.type === 'date' ? day(String(v)) : w(String(v)));
  return <><Table rows={r.rows} id={(_, i) => i} empty={<Empty n="chart" t={t('Bu davrda ma’lumot yo‘q', 'За этот период данных нет')} />} cols={r.columns.map((c: Row, i: number) => ({ h: head(c), main: i === 0, r: ['money', 'num', 'pct'].includes(c.type), top: c.key === main?.key, v: (x: Row) => (i === 0 ? <><b>{cell(c, x[c.key])}</b>{main && <Bar v={Math.abs(Number(x[main.key] ?? 0))} max={max} />}</> : <span className={c.type ? 'nw' : undefined}>{cell(c, x[c.key])}{c.key === main?.key && <small className="mob">{head(c)}</small>}</span>) }))} />{total !== null && r.rows.length > 1 && <p className="tot"><span>{name}: {t('jami', 'итого')}, {w(main.name).toLowerCase()}</span><b>{sum(total)}</b></p>}</>;
}
