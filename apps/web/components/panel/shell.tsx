'use client';
import { Phone } from '../phone';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSite } from '../ctx';
import { Icon, type IconName } from '../icons';
import { Ava, Empty, F, PanelCtx, Sheet, useAct, usePanel, useWatch, type Me, type Meta, type Row } from './kit';
import { call, toast, useLoad, type ApiError } from '@/lib/client';
import { tel, tgName } from '@/lib/i18n';

const L = (f: () => Promise<object>, k: string) => lazy(async () => ({ default: (await f() as Record<string, ComponentType>)[k]! }));
type Item = { k: string; g: number; i: IconName; uz: string; ru: string; can: string[]; mod?: string; C: ComponentType; badge?: 'orders' | 'approvals' | 'leads' };
const NAV: Item[] = [
  { k: '', g: 0, i: 'dash', uz: 'Bosh oyna', ru: 'Главная', can: ['reports.read'], C: L(() => import('./home'), 'Home') },
  { k: 'mahsulotlar', g: 1, i: 'package', uz: 'Mahsulotlar', ru: 'Товары', can: ['catalog.read'], C: L(() => import('./products'), 'Products') },
  { k: 'buyurtmalar', g: 1, i: 'bag', uz: 'Buyurtmalar', ru: 'Заказы', can: ['orders.read'], C: L(() => import('./orders'), 'Orders'), badge: 'orders' },
  { k: 'kassa', g: 1, i: 'scan', uz: 'Kassa', ru: 'Касса', can: ['pos.use'], mod: 'pos', C: L(() => import('./pos'), 'Pos') },
  { k: 'sorovlar', g: 1, i: 'phone', uz: 'So‘rovlar', ru: 'Заявки', can: ['customers.write'], mod: 'crm', C: L(() => import('./leads'), 'Leads'), badge: 'leads' },
  { k: 'mijozlar', g: 2, i: 'users', uz: 'Mijozlar', ru: 'Клиенты', can: ['customers.write'], C: L(() => import('./customers'), 'Customers') },
  { k: 'qarzlar', g: 2, i: 'receipt', uz: 'Qarzlar', ru: 'Долги', can: ['debts.read'], mod: 'debts', C: L(() => import('./debts'), 'Debts') },
  { k: 'ombor', g: 3, i: 'warehouse', uz: 'Ombor', ru: 'Склад', can: ['stock.read'], C: L(() => import('./stock'), 'Stock') },
  { k: 'xaridlar', g: 3, i: 'boxes', uz: 'Xaridlar', ru: 'Закупки', can: ['purchases.read'], mod: 'purchases', C: L(() => import('./purchases'), 'Purchases') },
  { k: 'yetkazish', g: 3, i: 'truck', uz: 'Yetkazish', ru: 'Доставка', can: ['trips.write', 'trips.own'], mod: 'trips', C: L(() => import('./trips'), 'Trips') },
  { k: 'pul', g: 4, i: 'wallet', uz: 'Pul va xarajat', ru: 'Деньги и расходы', can: ['cash.read'], mod: 'finance', C: L(() => import('./cash'), 'Cash') },
  { k: 'hisobotlar', g: 4, i: 'chart', uz: 'Hisobotlar', ru: 'Отчёты', can: ['reports.read'], mod: 'reports', C: L(() => import('./reports'), 'Reports') },
  { k: 'tasdiqlar', g: 4, i: 'done', uz: 'Tasdiqlar', ru: 'Согласования', can: ['approvals.decide'], C: L(() => import('./approvals'), 'Approvals'), badge: 'approvals' },
  { k: 'xodimlar', g: 5, i: 'user', uz: 'Xodimlar', ru: 'Сотрудники', can: ['users.write'], C: L(() => import('./team'), 'Team') },
  { k: 'sozlamalar', g: 5, i: 'settings', uz: 'Sozlamalar', ru: 'Настройки', can: ['modules.write', 'audit.read'], C: L(() => import('./setup'), 'Setup') },
];
/** Telefonda pastki qatorga chiqadigan bo'limlar, muhimidan boshlab. */
const TAB = ['', 'buyurtmalar', 'kassa', 'mijozlar', 'ombor', 'yetkazish', 'qarzlar', 'mahsulotlar'];
const allowed = (me: Me, x: Item) => x.can.some((c) => me.permissions.includes(c)) && (!x.mod || me.modules.includes(x.mod));

export function Panel({ lang, path }: { lang: 'uz' | 'ru'; path: string[] }) {
  const me = useLoad<Me>('auth/staff/me'); const meta = useLoad<Meta>(me.data ? 'meta' : null, [me.data?.id]);
  if (path[0] === 'taklif' && path[1]) return <Invite lang={lang} token={path[1]} />;
  if (me.error && me.error.status !== 401) return <div className="p-gate"><Empty n="warn" t={lang === 'uz' ? 'Server javob bermayapti' : 'Сервер не отвечает'}><button className="btn" onClick={me.reload}>{lang === 'uz' ? 'Qayta urinish' : 'Повторить'}</button></Empty></div>;
  if (me.error) return <Login lang={lang} done={me.reload} />; if (!me.data || !meta.data) return <div className="p-gate"><img src="/logo.svg" alt="Amil Food" width={150} height={76} /></div>;
  return <Shell lang={lang} path={path} me={me.data} meta={meta.data} reloadMe={me.reload} />;
}
function Shell({ lang, path, me, meta, reloadMe }: { lang: 'uz' | 'ru'; path: string[]; me: Me; meta: Meta; reloadMe: () => void }) {
  const r = useRouter(); const t = (uz: string, ru: string) => (lang === 'uz' ? uz : ru); const url = (p = '') => `/${lang}/boshqaruv${p ? `/${p}` : ''}`; const items = NAV.filter((x) => allowed(me, x)); const cur = items.find((x) => x.k === (path[0] ?? '')) ?? (path[0] ? null : items[0]); const [open, set] = useState(false); useEffect(() => set(false), [path.join('/')]);
  const out = async () => { await call('auth/logout', { kind: 'staff' }).catch(() => {}); reloadMe(); }; const [my, setMy] = useState(false); const canO = me.permissions.includes('orders.read'), canL = me.permissions.includes('customers.write'), canA = me.permissions.includes('approvals.decide'); const o = useLoad<Row[]>(canO ? 'staff/orders?status=new' : null), l = useLoad<Row[]>(canL ? 'leads' : null), a = useLoad<Row[]>(canA ? 'approvals' : null); useWatch('order', o.reload); useWatch('lead', l.reload); useWatch('approval', a.reload);
  const n = { orders: o.data?.length ?? 0, leads: l.data?.filter((x) => x.status === 'new').length ?? 0, approvals: a.data?.filter((x) => x.status === 'pending').length ?? 0 };
  const nav = useRef<HTMLElement>(null); const [bar, setBar] = useState<{ y: number; h: number } | null>(null); useLayoutEffect(() => { const a = nav.current?.querySelector<HTMLElement>('[aria-current]'); setBar(a ? { y: a.offsetTop, h: a.offsetHeight } : null); a?.scrollIntoView({ block: 'nearest' }); }, [cur?.k, items.length, lang]);
  const link = (x: Item, tab = false) => <Link key={x.k} href={url(x.k)} aria-current={x === cur ? 'page' : undefined} data-g={!tab && items[items.indexOf(x) - 1] ? items[items.indexOf(x) - 1]!.g !== x.g : undefined}><Icon n={x.i} size={tab ? 22 : 19} /><span>{tab && x.k === '' ? t('Asosiy', 'Главная') : lang === 'uz' ? x.uz : x.ru}</span>{x.badge && n[x.badge] > 0 && <b>{n[x.badge]}</b>}</Link>; const tabs = TAB.map((k) => items.find((x) => x.k === k)).filter((x) => !!x).slice(0, 4);
  const C = cur?.C; return <PanelCtx value={{ me, meta, lang, path: path.slice(1), go: (p) => r.push(url(p)), url, reloadMe }}><div className="pn" data-pos={cur?.k === 'kassa'}>
    <a className="skip" href="#pm">{t('Asosiy qismga o‘tish', 'К содержанию')}</a>
    <aside className="p-side" data-open={open}><Link href={url()} className="p-logo"><img src="/logo-white.svg" alt="Amil Food" width={476} height={242} /></Link>
      <nav ref={nav} aria-label={t('Kabinet menyusi', 'Меню кабинета')}>{bar && <i className="p-ind" style={{ transform: `translateY(${bar.y}px)`, height: bar.h }} />}{items.map((x) => link(x))}</nav>
      <div className="p-me"><button className="p-my" onClick={() => setMy(true)} title={t('Telefon va parolni o‘zgartirish', 'Изменить телефон и пароль')}><Ava n={me.name} /><span><b>{me.name}</b><small>{t('Telefon va parol', 'Телефон и пароль')}</small></span></button><button className="ib" title={t('Chiqish', 'Выйти')} aria-label={t('Chiqish', 'Выйти')} onClick={() => void out()}><Icon n="exit" size={19} /></button></div>
      <div className="p-lnk"><Link href={`/${lang}`} target="_blank"><Icon n="globe" size={16} />{t('Saytni ochish', 'Открыть сайт')}</Link><Link href={`/${lang === 'uz' ? 'ru' : 'uz'}/boshqaruv${path.length ? `/${path.join('/')}` : ''}`}>{lang === 'uz' ? 'Русский' : 'O‘zbekcha'}</Link></div></aside>
    <button className="p-veil" data-open={open} onClick={() => set(false)} aria-label={t('Menyuni yopish', 'Закрыть меню')} tabIndex={open ? 0 : -1} />
    <div className="p-bar"><Link href={url()}><img src="/logo.svg" alt="Amil Food" width={476} height={242} /></Link><button onClick={() => setMy(true)} aria-label={t('Mening ma’lumotim', 'Мои данные')}><Ava n={me.name} /></button></div>
    <nav className="p-tab" aria-label={t('Tez menyu', 'Быстрое меню')}>{tabs.map((x) => link(x, true))}<button aria-expanded={open} onClick={() => set(!open)}><Icon n="menu" size={22} /><span>{t('Menyu', 'Меню')}</span>{!tabs.includes(cur as Item) && <i />}</button></nav>
    <main className="p-main" id="pm"><Suspense fallback={<div className="p-sk" />}>{C ? <C key={cur!.k} /> : <Empty n="lock" t={t('Bu bo‘lim sizga ochilmagan', 'Этот раздел вам недоступен')} d={t('Kerak bo‘lsa, Rahbardan ruxsat so‘rang.', 'Если он нужен, попросите доступ у руководителя.')} />}</Suspense></main>{my && <My close={() => setMy(false)} out={out} />}
  </div></PanelCtx>;
}

/** Xodim o'z telefoni va parolini o'zi almashtiradi. Joriy parol so'raladi. */
function My({ close, out }: { close: () => void; out: () => Promise<void> }) {
  const { t, me, reloadMe } = usePanel(); const [busy, run] = useAct();
  return <Sheet t={me.name} sub={me.phone} ava close={close}><form className="form-e" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (f.get('a') !== f.get('b')) { toast(t('Ikki yangi parol bir xil emas', 'Новые пароли не совпадают'), { bad: true }); return; } void run(async () => { await call('auth/staff/profile', { name: f.get('name'), phone: f.get('phone'), current: f.get('current'), password: f.get('a') || undefined }); reloadMe(); close(); }, t('Saqlandi. Keyingi safar yangi ma’lumot bilan kirasiz', 'Сохранено. В следующий раз входите с новыми данными')); }}>
    <F l={t('Ism', 'Имя')}><input name="name" required minLength={2} defaultValue={me.name} autoComplete="name" /></F><F l={t('Kirish uchun telefon', 'Телефон для входа')}><Phone name="phone" init={me.phone} autoComplete="username" /></F>
    <div className="g2"><F l={t('Yangi parol', 'Новый пароль')} hint={t('Kamida 8 belgi. O‘zgartirmasangiz, bo‘sh qoldiring.', 'Минимум 8 символов. Оставьте пустым, если не меняете.')}><input name="a" type="password" minLength={8} autoComplete="new-password" /></F><F l={t('Yangi parolni takrorlang', 'Повторите новый пароль')}><input name="b" type="password" minLength={8} autoComplete="new-password" /></F></div>
    <F l={t('Hozirgi parol', 'Текущий пароль')} hint={t('O‘zgarishni siz qilayotganingizni bilish uchun.', 'Чтобы убедиться, что это вы.')}><input name="current" type="password" required autoComplete="current-password" /></F><button className="btn leaf" disabled={busy}>{t('Saqlash', 'Сохранить')}</button></form><button className="btn ghost" onClick={() => void out()}><Icon n="exit" size={18} />{t('Tizimdan chiqish', 'Выйти из системы')}</button></Sheet>;
}

const Side = ({ lang }: { lang: 'uz' | 'ru' }) => <div className="lg-a"><Link href={`/${lang}`}><img className="lg-l" src="/logo-white.svg" alt="Amil Food" width={476} height={242} /></Link><div><h2>{lang === 'uz' ? 'Butun biznesingiz bir joyda.' : 'Весь ваш бизнес в одном месте.'}</h2><p>{lang === 'uz' ? 'Mahsulot, buyurtma, ombor, qarz va pul real vaqtda.' : 'Товары, заказы, склад, долги и деньги в реальном времени.'}</p></div><img className="lg-p" src="/pack/kartoshka-kraxmali-e1442.webp" alt="" width={800} height={1180} /></div>;
function Login({ lang, done }: { lang: 'uz' | 'ru'; done: () => void }) {
  const t = (uz: string, ru: string) => (lang === 'uz' ? uz : ru); const { config } = useSite(); const [phone, setP] = useState('+998 '); const [pw, setPw] = useState(''); const [ch, setCh] = useState<{ challenge: string; devCode?: string } | null>(null); const [code, setC] = useState(''); const [err, setE] = useState(''); const [busy, setB] = useState(false); const [see, setSee] = useState(false); const [lost, setLost] = useState(false); const ref = useRef<HTMLInputElement>(null); useEffect(() => { if (ch) ref.current?.focus(); }, [ch]);
  const run = async (f: () => Promise<void>) => { setB(true); setE(''); try { await f(); } catch (e) { const x = e as ApiError; setE(lang === 'uz' || !['WRONG', 'LOCKED', 'CODE_WRONG', 'CODE_EXPIRED', 'OFFLINE'].includes(x.code) ? x.message : { WRONG: 'Неверный телефон или пароль', LOCKED: '5 неверных попыток. Повторите через 15 минут', CODE_WRONG: 'Неверный код', CODE_EXPIRED: 'Код устарел, войдите ещё раз', OFFLINE: 'Нет связи с интернетом' }[x.code]!); } setB(false); };
  const enter = (c: string) => run(async () => { try { await call('auth/staff/verify', { challenge: ch!.challenge, code: c }); done(); } catch (e) { setC(''); throw e; } }); 
  return <div className="lg"><Side lang={lang} /><main className="lg-b"><div><p className="eb">{t('Kompaniya kabineti', 'Кабинет компании')}</p><h1>{ch ? t('Kodni kiriting', 'Введите код') : t('Tizimga kirish', 'Вход в систему')}</h1>
    {!ch ? <form onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await call('auth/staff/login', { phone, password: pw }); setCh(r); setC(r.devCode ?? ''); }); }}><label className="f"><span>{t('Telefon raqami', 'Номер телефона')}</span><Phone v={phone} set={setP} autoComplete="username" autoFocus /></label><label className="f"><span>{t('Parol', 'Пароль')}</span><span className="pw"><input type={see ? 'text' : 'password'} autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /><button type="button" className="ib" onClick={() => setSee(!see)} aria-label={see ? t('Parolni yashirish', 'Скрыть пароль') : t('Parolni ko‘rsatish', 'Показать пароль')}><Icon n={see ? 'hide' : 'eye'} size={19} /></button></span></label>{err && <p className="err" role="alert">{err}</p>}<button className="btn wide" disabled={busy}><Icon n="lock" size={18} />{t('Kirish', 'Войти')}</button></form>
      : <form onSubmit={(e) => { e.preventDefault(); void enter(code); }}><p className="hint">{ch.devCode ? t('Sinov rejimi: SMS yuborilmaydi, kod o‘zi yozildi. “Kirish”ni bosing.', 'Тестовый режим: SMS не отправляется, код подставлен. Нажмите «Войти».') : t(`${phone} raqamiga 6 xonali kod yuborildi.`, `На ${phone} отправлен код из 6 цифр.`)}</p><label className="f"><span>{t('Kod', 'Код')}</span><input ref={ref} className="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setC(v); if (v.length === 6 && !busy) void enter(v); }} /></label>{err && <p className="err" role="alert">{err}</p>}<button className="btn wide" disabled={busy || code.length < 6}><Icon n="lock" size={18} />{t('Kirish', 'Войти')}</button><button type="button" className="link" onClick={() => { setCh(null); setE(''); }}>{t('Orqaga', 'Назад')}</button></form>}
    {!ch && <button className="link" aria-expanded={lost} onClick={() => setLost(!lost)}>{t('Parolni unutdingizmi?', 'Забыли пароль?')}</button>}{lost && <p className="hint">{t('Rahbar “Xodimlar” bo‘limida sizga yangi havola yuboradi, parolni o‘sha yerda qo‘yasiz.', 'Руководитель отправит новую ссылку в разделе «Сотрудники», там вы зададите пароль.')}</p>}
    <footer><span>{t('Yordam kerakmi?', 'Нужна помощь?')}</span><a href={tel(config.phone)}>{config.phone}</a><a href={config.telegram} target="_blank" rel="noopener">{tgName(config.telegram)}</a></footer><Link className="more" href={`/${lang}`}>{t('Saytga qaytish', 'Вернуться на сайт')}<Icon n="arrow" size={18} /></Link></div></main></div>;
}
function Invite({ lang, token }: { lang: 'uz' | 'ru'; token: string }) {
  const t = (uz: string, ru: string) => (lang === 'uz' ? uz : ru); const r = useRouter(); const w = useLoad<{ name: string; phone: string }>(`auth/invite/${encodeURIComponent(token)}`); const [err, setE] = useState('');
  return <div className="lg"><Side lang={lang} /><main className="lg-b"><div><p className="eb">{t('Kompaniya kabineti', 'Кабинет компании')}</p><h1>{t('Parol qo‘ying', 'Задайте пароль')}</h1>{w.error ? <p className="err">{w.error.message}</p> : w.data && <form onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (f.get('a') !== f.get('b')) { setE(t('Ikki parol bir xil emas', 'Пароли не совпадают')); return; } try { await call(`auth/invite/${encodeURIComponent(token)}`, { password: f.get('a') }); r.push(`/${lang}/boshqaruv`); } catch (x) { setE((x as ApiError).message); } }}><p className="hint">{w.data.name}, {w.data.phone}</p><label className="f"><span>{t('Yangi parol, kamida 8 belgi', 'Новый пароль, минимум 8 символов')}</span><input name="a" type="password" minLength={8} required autoComplete="new-password" /></label><label className="f"><span>{t('Parolni takrorlang', 'Повторите пароль')}</span><input name="b" type="password" minLength={8} required autoComplete="new-password" /></label>{err && <p className="err" role="alert">{err}</p>}<button className="btn wide">{t('Saqlash', 'Сохранить')}</button></form>}</div></main></div>;
}
