'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { refreshIfOld } from '@/lib/fresh';
/** Kabinetda kutilmagan xato: qora inglizcha oyna o'rniga o'zimizniki. */
export default function Err({ error }: { error: Error }) {
  const ru = usePathname().startsWith('/ru'); useEffect(() => { refreshIfOld(error); }, [error]);
  return <div className="p-gate"><div className="p-em"><img src="/logo.svg" alt="Amil Food" width={150} height={76} /><b>{ru ? 'Страница не открылась' : 'Sahifa ochilmadi'}</b><p>{ru ? 'Данные сохранены. Обновите страницу.' : 'Ma’lumotlaringiz joyida. Sahifani yangilang.'}</p><button className="btn leaf" onClick={() => location.reload()}>{ru ? 'Обновить' : 'Yangilash'}</button></div></div>;
}
