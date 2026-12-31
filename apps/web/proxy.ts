import { NextResponse, type NextRequest } from 'next/server';

/** Tilsiz manzil: avval tanlangan til, keyin brauzer tili, bo'lmasa o'zbekcha. */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl; if (/^\/(uz|ru|en)(\/|$)/.test(pathname)) return NextResponse.next();
  const saved = req.cookies.get('lang')?.value; const wants = (req.headers.get('accept-language') ?? '').toLowerCase().split(',').map((s) => s.trim().slice(0, 2)).find((s) => ['uz', 'ru', 'en'].includes(s));
  const url = req.nextUrl.clone(); url.pathname = `/${saved && ['uz', 'ru', 'en'].includes(saved) ? saved : wants ?? 'uz'}${pathname === '/' ? '' : pathname}`; return NextResponse.redirect(url, 307);
}
export const config = { matcher: ['/((?!api|ws|_next|fonts|pack|.*\\.[a-z0-9]+$).*)'] };
