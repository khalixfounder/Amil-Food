'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { useSite } from './ctx';

/** Istalgan ko'rinishdagi raqamni +998 99 123-45-67 ga keltiradi. To'liq raqam nusxalab qo'yilsa ham +998 takrorlanmaydi. */
export function fmtPhone(raw: string) {
  let d = raw.replace(/\D/g, ''); if (d.startsWith('998')) d = d.slice(3); if (d.length > 9 && d.startsWith('998')) d = d.slice(3); d = d.slice(0, 9);
  return `+998 ${d.slice(0, 2)}${d.length > 2 ? ` ${d.slice(2, 5)}` : ''}${d.length > 5 ? `-${d.slice(5, 7)}` : ''}${d.length > 7 ? `-${d.slice(7)}` : ''}`;
}
const count = (s: string) => s.replace(/\D/g, '').length;
export function Phone({ v, set, init = '', ...p }: { v?: string; set?: (s: string) => void; init?: string; name?: string; autoFocus?: boolean; autoComplete?: string; 'aria-label'?: string }) {
  const { l } = useSite(); const [own, setOwn] = useState(() => fmtPhone(init)); const ref = useRef<HTMLInputElement>(null); const at = useRef<number | null>(null); const val = fmtPhone(v ?? own);
  // O'rtadagi raqam tuzatilganda kursor joyida qoladi
  useLayoutEffect(() => { if (at.current === null) return; let i = 0, n = at.current; at.current = null; while (i < val.length && n > 0) { if (/\d/.test(val[i]!)) n--; i++; } ref.current?.setSelectionRange(Math.max(i, 5), Math.max(i, 5)); });
  return <input {...p} ref={ref} type="tel" inputMode="tel" required value={val} pattern="\+998 \d{2} \d{3}-\d{2}-\d{2}"
    onInvalid={(e) => e.currentTarget.setCustomValidity(l('Raqamni to‘liq yozing: +998 90 123-45-67', 'Введите номер полностью: +998 90 123-45-67', 'Enter the full number: +998 90 123-45-67'))}
    onChange={(e) => { const x = e.target; x.setCustomValidity(''); const next = fmtPhone(x.value); at.current = x.selectionStart !== null && x.selectionStart < x.value.length ? count(x.value.slice(0, x.selectionStart)) : count(next); if (next === val) { const k = at.current; at.current = null; requestAnimationFrame(() => { let i = 0, n = k; while (i < val.length && n > 0) { if (/\d/.test(val[i]!)) n--; i++; } x.setSelectionRange(Math.max(i, 5), Math.max(i, 5)); }); } else if (set) set(next); else setOwn(next); }} />;
}
