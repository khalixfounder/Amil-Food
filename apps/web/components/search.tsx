'use client';
import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSite } from './ctx';
import { Icon } from './icons';
import { Stock } from './product';
import { call } from '@/lib/client';
import { photo, tr } from '@/lib/i18n';
import type { Product } from '@/lib/types';

/** Yozish bilan natija chiqadi: tutuq belgisi, kirill va imlo xatosini server o'zi kechiradi. */
export function SearchBox({ big }: { big?: boolean }) {
  const { l, lang, href } = useSite(); const r = useRouter(); const id = useId(); const [q, setQ] = useState(''); const [list, setList] = useState<Product[] | null>(null); const [i, setI] = useState(-1); const [open, setOpen] = useState(false); const t = useRef(0); const seq = useRef(0);
  const change = (v: string) => { setQ(v); setI(-1); clearTimeout(t.current); if (v.trim().length < 2) { setList(null); return; } t.current = window.setTimeout(async () => { const n = ++seq.current; try { const d = await call<Product[]>(`catalog/products?q=${encodeURIComponent(v)}`); if (n === seq.current) { setList(d.slice(0, 6)); setOpen(true); } } catch {} }, 160); };
  const go = (p?: Product) => { setOpen(false); r.push(p ? href(`/mahsulot/${p.slug}`) : href(`/katalog?q=${encodeURIComponent(q.trim())}`)); };
  return <form className="sb" data-big={big} role="search" action={href('/katalog')} onSubmit={(e) => { e.preventDefault(); go(i >= 0 ? list?.[i] : undefined); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <Icon n="search" /><input name="q" type="search" value={q} onChange={(e) => change(e.target.value)} onFocus={() => list && setOpen(true)} placeholder={l('Nom, E-kod yoki muammo: “E1442”, “yogurt”', 'Название, E-код или задача: «E1442», «йогурт»', 'Name, E-code or use: “E1442”, “yoghurt”')} aria-label={l('Katalogdan qidirish', 'Поиск по каталогу', 'Search the catalogue')} role="combobox" aria-expanded={open && !!list} aria-controls={id} aria-activedescendant={i >= 0 ? `${id}-${i}` : undefined} aria-autocomplete="list" autoComplete="off"
      onKeyDown={(e) => { if (!list?.length) return; if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setI((i + 1) % list.length); } if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + list.length) % list.length); } if (e.key === 'Escape') setOpen(false); }} />
    <button className="btn">{l('Qidirish', 'Найти', 'Search')}</button>
    <ul id={id} role="listbox" className="sb-list" data-open={open && !!list}>{list?.map((p, n) => <li key={p.id} id={`${id}-${n}`} role="option" aria-selected={n === i} onMouseDown={(e) => { e.preventDefault(); go(p); }} onMouseEnter={() => setI(n)}><img src={photo(p)} alt="" width={40} height={40} /><span>{tr(p.name, lang)}</span><Stock s={p.stock} /></li>)}{list?.length === 0 && <li className="sb-none">{l('Topilmadi. Boshqacha yozib ko‘ring yoki menejerdan so‘rang.', 'Не нашли. Попробуйте иначе или спросите менеджера.', 'Nothing found. Try another word or ask a manager.')}</li>}</ul>
  </form>;
}
