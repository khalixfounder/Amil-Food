'use client';
import { Icon } from '../icons';
import { call, useLoad } from '@/lib/client';
import { Box, Empty, day, num, useAct, useErr, usePanel, type Row } from './kit';

const mb = (n: number) => `${num(n / 1048576, n < 10485760 ? 1 : 0)} MB`;
/** Zaxira nusxa: har kuni o'zi olinadi. Egasi holatini ko'radi, hozir oladi va o'ziga yuklab qo'yadi. */
export function Backups() {
  const { t } = usePanel(); const err = useErr(); const d = useLoad<Row>('admin/backups'); const [busy, run] = useAct(); const x = d.data; if (!x) return d.error ? <Empty n="warn" t={err(d.error)}><button className="btn" onClick={d.reload}>{t('Qayta urinish', 'Повторить')}</button></Empty> : <div className="p-sk" />; const last = x.copies[0]; const old = !last || Date.now() - Date.parse(last.at) > 1728e5;
  return <div className="stack"><section className="hm" data-one="true"><div className="hm-a"><p>{t('Oxirgi zaxira nusxa', 'Последняя резервная копия')}</p><strong className="bk">{last ? day(last.at, true) : t('Hali olinmagan', 'Ещё не создана')}</strong><span>{t('Har kuni bir marta o‘zi olinadi', 'Создаётся сама раз в день')}</span></div></section>
    {!x.ready ? <div className="box bad">{t('Serverda pg_dump topilmadi, nusxa olinmayapti. Dasturni o‘rnatgan odamga ayting: PG_BIN yo‘li ko‘rsatilishi kerak.', 'На сервере не найден pg_dump, копии не создаются. Сообщите установившему: нужен путь PG_BIN.')}</div> : x.error ? <div className="box bad">{t('Oxirgi urinish o‘xshamadi', 'Последняя попытка не удалась')}: {x.error.error}</div> : old && <div className="box warn">{t('Ikki kundan beri nusxa olinmagan. Pastdagi tugmani bosing.', 'Копий не было больше двух дней. Нажмите кнопку ниже.')}</div>}
    <div><button className="btn leaf" disabled={busy || !x.ready} onClick={() => void run(async () => { await call('admin/backups', {}); d.reload(); }, t('Yangi nusxa tayyor', 'Новая копия готова'))}><Icon n="shield" size={18} />{busy ? t('Olinyapti…', 'Создаём…') : t('Hozir nusxa olish', 'Создать копию сейчас')}</button></div>
    <Box t={t('Saqlangan nusxalar', 'Сохранённые копии')}>{x.copies.length ? x.copies.map((c: Row) => <div className="ln" key={c.name}><div><b>{day(c.at, true)}</b><small>{mb(c.size)}</small></div><a className="btn ghost sm" href={`/api/admin/backups/${c.name}`} download={c.name}><Icon n="download" size={17} />{t('Yuklab olish', 'Скачать')}</a></div>) : <p className="hint">{t('Hali nusxa yo‘q.', 'Копий пока нет.')}</p>}</Box>
    <p className="hint">{t(`Oxirgi ${x.keep} ta nusxa turadi. Kompyuter buzilib qolsa ham ma’lumot saqlanishi uchun haftada bir marta yuklab olib, boshqa joyda saqlang. Ichida hamma mijoz va pul ma’lumoti bor, begonaga bermang.`, `Хранятся последние ${x.keep} копий. Раз в неделю скачивайте копию и храните в другом месте на случай поломки компьютера. Внутри все данные о клиентах и деньгах, не передавайте посторонним.`)}</p></div>;
}
