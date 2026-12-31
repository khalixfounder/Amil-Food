'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { money } from '@amil/shared';
import { useSite } from './ctx';
import { Icon } from './icons';
import { photo, tr } from '@/lib/i18n';
import type { Product } from '@/lib/types';

const LEAD = ['kartoshka-kraxmali-e1442', 'maltodekstrin-de-18-20', 'kartoshka-kraxmali', 'glitserin-e422', 'makkajoxori-kraxmali'];
/** Bosh kadr: qoplar konveyerdagidek navbat bilan oldinga chiqadi. Tanlash va to'xtatish tugmasi bor. */
export function Packs({ products }: { products: Product[] }) {
  const { l, lang, href } = useSite(); const lead = LEAD.map((s) => products.find((p) => p.slug === s)).filter((p) => !!p); const list = [...lead, ...products.filter((p) => p.photo?.startsWith('/pack/') && !lead.includes(p))].slice(0, 5);
  const [i, set] = useState(0); const [run, setRun] = useState(true); const [hold, setHold] = useState(false); const N = list.length; const go = run && !hold && N > 1;
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setRun(false); }, []);
  useEffect(() => { if (!go) return; const t = setTimeout(() => { if (!document.hidden) set((i + 1) % N); }, 4200); const v = () => { if (!document.hidden) set((x) => (x + 1) % N); }; document.addEventListener('visibilitychange', v); return () => { clearTimeout(t); document.removeEventListener('visibilitychange', v); }; }, [i, go, N]);
  const p = list[i]; if (!p) return null; const at = (k: number) => { const d = (k - i + N) % N; return d === 0 ? 'front' : d === 1 ? 'right' : d === N - 1 ? 'left' : 'back'; };
  return <div className="show" data-go={go} onPointerEnter={(e) => e.pointerType === 'mouse' && setHold(true)} onPointerLeave={() => setHold(false)}>
    <div className="packs">{list.map((x, k) => <span className="pack" key={x.id} data-at={at(k)}><img src={photo(x)} alt="" width={800} height={1180} fetchPriority={k === 0 ? 'high' : undefined} loading={k > 2 ? 'lazy' : undefined} /></span>)}<i className="belt" style={{ backgroundPositionX: `${i * -144}px` }} /></div>
    <div className="show-f"><Link href={href(`/mahsulot/${p.slug}`)} key={p.id}><b>{tr(p.name, lang)}</b><span>{p.price ? l(`1 kg ${money(p.price, lang)} dan`, `1 кг от ${money(p.price, lang)}`, `1 kg from ${money(p.price, lang)}`) : l('Narxi so‘rov bo‘yicha', 'Цена по запросу', 'Price on request')}<Icon n="arrow" size={17} /></span></Link>
      <div className="show-n" role="group" aria-label={l('Mahsulotni almashtirish', 'Сменить продукт', 'Change product')}>{list.map((x, k) => <button key={x.id} aria-label={tr(x.name, lang)} aria-current={k === i || undefined} onClick={() => { set(k); setRun(false); }}><i /></button>)}<button className="show-p" aria-label={run ? l('Aylanishni to‘xtatish', 'Остановить', 'Pause') : l('Aylantirish', 'Запустить', 'Play')} onClick={() => setRun(!run)}><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{run ? <path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" /> : <path d="M8 5v14l11-7z" />}</svg></button></div></div></div>;
}
