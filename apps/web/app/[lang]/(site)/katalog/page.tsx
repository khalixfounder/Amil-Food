import { Catalog } from '@/components/catalog';
import { getConfig, getProducts } from '@/lib/api';
import { pick, tr } from '@/lib/i18n';
import { meta } from '@/lib/seo';
import { Crumbs, Head, type PP } from '@/lib/page';
export async function generateMetadata({ params, searchParams }: PP) { const { lang } = await params; const s = await searchParams; const l = pick(lang); const c = (await getConfig()).categories.find((x) => x.slug === s.category); const t = c ? tr(c.name, lang) : l('Katalog', 'Каталог', 'Catalogue'); return meta(lang, `/katalog${c ? `?category=${c.slug}` : ''}`, t, l(`${t}: narx, qoldiq va texnik ma’lumot. Turi va sohangiz bo‘yicha tanlang.`, `${t}: цены, остатки и технические данные. Выбор по виду и отрасли.`, `${t}: prices, stock and technical data. Choose by type and industry.`), { noindex: Object.keys(s).some((k) => k !== 'category') }); }
export default async function Page({ params, searchParams }: PP) {
  const { lang } = await params; const s = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v ?? '').slice(0, 120)])); const l = pick(lang); const [products, config] = await Promise.all([getProducts(), getConfig()]);
  const found = s.q && s.q.trim().length > 1 ? (await getProducts(`q=${encodeURIComponent(s.q)}`)).map((p) => p.slug) : null;
  return <><Crumbs lang={lang} items={[['/katalog', l('Mahsulotlar', 'Продукция', 'Products')]]} /><Head t={l('Mahsulotlar', 'Продукция', 'Products')} d={l('Narx va qoldiq shu yerda ko‘rinadi. 25 kg qopdan boshlab sotamiz.', 'Цены и остатки видны сразу. Продаём от мешка 25 кг.', 'Prices and stock are shown here. We sell from one 25 kg bag.')} /><div className="wrap"><Catalog key={JSON.stringify(s)} products={products} cats={config.categories} initial={s} found={found} /></div></>;
}
