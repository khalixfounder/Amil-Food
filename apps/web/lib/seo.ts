import type { Metadata } from 'next';
import type { Lang } from '@amil/shared';
export const SITE = process.env.SITE_URL ?? 'http://localhost:4200';
export function meta(lang: Lang, path: string, title: string, description: string, o: { image?: string; noindex?: boolean } = {}): Metadata {
  const images = [{ url: o.image ?? '/og.jpg' }];
  return { title, description, alternates: { canonical: `/${lang}${path}`, languages: { uz: `/uz${path}`, ru: `/ru${path}`, en: `/en${path}`, 'x-default': `/uz${path}` } }, openGraph: { title, description, url: `/${lang}${path}`, siteName: 'Amil Food', type: 'website', locale: { uz: 'uz_UZ', ru: 'ru_RU', en: 'en_US' }[lang], images }, ...(o.noindex ? { robots: { index: false } } : {}) };
}
