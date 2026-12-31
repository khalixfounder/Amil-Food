'use client';
import { startTransition, useEffect, useMemo, useRef, useState, ViewTransition } from 'react';
import Link from 'next/link';
import { INDUSTRIES } from '@amil/shared';
import { useSite } from './ctx';
import { Card } from './product';
import { Icon } from './icons';
import { call, useProducts } from '@/lib/client';
import { PROBLEMS, tr } from '@/lib/i18n';
import type { Product } from '@/lib/types';

type F = { q: string; category: string; industry: string; problem: string }; const KEYS = ['q', 'category', 'industry', 'problem'] as const;
export function Catalog({ products: first0, cats, initial, found }: { products: Product[]; cats: { slug: string; name: { uz: string; ru: string; en?: string } }[]; initial: Partial<F>; found: string[] | null }) {
  const products = useProducts(first0); const { l, lang, href } = useSite(); const [f, setF] = useState<F>(() => Object.fromEntries(KEYS.map((k) => [k, initial[k] ?? ''])) as F); const [hits, setHits] = useState<string[] | null>(found); const [open, setOpen] = useState(false); const seq = useRef(0); const first = useRef(true);
  const put = (k: keyof F, v: string) => startTransition(() => setF((x) => ({ ...x, [k]: x[k] === v ? '' : v })));
  useEffect(() => { if (first.current) { first.current = false; return; } const u = new URLSearchParams(Object.entries(f).filter(([, v]) => v)); history.replaceState(null, '', `${location.pathname}${u.size ? `?${u}` : ''}`); }, [f]);
  useEffect(() => { if (f.q === (initial.q ?? '') && seq.current === 0) return; const n = ++seq.current; if (f.q.trim().length < 2) { setHits(null); return; } const t = setTimeout(async () => { try { const d = await call<Product[]>(`catalog/products?q=${encodeURIComponent(f.q)}`); if (n === seq.current) startTransition(() => setHits(d.map((p) => p.slug))); } catch {} }, 180); return () => clearTimeout(t); }, [f.q]);
  const test = (p: Product, skip?: keyof F) => (skip === 'category' || !f.category || p.category === f.category) && (skip === 'industry' || !f.industry || p.industries.includes(f.industry)) && (!f.problem || p.problems.includes(f.problem)) && (!hits || hits.includes(p.slug));
  const list = useMemo(() => { const r = products.filter((p) => test(p)); return hits ? r.sort((a, b) => hits.indexOf(a.slug) - hits.indexOf(b.slug)) : r; }, [f, hits, products]); const active = KEYS.filter((k) => k !== 'q' && f[k]);
  const group = (k: 'category' | 'industry', title: string, opts: [string, string][]) => <fieldset className="fg"><legend>{title}</legend>{opts.map(([v, t]) => { const n = products.filter((p) => test(p, k) && (k === 'category' ? p.category === v : p.industries.includes(v))).length; return <label key={v} data-off={!n && f[k] !== v}><input type="checkbox" checked={f[k] === v} disabled={!n && f[k] !== v} onChange={() => put(k, v)} /><span>{t}</span><small>{n}</small></label>; })}</fieldset>;
  const prob = PROBLEMS.find((x) => x.key === f.problem);
  return <div className="cat"><aside className="filt" data-open={open}><div className="filt-h"><h2>{l('Filtr', 'Фильтр', 'Filter')}</h2><button className="ib" onClick={() => setOpen(false)} aria-label={l('Yopish', 'Закрыть', 'Close')}><Icon n="close" /></button></div>
    {group('category', l('Turi', 'Вид', 'Type'), cats.filter((c) => products.some((p) => p.category === c.slug)).map((c) => [c.slug, tr(c.name, lang)]))}{group('industry', l('Soha', 'Отрасль', 'Industry'), Object.entries(INDUSTRIES).map(([k, v]) => [k, tr(v, lang)]))}
    <button className="btn wide filt-ok" onClick={() => setOpen(false)}>{l(`${list.length} ta mahsulotni ko‘rish`, `Показать: ${list.length}`, `Show ${list.length} products`)}</button></aside>
    <div><div className="cat-h"><label className="cat-q"><Icon n="search" /><input type="search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={l('Nom, E-kod yoki muammo', 'Название, E-код или задача', 'Name, E-code or problem')} aria-label={l('Qidirish', 'Поиск', 'Search')} /></label><button className="btn ghost filt-b" onClick={() => setOpen(true)}>{l('Filtr', 'Фильтр', 'Filter')}{active.length ? ` (${active.length})` : ''}</button></div>
      <div className="chips"><p aria-live="polite">{l(`${list.length} ta mahsulot`, `Найдено: ${list.length}`, `${list.length} products`)}</p>{active.map((k) => <button key={k} onClick={() => put(k, f[k])}>{k === 'category' ? tr(cats.find((c) => c.slug === f[k])?.name, lang) : k === 'industry' ? tr(INDUSTRIES[f[k]], lang) : prob && l(...prob.q)}<Icon n="close" size={14} /></button>)}{active.length > 1 && <button className="clr" onClick={() => startTransition(() => setF({ ...f, category: '', industry: '', problem: '' }))}>{l('Tozalash', 'Сбросить', 'Clear')}</button>}</div>
      {prob && <p className="note">{l(...prob.why)}</p>}
      {list.length ? <div className="grid">{list.map((p, i) => <ViewTransition key={p.id} default="none" enter="pop" exit="pop" update="move"><div><Card p={p} eager={i < 3} /></div></ViewTransition>)}</div> : <div className="empty"><h3>{l('Bunday mahsulot topilmadi', 'Ничего не нашлось', 'Nothing matches')}</h3><p>{l('Filtrni kamaytiring yoki vazifangizni yozing, texnolog mosini taklif qiladi.', 'Уберите часть фильтров или опишите задачу, технолог предложит вариант.', 'Remove a filter, or describe your task and our technologist will suggest an option.')}</p><Link className="btn" href={href('/namuna')}>{l('Vazifani yozish', 'Описать задачу', 'Describe your task')}</Link></div>}</div>
    </div>;
}
