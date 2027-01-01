'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { Sheet, usePanel } from './kit';

export type Found = { ok: boolean; text: string } | void; const BARS = ['ean_13', 'ean_8', 'upc_a', 'code_128', 'code_39', 'itf', 'qr_code'];
let lib: Promise<{ detect: (x: ImageBitmapSource) => Promise<{ rawValue: string }[]> }> | null = null; let kind = '';
/** O'qigich faqat kamera ochilganda yuklanadi. Fayli o'z serverimizda turadi: iPhone'da ham, internetsiz tarmoqda ham ishlaydi. */
const reader = (formats: string[]) => { const k = formats.join(); if (!lib || kind !== k) { kind = k; lib = import('barcode-detector/ponyfill').then((m) => { m.prepareZXingModule({ overrides: { locateFile: (p: string, d: string) => (p.endsWith('.wasm') ? `/${p}` : d + p) } }); return new m.BarcodeDetector({ formats: formats as never }); }); lib.catch(() => { lib = null; }); } return lib; };
const beep = () => { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 1180; g.gain.value = .12; o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + .09); o.onended = () => void c.close(); navigator.vibrate?.(60); } catch {} };
/** Telefon surati 12 megapiksel bo'ladi: avval kichigi o'qiladi, topilmasa kattasi. */
async function fromPhoto(f: File, formats: string[]) { const d = await reader(formats); for (const max of [1600, 900, 4000]) { const b = await createImageBitmap(f); const k = Math.min(1, max / Math.max(b.width, b.height)); const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); const r = await d.detect(c); if (r[0]?.rawValue) return r[0].rawValue; } return null; }

/** Shtrix yoki QR kodni kamera bilan o'qish. Jonli kamera faqat https'da ochiladi, qolgan joyda suratga olib o'qiladi.
 *  `got` natijasi ekranda chiqadi va kamera ochiq qoladi: ketma-ket bir nechta mahsulot o'qisa bo'ladi. */
export function Scan({ t: title, got, close, formats = BARS }: { t: string; got: (code: string) => Found; close: () => void; formats?: string[] }) {
  const { t } = usePanel(); const v = useRef<HTMLVideoElement>(null); const cb = useRef(got); cb.current = got; const [live, setLive] = useState(true); const [say, setSay] = useState<Found>(); const [busy, setBusy] = useState(false); const last = useRef({ c: '', at: 0 });
  const hit = (c: string) => { const now = Date.now(); const still = last.current.c === c && now - last.current.at < 1500; last.current = { c, at: now }; if (still) return; /* kadrda turgan kod bir marta sanaladi, olib qo'yib qayta tutilsa yana qo'shiladi */ beep(); setSay(cb.current(c)); };
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) { setLive(false); return; } let st: MediaStream | null = null, id = 0, off = false;
    void (async () => { try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }); if (off) { st.getTracks().forEach((x) => x.stop()); return; } v.current!.srcObject = st; await v.current!.play(); const d = await reader(formats); const look = async () => { if (off) return; const r = await d.detect(v.current!).catch(() => []); if (off) return; if (r[0]?.rawValue) hit(r[0].rawValue); id = window.setTimeout(look, 180); }; void look(); } catch { if (!off) setLive(false); } })();
    return () => { off = true; clearTimeout(id); st?.getTracks().forEach((x) => x.stop()); };
  }, []);
  const photo = async (f?: File) => { if (!f) return; setBusy(true); const c = await fromPhoto(f, formats).catch(() => null); setBusy(false); if (c) { last.current.c = ''; hit(c); } else setSay({ ok: false, text: t('Kod o‘qilmadi. Yaqinroqdan, yorug‘ joyda qayta oling.', 'Код не прочитан. Снимите ближе и при хорошем свете.') }); };
  return <Sheet t={title} close={close}>{live ? <div className="cam"><video ref={v} playsInline muted /><i /></div> : <label className="shot" data-busy={busy}><input type="file" accept="image/*" capture="environment" disabled={busy} aria-label={t('Kodni suratga olish', 'Сфотографировать код')} onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} /><Icon n="photo" size={34} /><b>{busy ? t('O‘qilyapti…', 'Читаем…') : t('Kodni suratga oling', 'Сфотографируйте код')}</b><small>{t('Shtrix-kod kadrni to‘ldirib, aniq tushsin.', 'Код должен занимать кадр и быть чётким.')}</small></label>}
    {say ? <div className={`box ${say.ok ? 'ok' : 'bad'}`} role="status"><b>{say.text}</b></div> : live && <p className="hint">{t('Kodni ramkaga to‘g‘rilang, o‘zi o‘qiladi.', 'Наведите рамку на код, он считается сам.')}</p>}<button className="btn ghost" onClick={close}>{t('Tayyor', 'Готово')}</button></Sheet>;
}
