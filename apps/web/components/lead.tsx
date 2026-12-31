'use client';
import { Phone } from './phone';
import { useState } from 'react';
import { useSite } from './ctx';
import { call, say, ApiError } from '@/lib/client';
import { tr } from '@/lib/i18n';
import type { Product } from '@/lib/types';
export function Lead({ kind, products, initial, source = 'site' }: { kind: 'sample' | 'callback' | 'question'; products?: Product[]; initial?: string; source?: string }) {
  const { l, lang } = useSite(); const [st, set] = useState<{ no?: string; err?: string; busy?: boolean }>({});
  if (st.no !== undefined) return <div className="done" role="status"><h3>{l('So‘rov qabul qilindi', 'Заявка принята', 'Request received')}</h3><p>{l(`Raqami ${st.no}. Menejer ish vaqtida qo‘ng‘iroq qiladi.`, `Номер ${st.no}. Менеджер позвонит в рабочее время.`, `Number ${st.no}. A manager will call during working hours.`)}</p><button className="btn ghost" onClick={() => set({})}>{l('Yana yuborish', 'Отправить ещё', 'Send another')}</button></div>;
  return <form className="form" onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; set({ busy: true }); try { const r = await call('leads', { kind, name: f.name, phone: f.phone, company: f.company || undefined, productId: f.product || null, message: f.message || undefined, source, website: f.website }); set({ no: r.no }); } catch (x) { set({ err: say(x as ApiError, lang) }); } }}>
    {products && <label>{l('Mahsulot', 'Продукт', 'Product')}<select name="product" defaultValue={products.find((p) => p.slug === initial)?.id ?? ''}><option value="">{l('Hali tanlamadim, maslahat kerak', 'Ещё не выбрали, нужен совет', 'Not sure yet, I need advice')}</option>{products.map((p) => <option key={p.id} value={p.id}>{tr(p.name, lang)}</option>)}</select></label>}
    <div className="two"><label>{l('Ismingiz', 'Ваше имя', 'Your name')}<input name="name" required minLength={2} autoComplete="name" /></label><label>{l('Telefon', 'Телефон', 'Phone')}<Phone name="phone" autoComplete="tel" /></label></div>
    <label>{l('Kompaniya', 'Компания', 'Company')}<input name="company" autoComplete="organization" /></label>
    <label>{kind === 'sample' ? l('Nima ishlab chiqarasiz va qanday muammo bor?', 'Что производите и какая задача?', 'What do you make and what needs fixing?') : l('Savolingiz', 'Ваш вопрос', 'Your question')}<textarea name="message" rows={4} required={kind === 'question'} /></label>
    <input name="website" tabIndex={-1} autoComplete="off" className="trap" aria-hidden="true" />{st.err && <p className="err" role="alert">{st.err}</p>}<button className="btn" disabled={st.busy}>{kind === 'sample' ? l('Namuna so‘rash', 'Запросить образец', 'Request a sample') : l('Yuborish', 'Отправить', 'Send')}</button>
  </form>;
}
