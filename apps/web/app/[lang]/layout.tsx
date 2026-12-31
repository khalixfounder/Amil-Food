import '../globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Providers } from '@/components/ctx';
import { getConfig } from '@/lib/api';
import { isLang, pick } from '@/lib/i18n';
import { SITE } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#FFFFFF', width: 'device-width', initialScale: 1 };
type P = { children: ReactNode; params: Promise<{ lang: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { lang } = await params; const l = pick(isLang(lang) ? lang : 'uz'); return { metadataBase: new URL(SITE), title: { default: l('Amil Food: oziq-ovqat uchun kraxmal, maltodekstrin, glitserin', 'Amil Food: крахмал, мальтодекстрин, глицерин для пищевых производств', 'Amil Food: starch, maltodextrin and glycerine for food producers'), template: '%s | Amil Food' }, applicationName: 'Amil Food', formatDetection: { telephone: false } }; }
export default async function Layout({ children, params }: P) {
  const { lang } = await params; if (!isLang(lang)) notFound(); const config = await getConfig();
  return <html lang={lang} data-scroll-behavior="smooth"><head><link rel="preload" href="/fonts/onest-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="" />{lang === 'ru' && <link rel="preload" href="/fonts/onest-cyrillic-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="" />}</head>
    <body><Providers lang={lang} config={config}>{children}</Providers></body></html>;
}
