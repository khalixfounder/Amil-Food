'use client';
import { startTransition, useState, ViewTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { INDUSTRIES } from '@amil/shared';
import { useSite } from './ctx';
import { Icon } from './icons';
import { Card } from './product';
import { useProducts } from '@/lib/client';
import { PROBLEMS, tr } from '@/lib/i18n';
import type { Product } from '@/lib/types';

/** Ikki tanlov: soha va muammo. Natija katalogda tayyor filtr bilan ochiladi. */
export function Pick({ products }: { products: Product[] }) {
  const { l, lang, href } = useSite(); const r = useRouter(); const [i, setI] = useState(''); const [q, setQ] = useState(''); const has = (k: string) => products.some((p) => p.problems.includes(k) && (!i || p.industries.includes(i))); const list = PROBLEMS.filter((x) => (!i || x.in.includes(i)) && has(x.key));
  return <form className="pick" action={href('/katalog')} onSubmit={(e) => { e.preventDefault(); const u = new URLSearchParams([['industry', i], ['problem', q]].filter(([, v]) => v) as [string, string][]); r.push(href(`/katalog${u.size ? `?${u}` : ''}`)); }}>
    <div><span className="sq"><Icon n="search" size={22} /></span><span><b>{l('Mosini tez toping', 'Быстрый подбор', 'Quick search')}</b><small>{l('Soha va muammoni tanlang, qolganini biz ko‘rsatamiz.', 'Выберите отрасль и задачу, остальное покажем.', 'Choose your industry and problem, we show the rest.')}</small></span></div>
    <label>{l('Nima ishlab chiqarasiz?', 'Что производите?', 'What do you make?')}<select name="industry" value={i} onChange={(e) => { setI(e.target.value); setQ(''); }}><option value="">{l('Barcha sohalar', 'Все отрасли', 'All industries')}</option>{Object.entries(INDUSTRIES).filter(([k]) => products.some((p) => p.industries.includes(k))).map(([k, v]) => <option key={k} value={k}>{tr(v, lang)}</option>)}</select><Icon n="down" size={18} /></label>
    <label>{l('Qanday muammo bor?', 'Какая задача?', 'What is the problem?')}<select name="problem" value={q} onChange={(e) => setQ(e.target.value)}><option value="">{l('Farqi yo‘q', 'Не важно', 'Any')}</option>{list.map((x) => <option key={x.key} value={x.key}>{l(...x.q)}</option>)}</select><Icon n="down" size={18} /></label>
    <button className="btn leaf">{l('Mahsulot topish', 'Найти продукт', 'Find a product')}<span className="go"><Icon n="arrow" size={18} /></span></button></form>;
}
/** Bosh sahifadagi mahsulotlar: turi bo'yicha saralanadi, kabinetda chiqarilgani shu zahoti qo'shiladi. */
export function Shelf({ products: first }: { products: Product[] }) {
  const { l, lang, href, config } = useSite(); const all = useProducts(first); const [c, set] = useState(''); const list = c ? all.filter((p) => p.category === c) : [...all].sort((a, b) => Number(b.popular) - Number(a.popular)); const cats = config.categories.filter((x) => all.some((p) => p.category === x.slug)); const tab = (k: string, t: string) => <button key={k} aria-pressed={c === k} onClick={() => startTransition(() => set(k))}>{t}</button>;
  return <div className="home"><div className="tabs"><div role="group" aria-label={l('Mahsulot turi', 'Вид продукции', 'Product type')}>{tab('', l('Barchasi', 'Все', 'All'))}{cats.map((x) => tab(x.slug, tr(x.name, lang)))}</div><span aria-live="polite">{l(`${list.length} ta mahsulot`, `Продуктов: ${list.length}`, `${list.length} products`)}</span></div>
    <div className="grid">{list.slice(0, 8).map((p) => <ViewTransition key={p.id} default="none" enter="pop" exit="pop" update="move"><div className="cell"><Card p={p} /></div></ViewTransition>)}</div>
    <div className="after">{config.demo ? <p className="note">{l('Sinov rejimi: narx va qoldiqlar namuna sifatida kiritilgan.', 'Тестовый режим: цены и остатки приведены для примера.', 'Test mode: prices and stock are sample data.')}</p> : <p className="note">{l('Narxlar 1 kg uchun, so‘mda. Hajm oshsa narx pasayadi. Yakuniy shartni menejer tasdiqlaydi.', 'Цены за 1 кг в сумах. Чем больше объём, тем ниже цена. Итоговые условия подтверждает менеджер.', 'Prices are per kg in UZS and fall with volume. A manager confirms the final terms.')}</p>}<Link className="btn" href={href(`/katalog${c ? `?category=${c}` : ''}`)}>{l(`Barcha ${all.length} mahsulot`, `Все продукты: ${all.length}`, `All ${all.length} products`)}<span className="go"><Icon n="arrow" size={18} /></span></Link></div></div>;
}
