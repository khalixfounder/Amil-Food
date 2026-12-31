import { CartView } from '@/components/cart';
import { pick } from '@/lib/i18n';
import { meta } from '@/lib/seo';
import { Head, type PP } from '@/lib/page';
export async function generateMetadata({ params }: PP) { const { lang } = await params; return meta(lang, '/savat', pick(lang)('Savat', 'Корзина', 'Cart'), '', { noindex: true }); }
export default async function Page({ params }: PP) { const { lang } = await params; return <><Head t={pick(lang)('Savat', 'Корзина', 'Cart')} /><div className="wrap pad"><CartView /></div></>; }
