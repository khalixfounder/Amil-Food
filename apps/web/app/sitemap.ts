import type { MetadataRoute } from 'next';
import { INDUSTRIES } from '@amil/shared';
import { getProducts } from '@/lib/api';
import { SITE } from '@/lib/seo';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> { const ps = await getProducts(); const paths: [string, string?][] = [[''], ['/katalog'], ['/yordamchi'], ['/sohalar'], ['/namuna'], ['/kompaniya'], ['/yetkazish'], ['/aloqa'], ...Object.keys(INDUSTRIES).map((k) => [`/sohalar/${k}`] as [string]), ...ps.map((p) => [`/mahsulot/${p.slug}`, p.updated_at] as [string, string])]; return paths.flatMap(([p, at]) => (['uz', 'ru', 'en'] as const).map((l) => ({ url: `${SITE}/${l}${p}`, lastModified: at, alternates: { languages: { uz: `${SITE}/uz${p}`, ru: `${SITE}/ru${p}`, en: `${SITE}/en${p}` } } }))); }
