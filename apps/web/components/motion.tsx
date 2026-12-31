'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const PARTS = '.sec-h, .tabs, .card, .inds li, .why3 > div, .why3 li, .way, .faq > h2, .faq details, .after, .spec, .levels, .foot-t';
/** Bo'laklar ekranga kirganda ochiladi. Ekranda turgan joyga tegmaydi; JS bo'lmasa ham hammasi ko'rinadi. */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    if (still()) return;
    const io = new IntersectionObserver((list) => { let n = 0; for (const e of list) if (e.isIntersecting) { const x = e.target as HTMLElement; x.style.setProperty('--d', `${Math.min(n++, 7) * 75}ms`); x.dataset.r = 'on'; io.unobserve(x); } }, { rootMargin: '0px 0px -9% 0px' });
    const scan = () => document.querySelectorAll<HTMLElement>(PARTS).forEach((x) => { if (x.dataset.r) return; if (x.getBoundingClientRect().top > innerHeight * 0.95) { x.dataset.r = 'off'; io.observe(x); } else x.dataset.r = 'seen'; });
    scan(); const t = setTimeout(scan, 400); return () => { clearTimeout(t); io.disconnect(); document.querySelectorAll<HTMLElement>('[data-r=off]').forEach((x) => { delete x.dataset.r; }); };
  }, [path]);
  return null;
}
/** Savatga qo'shilganda mahsulot surati savat belgisiga uchib boradi. */
export function fly(from: Element) {
  const img = from.closest('.card, .prod, .res > li')?.querySelector('img'); const to = document.querySelector('[data-cart]'); if (!img || !to || still()) return;
  const a = img.getBoundingClientRect(), b = to.getBoundingClientRect(); const c = img.cloneNode() as HTMLImageElement; c.className = 'fly'; c.alt = ''; c.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`; document.body.append(c);
  const x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
  c.animate([{ transform: 'none' }, { transform: `translate(${x * 0.45}px, ${y * 0.5 - 60}px) scale(.55) rotate(-9deg)`, offset: 0.5 }, { transform: `translate(${x}px, ${y}px) scale(.07) rotate(12deg)`, opacity: 0.5 }], { duration: 780, easing: 'cubic-bezier(.45, 0, .25, 1)' }).onfinish = () => c.remove();
}
