import { Checkout } from '@/components/cart';
import { pick } from '@/lib/i18n';
import { meta } from '@/lib/seo';
import { Head, type PP } from '@/lib/page';
export async function generateMetadata({ params }: PP) { const { lang } = await params; return meta(lang, '/rasmiylashtirish', pick(lang)('Buyurtmani rasmiylashtirish', 'Оформление заказа', 'Checkout'), '', { noindex: true }); }
export default async function Page({ params }: PP) { const { lang } = await params; return <><Head t={pick(lang)('Buyurtmani rasmiylashtirish', 'Оформление заказа', 'Checkout')} /><div className="wrap pad"><Checkout /></div></>; }
