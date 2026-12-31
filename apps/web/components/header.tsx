'use client';
import { phones, tel, tgName } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSite } from './ctx';
import { Icon } from './icons';
import { cart } from '@/lib/client';

export function Header() {
  const { l, href, lang, config } = useSite(); const path = usePathname(); const n = cart.use().length; const [open, set] = useState(false); const was = useRef(n); const [pop, setPop] = useState(false);
  useEffect(() => { set(false); }, [path]);
  useEffect(() => { document.documentElement.classList.toggle('locked', open); const k = (e: KeyboardEvent) => e.key === 'Escape' && set(false); addEventListener('keydown', k); return () => { removeEventListener('keydown', k); document.documentElement.classList.remove('locked'); }; }, [open]);
  useEffect(() => { const up = n > was.current; was.current = n; if (!up) return; const a = setTimeout(() => setPop(true), 640), b = setTimeout(() => setPop(false), 960); return () => { clearTimeout(a); clearTimeout(b); }; }, [n]);
  const rest = path.replace(/^\/(uz|ru|en)/, ''); const on = (p: string) => rest === p || rest.startsWith(`${p}/`) || (p === '/katalog' && rest.startsWith('/mahsulot'));
  const nav: [string, string][] = [['/katalog', l('Mahsulotlar', 'Продукция', 'Products')], ['/sohalar', l('Sohalar', 'Отрасли', 'Industries')], ['/yetkazish', l('Yetkazish', 'Доставка', 'Delivery')], ['/aloqa', l('Aloqa', 'Контакты', 'Contacts')]];
  const links = nav.map(([p, t]) => <Link key={p} href={href(p)} aria-current={on(p) ? 'page' : undefined}>{t}</Link>); const find = l('Mahsulot tanlash', 'Подобрать продукт', 'Find a product');
  const langs = <div className="langs" role="group" aria-label={l('Til', 'Язык', 'Language')}>{(['uz', 'ru', 'en'] as const).map((x) => <Link key={x} href={`/${x}${rest}`} hrefLang={x} aria-current={x === lang || undefined} onClick={() => { document.cookie = `lang=${x};path=/;max-age=31536000;samesite=lax`; }}>{x.toUpperCase()}</Link>)}</div>;
  return <>
    <a className="skip" href="#main">{l('Asosiy qismga o‘tish', 'К содержанию', 'Skip to content')}</a>
    <header className="head"><div className="wrap head-in">
      <Link href={href('')} className="logo-link"><img className="logo" src="/logo.svg" alt="Amil Food" width={476} height={242} /></Link>
      <nav className="nav" aria-label={l('Asosiy menyu', 'Главное меню', 'Main menu')}>{links}</nav>
      <div className="head-act">{langs}
        <Link href={href('/savat')} className="ib" data-cart aria-label={`${l('Savat', 'Корзина', 'Cart')}: ${n}`}><Icon n="cart" />{n > 0 && <span className="count" data-pop={pop}>{n}</span>}</Link>
        <button className="ib burger" aria-expanded={open} aria-controls="mm" aria-label={l('Menyu', 'Меню', 'Menu')} onClick={() => set(!open)}><Icon n={open ? 'close' : 'menu'} size={24} /></button>
        <Link href={href('/yordamchi')} className="btn">{find}<span className="go"><Icon n="arrow" size={18} /></span></Link>
      </div></div></header>
    <div id="mm" className="mm" data-open={open} inert={!open}><nav>{links}</nav>{langs}{phones(config).map((p) => <a key={p} className="mm-tel" href={tel(p)}>{p}</a>)}<Link className="btn" href={href('/yordamchi')}>{find}</Link></div>
  </>;
}
export function Footer() {
  const { l, href, config, lang } = useSite();
  const more: [string, string][] = [['/katalog', l('Mahsulotlar', 'Продукция', 'Products')], ['/yordamchi', l('Kraxmal tanlash', 'Подбор крахмала', 'Find a starch')], ['/yetkazish', l('Yetkazish va to‘lov', 'Доставка и оплата', 'Delivery and payment')], ['/kompaniya', l('Kompaniya haqida', 'О компании', 'About us')], ['/oferta', l('Ommaviy oferta', 'Публичная оферта', 'Terms of sale')], ['/maxfiylik', l('Maxfiylik siyosati', 'Политика конфиденциальности', 'Privacy policy')]];
  return <footer className="foot"><div className="wrap">
    <div className="foot-t"><Link href={href('')}><img src="/logo-white.svg" alt="Amil Food" width={476} height={242} loading="lazy" /></Link><p>{l('Mahsulotingizning teksturasi bizdan boshlanadi.', 'Текстура вашего продукта начинается с нас.', 'The texture of your product starts with us.')}</p>
      <div className="foot-c"><p className="foot-p">{phones(config).map((p) => <a key={p} className="foot-tel" href={tel(p)}>{p}</a>)}</p><div><a href={config.telegram} rel="noopener" target="_blank"><Icon n="send" size={18} />{tgName(config.telegram)}</a><Link className="hot" href={href('/aloqa')}>{l('So‘rov qoldirish', 'Оставить заявку', 'Send a request')}</Link><Link className="hot" href={`/${lang === 'en' ? 'uz' : lang}/boshqaruv`} prefetch={false}>{l('Kompaniya kabineti', 'Кабинет компании', 'Company cabinet')}</Link></div></div></div>
    <nav className="foot-m" aria-label={l('Qo‘shimcha', 'Дополнительно', 'More')}>{more.map(([p, t]) => <Link key={p} href={href(p)}>{t}</Link>)}</nav>
    <div className="foot-e"><span>{config.address[lang]}</span><span>© {new Date().getFullYear()} Amil Food</span></div></div></footer>;
}
