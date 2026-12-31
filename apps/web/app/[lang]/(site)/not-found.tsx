'use client';
import Link from 'next/link';
import { useSite } from '@/components/ctx';
import { SearchBox } from '@/components/search';
export default function NotFound() { const { l, href } = useSite(); return <div className="wrap nf"><h1>{l('Bu sahifa topilmadi', 'Страница не найдена', 'Page not found')}</h1><p>{l('Manzil o‘zgargan bo‘lishi mumkin. Mahsulotni qidirib ko‘ring.', 'Возможно, адрес изменился. Попробуйте найти продукт.', 'The address may have changed. Try searching for the product.')}</p><SearchBox /><p><Link className="more" href={href('/katalog')}>{l('Katalogga o‘tish', 'Перейти в каталог', 'Go to the catalogue')}</Link></p></div>; }
