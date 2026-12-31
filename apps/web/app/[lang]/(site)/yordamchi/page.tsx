import { Finder } from '@/components/finder';
import { getProducts } from '@/lib/api';
import { pick } from '@/lib/i18n';
import { meta } from '@/lib/seo';
import { Head, type PP } from '@/lib/page';
export async function generateMetadata({ params }: PP) { const { lang } = await params; const l = pick(lang); return meta(lang, '/yordamchi', l('Kraxmal tanlash yordamchisi', 'Подбор крахмала', 'Starch finder'), l('To‘rt savolga javob bering: mahsulot, harorat, nordonlik, muzlatish. Mos kraxmal darhol chiqadi.', 'Ответьте на четыре вопроса: продукт, температура, кислотность, заморозка. Сразу покажем подходящий крахмал.', 'Answer four questions about product, temperature, acidity and freezing to get the right starch.')); }
export default async function Page({ params }: PP) { const { lang } = await params; const l = pick(lang); return <><Head t={l('To‘rt savolda mos kraxmal', 'Подходящий крахмал за четыре вопроса', 'The right starch in four questions')} /><div className="wrap"><Finder products={await getProducts()} /></div></>; }
