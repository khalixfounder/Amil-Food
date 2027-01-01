'use client';
import { useState, type ReactNode } from 'react';
import { useSite } from '../ctx';
import { Icon } from '../icons';
import { tgName } from '@/lib/i18n';
import { Fiscal, FiscalPrint } from './tax-parts';
import { day, num, usePanel, type Row } from './kit';
import { useWords } from './orders';

const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
/** Chek raqami Code 128 shtrix-kodda: qaytarishda skaner bilan chek darrov topiladi. */
function Barcode({ v }: { v: string }) {
  const c = [...v].map((x) => x.charCodeAt(0) - 32); const all = [104, ...c, c.reduce((a, x, i) => a + x * (i + 1), 104) % 103, 106]; let x = 10; const bars: [number, number][] = []; for (const k of all) [...C128[k]!].forEach((w, i) => { if (i % 2 === 0) bars.push([x, +w]); x += +w; });
  return <svg className="rc-b" viewBox={`0 0 ${x + 10} 44`} preserveAspectRatio="none" role="img" aria-label={v}>{bars.map(([a, w]) => <rect key={a} x={a} width={w} height={44} />)}</svg>;
}
/** Do'kon cheki: ekranda qog'ozdek ko'rinadi, 80 mm printerda ham shu chiqadi. */
export function Paper({ r, fiscal }: { r: Row; fiscal: Row[] }) {
  const { t, n, lang } = usePanel(); const w = useWords(); const { config } = useSite(); const som = t('so‘m', 'сум'); const paid = r.payments.filter((p: Row) => p.direction === 'in' && p.kind !== 'return'); const change = r.payments.filter((p: Row) => p.kind === 'change').reduce((a: number, p: Row) => a + Number(p.amount), 0) || Number(r.change ?? 0); const saved = Number(r.discount) + r.items.reduce((a: number, x: Row) => a + Math.max(0, Number(x.list_price) - Number(x.price)) * Number(x.qty), 0);
  const L = ({ a, b, c }: { a: ReactNode; b: ReactNode; c?: string }) => <div className={`rc-r ${c ?? ''}`}><span>{a}</span><span>{b}</span></div>;
  return <article className="rc" data-off={r.status === 'cancelled'} aria-label={t('Chek', 'Чек')}>{r.status === 'cancelled' && <strong className="rc-v">{t('BEKOR QILINGAN', 'АННУЛИРОВАН')}</strong>}<img src="/logo.svg" alt="Amil Food" width={476} height={242} /><p>{config.address[lang]}<br />{[config.phone, config.phone2].filter(Boolean).map((p) => <span key={p}>{p}<br /></span>)}</p>
    <hr /><L a={`${t('Chek', 'Чек')} ${r.no}`} b={day(r.created_at, true)} />{r.manager && <L a={t('Kassir', 'Кассир')} b={r.manager} />}{r.company && <L a={t('Mijoz', 'Клиент')} b={r.company} />}
    <hr /><ol>{r.items.map((x: Row, i: number) => <li key={x.id}><b>{i + 1}. {n(x.name)}</b><L a={`${num(x.unit_qty)} ${w.unit(x.unit)}${x.unit === 'kg' ? '' : ` (${num(x.qty)} ${t('kg', 'кг')})`} × ${num(x.price)}`} b={num(x.total)} />{Number(x.returned_qty) > 0 && r.status !== 'cancelled' && <L c="rc-x" a={`${t('Qaytarildi', 'Возврат')} ${num(x.returned_qty)} ${t('kg', 'кг')}`} b={`−${num(Number(x.returned_qty) * Number(x.price))}`} />}</li>)}</ol>
    <hr className="two-l" /><L c="rc-t" a={t('JAMI', 'ИТОГО')} b={`${num(r.total)} ${som}`} /><hr className="two-l" />{paid.map((p: Row) => <L key={p.no} a={w.pay(p.method)} b={`${num(p.amount)} ${p.currency === 'USD' ? '$' : som}`} />)}{r.payment_method === 'credit' && <L a={t('Nasiya, to‘lov sanasi', 'В долг, срок оплаты')} b={day(r.due_date)} />}{change > 0 && <L a={t('Qaytim', 'Сдача')} b={`${num(change)} ${som}`} />}{saved >= 1 && <L c="rc-s" a={t('Siz tejadingiz', 'Вы сэкономили')} b={`${num(saved)} ${som}`} />}
    {fiscal.map((x) => <FiscalPrint key={x.id} r={x} />)}<h3>{t('Xaridingiz uchun rahmat!', 'Спасибо за покупку!')}</h3><p>{t('Yana kutib qolamiz', 'Ждём вас снова')}<br />Telegram: {tgName(config.telegram)}</p><Barcode v={r.no} /><p className="rc-n">{r.no}</p></article>;
}
/** Chek qog'ozi fonda va fiskal holati bilan. */
export function Bill({ r }: { r: Row }) {
  const fs = ((r.fiscal ?? []) as Row[]).filter((x) => x.status !== 'cancelled'); const [fr, setFr] = useState<Row>({});
  return <><div className="rc-w"><Paper r={r} fiscal={fs.map((x) => fr[x.id] ?? x)} /></div>{fs.map((x) => <Fiscal key={x.id} f={x} changed={(v) => setFr((o) => ({ ...o, [v.id]: v }))} />)}</>;
}
/** Chek matni mijozning Telegramida tayyor turadi, yuborishni odam o'zi bosadi. Telefoni ma'lum bo'lsa o'sha chat ochiladi, bo'lmasa kimga yuborish tanlanadi. */
export function ToTelegram({ r }: { r: Row }) {
  const { t, n } = usePanel(); const w = useWords(); const { config } = useSite(); const som = t('so‘m', 'сум'); const paid = r.payments.filter((p: Row) => p.direction === 'in' && p.kind !== 'return');
  const text = ['AMIL FOOD', `${t('Chek', 'Чек')} ${r.no}, ${day(r.created_at, true)}`, '', ...r.items.map((x: Row, i: number) => `${i + 1}. ${n(x.name)}: ${num(x.unit_qty)} ${w.unit(x.unit)}${x.unit === 'kg' ? '' : ` (${num(x.qty)} ${t('kg', 'кг')})`} × ${num(x.price)} = ${num(x.total)} ${som}`), '', `${t('JAMI', 'ИТОГО')}: ${num(r.total)} ${som}`, ...paid.map((p: Row) => `${w.pay(p.method)}: ${num(p.amount)} ${p.currency === 'USD' ? '$' : som}`), ...(r.payment_method === 'credit' ? [`${t('Nasiya, to‘lov sanasi', 'В долг, срок оплаты')}: ${day(r.due_date)}`] : []), '', t('Xaridingiz uchun rahmat!', 'Спасибо за покупку!'), config.phone].join('\n').slice(0, 4000);
  const phone = String(r.contact_phone ?? r.company_phone ?? '').replace(/\D/g, ''); const q = encodeURIComponent(text);
  return <a className="btn ghost" target="_blank" rel="noopener" href={phone ? `https://t.me/+${phone}?text=${q}` : `https://t.me/share/url?url=${encodeURIComponent(config.telegram)}&text=${q}`}><Icon n="send" size={18} />Telegram</a>;
}
