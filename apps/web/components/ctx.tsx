'use client';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { Config, Lang } from '@/lib/types';
import { pick } from '@/lib/i18n';
import { useToast } from '@/lib/client';

const Ctx = createContext<{ lang: Lang; config: Config }>(null!);
export const useSite = () => { const c = use(Ctx); return { ...c, l: pick(c.lang), href: (p: string) => `/${c.lang}${p}` }; };
export function Providers({ lang, config, children }: { lang: Lang; config: Config; children: ReactNode }) { return <Ctx value={{ lang, config }}>{children}<Toaster /></Ctx>; }

function Toaster() {
  const t = useToast(); const [on, set] = useState(false); useEffect(() => { if (!t) return; set(true); const i = setTimeout(() => set(false), 4200); return () => clearTimeout(i); }, [t]);
  return <div className="toast" data-on={on && !!t} data-bad={t?.bad} role="status" aria-live="polite">{on && t && <><span>{t.text}</span>{t.href && <Link href={t.href}>{t.link}</Link>}</>}</div>;
}
