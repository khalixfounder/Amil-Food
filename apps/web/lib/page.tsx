import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Lang } from '@amil/shared';
import { pick } from './i18n';
import { SITE } from './seo';
export type PP<T = object> = { params: Promise<{ lang: Lang } & T>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export const Head = ({ t, d, children }: { t: string; d?: string; children?: ReactNode }) => <header className="ph wrap"><h1>{t}</h1>{d && <p>{d}</p>}{children}</header>;
/** Yo'l ko'rsatkich: odam uchun havolalar, qidiruv tizimi uchun BreadcrumbList. */
export function Crumbs({ lang, items }: { lang: Lang; items: [string, string][] }) { const l = pick(lang); const all: [string, string][] = [['', l('Bosh sahifa', 'Главная', 'Home')], ...items]; return <><nav className="crumbs wrap" aria-label={l('Yo‘l', 'Навигация', 'Breadcrumbs')}><ol>{all.map(([p, t], i) => <li key={p}>{i < all.length - 1 ? <Link href={`/${lang}${p}`}>{t}</Link> : <span aria-current="page">{t}</span>}</li>)}</ol></nav><Ld d={{ '@type': 'BreadcrumbList', itemListElement: all.map(([p, t], i) => ({ '@type': 'ListItem', position: i + 1, name: t, item: `${SITE}/${lang}${p}` })) }} /></>; }
export const Ld = ({ d }: { d: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...d }).replace(/</g, '\\u003c') }} />;
