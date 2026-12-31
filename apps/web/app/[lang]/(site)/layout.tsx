import type { ReactNode } from 'react';
import type { Lang } from '@amil/shared';
import { Footer, Header } from '@/components/header';
import { Motion } from '@/components/motion';
import { getConfig } from '@/lib/api';
import { Ld } from '@/lib/page';
import { phones } from '@/lib/i18n';
import { SITE } from '@/lib/seo';

export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const lang = (await params).lang as Lang; const c = await getConfig();
  return <><Motion /><Header /><main id="main">{children}</main><Footer />
    <Ld d={{ '@type': 'Organization', name: 'Amil Food', url: SITE, logo: `${SITE}/logo.svg`, telephone: phones(c), sameAs: [c.telegram], address: { '@type': 'PostalAddress', streetAddress: c.address[lang], addressCountry: 'UZ' } }} /></>;
}
