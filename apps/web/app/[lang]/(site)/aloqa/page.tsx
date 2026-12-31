import { Lead } from '@/components/lead';
import { getConfig } from '@/lib/api';
import { phones, pick, tel, tgName } from '@/lib/i18n';
import { meta } from '@/lib/seo';
import type { PP } from '@/lib/page';
export async function generateMetadata({ params }: PP) { const { lang } = await params; const l = pick(lang); return meta(lang, '/aloqa', l('Aloqa', 'Контакты', 'Contacts'), l('Telefon, Telegram va ombor manzili. Savolingizni yozing.', 'Телефон, Telegram и адрес склада. Задайте вопрос.', 'Phone, Telegram and warehouse address. Ask your question.')); }
export default async function Page({ params }: PP) { const { lang } = await params; const l = pick(lang); const c = await getConfig(); return <div className="wrap split"><div><h1>{l('Aloqa', 'Контакты', 'Contacts')}</h1>{phones(c).map((p) => <a key={p} className="tel" href={tel(p)}>{p}</a>)}<dl className="kv"><div><dt>Telegram</dt><dd><a href={c.telegram} target="_blank" rel="noopener">{tgName(c.telegram)}</a></dd></div><div><dt>{l('Ombor va ofis', 'Склад и офис', 'Warehouse and office')}</dt><dd>{c.address[lang]}<br /><a href={`https://yandex.uz/maps/?text=${encodeURIComponent(c.address.ru)}`} target="_blank" rel="noopener">{l('Xaritada ochish', 'Открыть на карте', 'Open on the map')}</a></dd></div></dl></div><Lead kind="question" source="aloqa" /></div>; }
