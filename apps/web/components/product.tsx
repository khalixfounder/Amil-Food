'use client';
import { Phone } from './phone';
import { useState, ViewTransition } from 'react';
import Link from 'next/link';
import { INDUSTRIES, money, num, unitChain, UNIT_LABEL } from '@amil/shared';
import { useSite } from './ctx';
import { Icon } from './icons';
import { fly } from './motion';
import { photo, tel, tr, LEVEL } from '@/lib/i18n';
import { addLine, call, say, toast, useLive } from '@/lib/client';
import type { Availability, Product, ProductFull } from '@/lib/types';

export function Stock({ s }: { s: Availability }) { const { l } = useSite(); const t = { in: l('Omborda bor', 'В наличии', 'In stock'), low: l('Kam qoldi', 'Осталось мало', 'Low stock'), transit: l('Yo‘lda', 'В пути', 'On the way'), order: l('Buyurtma asosida', 'Под заказ', 'To order') }[s]; return <span className="stock" data-s={s}>{t}</span>; }
export function Price({ p, big }: { p: Product; big?: boolean }) {
  const { l, lang, config } = useSite(); if (!p.price) return <span className="price" data-big={big}><a href={`tel:${config.phone.replace(/[^+\d]/g, '')}`}>{l('Narxi so‘rov bo‘yicha', 'Цена по запросу', 'Price on request')}</a></span>;
  const from = config.guestPrice === 'from'; return <span className="price" data-big={big}>{p.list_price !== p.price && <s>{money(p.list_price, lang)}</s>}<b>{money(p.price, lang)}</b><i>/ {l('kg', 'кг', 'kg')}{from && lang === 'uz' ? ' dan' : ''}{from && lang !== 'uz' ? l('', ', от', ', from') : ''}</i></span>;
}
export function Level({ v, name }: { v: number; name: string }) { const { l } = useSite(); return <div className="level"><span>{name}</span><span className="bars" role="img" aria-label={`${name}: ${l(...LEVEL[v]!)}`}>{[1, 2, 3].map((i) => <i key={i} data-on={i <= v} />)}</span><b>{l(...LEVEL[v]!)}</b></div>; }

/** Mahsulot surati: fonsiz qop och yashil maydonda. Katalogdan sahifaga ko'chib o'tadi. */
export const Shot = ({ p, eager }: { p: Pick<Product, 'slug' | 'photo'>; eager?: boolean }) => <span className="shot" data-cut={!p.photo || p.photo.startsWith('/pack/')}><ViewTransition name={`p-${p.slug}`} share="morph" default="none"><img src={photo(p)} alt="" width={800} height={1180} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async" /></ViewTransition></span>;
export const packUnit = (p: Pick<Product, 'swelling'>) => (p.swelling === 'none' ? 'can' : 'bag');

export function Card({ p: raw, eager }: { p: Product; eager?: boolean }) {
  const p = useLive(raw); const { l, lang, href, config } = useSite(); const kg = l('kg', 'кг', 'kg'); const from = config.guestPrice === 'from';
  return <article className="card"><Link href={href(`/mahsulot/${p.slug}`)} className="card-a"><Shot p={p} eager={eager} /><span className="card-k">{tr(p.category_name, lang)}</span><span className="card-t">{tr(p.name, lang)}</span>{p.industries.length > 0 && <span className="card-u">{p.industries.slice(0, 2).map((k) => tr(INDUSTRIES[k], lang)).join(', ')}</span>}</Link>
    <dl>{p.price ? <><div><dt>1 {kg}</dt><dd>{p.list_price !== p.price && <s>{money(p.list_price, lang)} </s>}{from && lang !== 'uz' ? l('', 'от ', 'from ') : ''}{money(p.price, lang)}{from && lang === 'uz' ? ' dan' : ''}</dd></div><div><dt>1 {tr(UNIT_LABEL[packUnit(p)], lang)}, {num(p.bag_kg)} {kg}</dt><dd>{money(Number(p.price) * Number(p.bag_kg), lang)}</dd></div></> : <div><dt>{l('Narxi', 'Цена', 'Price')}</dt><dd>{l('So‘rov bo‘yicha', 'По запросу', 'On request')}</dd></div>}</dl>
    <div className="card-f"><Stock s={p.stock} /><QuickAdd p={p} /></div></article>;
}
export function QuickAdd({ p, label }: { p: Product; label?: string }) {
  const { l, lang, href } = useSite(); const unit = packUnit(p); const [done, set] = useState(false); const name = tr(p.name, lang), u = tr(UNIT_LABEL[unit], lang); const qty = Math.max(1, Math.ceil(Number(p.min_order) / Number(p.bag_kg)));
  if (!p.price) return <Link className="btn leaf sm" href={href(`/namuna?p=${p.slug}`)}>{l('Narx so‘rash', 'Узнать цену', 'Ask for a price')}</Link>;
  return <button className="btn leaf sm" onClick={(e) => { fly(e.currentTarget); addLine({ id: p.id, slug: p.slug, unit, qty, price: p.price }); set(true); setTimeout(() => set(false), 1400); toast(l(`${name}: ${qty} ${u} savatga qo‘shildi`, `${name}: ${qty} ${u} в корзине`, `${name}: ${qty} ${u} added`), { href: href('/savat'), link: l('Savatni ochish', 'Открыть корзину', 'Open cart') }); }}>{label ?? l('Savatga', 'В корзину', 'Add to cart')}<Icon n={done ? 'check' : 'cart'} size={18} /></button>;
}
export function Qty({ v, set, label }: { v: number; set: (n: number) => void; label: string }) { const { l } = useSite(); const c = (n: number) => set(Math.min(9999, Math.max(1, Math.round(n) || 1))); return <div className="qty"><button type="button" onClick={() => c(v - 1)} disabled={v <= 1} aria-label={l('Kamaytirish', 'Меньше', 'Decrease')}><Icon n="minus" size={18} /></button><input inputMode="numeric" value={v} aria-label={label} onChange={(e) => c(Number(e.target.value.replace(/\D/g, '')))} onFocus={(e) => e.target.select()} /><button type="button" onClick={() => c(v + 1)} aria-label={l('Ko‘paytirish', 'Больше', 'Increase')}><Icon n="plus" size={18} /></button></div>; }

export function Buy({ p: raw }: { p: ProductFull }) {
  const p = useLive(raw); const { l, lang, href, config } = useSite(); const [unit, setUnit] = useState(p.units.find((u) => Number(u.factor) >= Number(p.min_order))?.unit ?? p.units[0]?.unit ?? 'bag'); const u = p.units.find((x) => x.unit === unit); const [qty, setQty] = useState(1); const f = Number(u?.factor ?? 1); const kg = qty * f; const [done, set] = useState(false);
  const price = Number(p.price); const min = Number(p.min_order);
  return <div className="buy"><div className="buy-h"><Price p={p} big /><Stock s={p.stock} /></div>
    {p.stock === 'transit' && p.eta && <p className="hint">{l('Omborga kelishi kutilmoqda', 'Ожидается на складе', 'Expected at the warehouse')}: {p.eta.slice(0, 10).split('-').reverse().join('.')}</p>}
    {p.price && u ? <><fieldset className="seg"><legend>{l('O‘lchov birligi', 'Единица', 'Unit')}</legend>{p.units.map((x) => <label key={x.unit}><input type="radio" name="unit" checked={x.unit === unit} onChange={() => setUnit(x.unit)} /><span>{tr(UNIT_LABEL[x.unit], lang) || x.unit}<small>{num(x.factor)} {l('kg', 'кг', 'kg')}</small></span></label>)}</fieldset>
      <div className="buy-q"><Qty v={qty} set={setQty} label={l('Soni', 'Количество', 'Quantity')} /><p><b>{money(price * kg, lang)}</b><span>{unitChain(qty, unit, f, lang)}</span></p></div>
      {kg < min && <p className="err">{l(`Eng kam buyurtma ${num(min)} kg`, `Минимальный заказ ${num(min)} кг`, `Minimum order is ${num(min)} kg`)}</p>}
      <button className="btn wide" disabled={kg < min} data-done={done} onClick={(e) => { fly(e.currentTarget); addLine({ id: p.id, slug: p.slug, unit, qty, price: p.price }); set(true); setTimeout(() => set(false), 1400); toast(l(`${unitChain(qty, unit, f, lang).split(' = ')[0]} savatga qo‘shildi`, `${unitChain(qty, unit, f, lang).split(' = ')[0]} в корзине`, `${unitChain(qty, unit, f, lang).split(' = ')[0]} added to cart`), { href: href('/savat'), link: l('Savatni ochish', 'Открыть корзину', 'Open cart') }); }}>{done && <Icon n="check" />}{p.stock === 'order' || p.stock === 'transit' ? l('Oldindan buyurtma', 'Предзаказ', 'Pre-order') : l('Savatga qo‘shish', 'Добавить в корзину', 'Add to cart')}</button></> : null}
    <div className="buy-2"><Link className="btn ghost" href={href(`/namuna?p=${p.slug}`)}>{l('Namuna so‘rash', 'Запросить образец', 'Request a sample')}</Link><a className="btn ghost" href={tel(config.phone)}><Icon n="phone" size={18} />{l('Qo‘ng‘iroq qilish', 'Позвонить', 'Call us')}</a></div>
    {(p.stock === 'order' || p.stock === 'transit') && <NotifyMe id={p.id} />}</div>;
}
function NotifyMe({ id }: { id: string }) { const { l, lang } = useSite(); const [phone, set] = useState('+998 '); const [st, setSt] = useState<'' | 'ok' | string>(''); if (st === 'ok') return <p className="ok">{l('Omborga kelganda SMS yuboramiz.', 'Пришлём SMS, когда товар поступит.', 'We will text you when it arrives.')}</p>; return <form className="notify" onSubmit={async (e) => { e.preventDefault(); try { await call('catalog/notify-me', { productId: id, phone }); setSt('ok'); } catch (x) { setSt(say(x, lang)); } }}><label>{l('Kelganda xabar berish', 'Сообщить о поступлении', 'Tell me when it arrives')}<Phone v={phone} set={set} autoComplete="tel" /></label><button className="btn ghost">{l('Xabar bering', 'Сообщить', 'Notify me')}</button>{st && <p className="err">{st}</p>}</form>; }
