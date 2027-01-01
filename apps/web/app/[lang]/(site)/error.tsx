'use client';
import { useEffect } from 'react';
import { useSite } from '@/components/ctx';
import { refreshIfOld } from '@/lib/fresh';
export default function Err({ error, reset }: { error: Error; reset: () => void }) { const { l, config } = useSite(); useEffect(() => { refreshIfOld(error); }, [error]); return <div className="wrap nf"><h1>{l('Sahifa ochilmadi', 'Страница не открылась', 'The page did not load')}</h1><p>{l('Server javob bermayapti. Qayta urinib ko‘ring yoki qo‘ng‘iroq qiling', 'Сервер не отвечает. Повторите попытку или позвоните', 'The server is not responding. Try again or call us')}: {config.phone}</p><button className="btn" onClick={reset}>{l('Qayta urinish', 'Повторить', 'Try again')}</button></div>; }
