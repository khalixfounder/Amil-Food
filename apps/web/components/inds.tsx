import Link from 'next/link';
import { INDUSTRIES, tr, type Lang } from '@amil/shared';
import { Icon, IND_ICON } from './icons';
import { pick } from '@/lib/i18n';
import type { Product } from '@/lib/types';
export function Inds({ lang, products }: { lang: Lang; products: Product[] }) { const l = pick(lang); return <ul className="inds">{Object.entries(INDUSTRIES).map(([k, v]) => { const n = products.filter((p) => p.industries.includes(k)).length; return <li key={k}><Link href={`/${lang}/sohalar/${k}`}><Icon n={IND_ICON[k] ?? 'factory'} size={34} /><b>{tr(v, lang)}</b><span>{l(`${n} ta mahsulot`, `Продуктов: ${n}`, `${n} products`)}<Icon n="arrow" size={18} /></span></Link></li>; })}</ul>; }
