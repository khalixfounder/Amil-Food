import '../../../panel.css';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Panel } from '@/components/panel/shell';
export const metadata: Metadata = { title: { absolute: 'Amil Food: kompaniya kabineti' }, robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ lang: string; p?: string[] }> }) { const { lang, p } = await params; if (lang === 'en') redirect(`/uz/boshqaruv${p ? `/${p.join('/')}` : ''}`); return <Panel lang={lang === 'ru' ? 'ru' : 'uz'} path={p ?? []} />; }
