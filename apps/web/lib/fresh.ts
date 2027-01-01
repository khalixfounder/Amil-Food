/** Dastur yangilanganda ochiq turgan oyna serverda endi yo'q faylni so'raydi. Shunda sahifa bir marta o'zi yangilanadi.
 *  15 soniya ichida ikkinchi marta bo'lsa, sabab boshqa: qayta-qayta yangilanaverish o'rniga xato ko'rsatiladi. */
const OLD = /chunk|dynamically imported module|importing a module script/i;
export function refreshIfOld(e: unknown): boolean {
  const x = e as Error; if (!OLD.test(`${x?.name} ${x?.message}`)) return false; const k = 'af_fresh'; let at = 0; try { at = Number(sessionStorage.getItem(k) ?? 0); if (Date.now() - at > 15000) sessionStorage.setItem(k, String(Date.now())); } catch { return false; }
  if (Date.now() - at <= 15000) return false; location.reload(); return true;
}
