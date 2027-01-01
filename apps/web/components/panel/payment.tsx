'use client';
import { useState } from 'react';
import { PAY_KIND, VOIDABLE } from '@amil/shared';
import { Icon } from '../icons';
import { call } from '@/lib/client';
import { F, Kv, PAY, Sheet, Tag, day, useAct, usePanel, type Row } from './kit';

/** Xodim faqat bugungi o'z yozuvini, Rahbar istalganini bekor qiladi. Server ham shuni tekshiradi. */
const canVoid = (rank: number, r: Row) => VOIDABLE.includes(r.kind) && !r.voided && !!r.id && (rank >= 90 || r.mine);
/** Pul yozuvi: kim, qachon, nima uchun. Xato bo'lsa shu yerdan bekor qilinadi. */
export function PaySheet({ r, close, done, more }: { r: Row; close: () => void; done: () => void; more?: React.ReactNode }) {
  const { t, sum, lang, me, can } = usePanel(); const i = lang === 'uz' ? 0 : 1; const [ask, setAsk] = useState(false); const [why, setWhy] = useState(''); const [busy, run] = useAct(); const out = r.direction === 'out';
  const what: Record<string, string> = { goods: t('Pul hisobga qaytadi. Ombordagi mahsulot o‘zgarmaydi.', 'Деньги вернутся на счёт. Товар на складе не изменится.'), debt: t('Pul hisobdan ayriladi, mijozning qarzi qayta ochiladi.', 'Деньги спишутся со счёта, долг клиента снова откроется.'), supplier: t('Pul hisobga qaytadi, yetkazib beruvchiga qarz qayta ochiladi.', 'Деньги вернутся на счёт, долг поставщику снова откроется.'), transfer: t('Pul ikkala hisobda ham joyiga qaytadi.', 'Деньги вернутся на место на обоих счетах.'), exchange: t('Pul ikkala hisobda ham joyiga qaytadi.', 'Деньги вернутся на место на обоих счетах.') };
  return <Sheet t={PAY_KIND[r.kind]?.[i] ?? r.kind} sub={r.no} close={close}><p className={`big ${out ? '' : 'pos'}`}>{out ? '−' : '+'}{sum(r.amount, r.currency)}</p>{r.voided && <div><Tag c="bad">{t('Bekor qilingan', 'Отменено')}</Tag></div>}
    <Kv rows={[[t('Vaqti', 'Время'), day(r.created_at, true)], [t('Hisob', 'Счёт'), r.account], [t('Usuli', 'Способ'), PAY[r.method]?.[i]], [t('Kimdan / kimga', 'От кого / кому'), r.company ?? r.supplier], [t('Kim yozdi', 'Кто записал'), r.user], [t('Izoh', 'Комментарий'), r.note]]} />{more}
    {canVoid(me.rank, r) && can('cash.write', 'debts.write') && (!ask ? <div><button className="btn danger" onClick={() => setAsk(true)}><Icon n="back" size={18} />{t('Xato yozilgan, bekor qilish', 'Ошибка, отменить запись')}</button></div> : <form className="box bad form-e" onSubmit={(e) => { e.preventDefault(); void run(async () => { await call(`payments/${r.id}/void`, { reason: why }); done(); }, t('Bekor qilindi, pul joyiga qaytdi', 'Отменено, деньги вернулись на место')); }}><b>{what[r.kind] ?? (out ? t('Pul hisobga qaytadi.', 'Деньги вернутся на счёт.') : t('Pul hisobdan ayriladi.', 'Деньги спишутся со счёта.'))}</b><p>{t('Yozuv tarixda “bekor qilingan” bo‘lib qoladi.', 'Запись останется в истории с пометкой об отмене.')}</p><F l={t('Nega bekor qilinadi?', 'Почему отменяете?')}><input required minLength={3} maxLength={300} autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder={t('Masalan: summa xato yozilgan', 'Например: ошибка в сумме')} /></F><div className="acts"><button className="btn red" disabled={busy}>{t('Ha, bekor qilinsin', 'Да, отменить')}</button><button type="button" className="btn ghost" onClick={() => setAsk(false)}>{t('Yo‘q', 'Нет')}</button></div></form>)}</Sheet>;
}
