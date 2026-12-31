import { Inds } from '@/components/inds';
import { getProducts } from '@/lib/api';
import { pick } from '@/lib/i18n';
import { meta } from '@/lib/seo';
import { Crumbs, Head, type PP } from '@/lib/page';
export async function generateMetadata({ params }: PP) { const { lang } = await params; const l = pick(lang); return meta(lang, '/sohalar', l('Sohalar', 'Отрасли', 'Industries'), l('Sut, go‘sht, sous, qandolat, non, snek va qurilish uchun kraxmal tanlovi.', 'Крахмалы для молочной, мясной, соусной, кондитерской, хлебной отраслей, снеков и стройматериалов.', 'Starches for dairy, meat, sauces, confectionery, bakery, snacks and construction.')); }
export default async function Page({ params }: PP) { const { lang } = await params; const l = pick(lang); const ps = await getProducts(); return <><Crumbs lang={lang} items={[['/sohalar', l('Sohalar', 'Отрасли', 'Industries')]]} /><Head t={l('Sohangizni tanlang', 'Выберите отрасль', 'Choose your industry')} d={l('Har bir ishlab chiqarishda kraxmalning vazifasi boshqacha.', 'В каждом производстве у крахмала своя задача.', 'Starch does a different job in each kind of production.')} /><div className="wrap pad"><Inds lang={lang} products={ps} /></div></>; }
