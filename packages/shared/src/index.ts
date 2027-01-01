export type Lang = 'uz' | 'ru' | 'en';
export type I18n = { uz: string; ru: string; en?: string };
export const tr = (v: Partial<I18n> | null | undefined, lang: Lang) => v?.[lang] || v?.ru || v?.uz || '';

// ── Ruxsatlar (TZ 4-bo'lim) ──
export const PERMISSIONS = {
  'catalog.read': 'Katalogni ko‘rish', 'catalog.write': 'Katalogni tahrirlash', 'prices.write': 'Sotuv narxini o‘zgartirish',
  'costs.read': 'Tannarx va foydani ko‘rish', 'orders.read': 'Buyurtmalarni ko‘rish', 'orders.write': 'Buyurtma bilan ishlash',
  'pos.use': 'Kassada sotish', 'stock.read': 'Omborni ko‘rish', 'stock.write': 'Ombor harakati', 'purchases.read': 'Xaridni ko‘rish',
  'purchases.write': 'Xarid qilish', 'debts.read': 'Qarzni ko‘rish', 'debts.write': 'To‘lov olish va qarz yuritish', 'limits.write': 'Kredit limitini o‘zgartirish',
  'customers.write': 'Mijozlarni boshqarish', 'cash.read': 'Kassani ko‘rish', 'cash.write': 'Kassa va xarajat', 'expense.request': 'Xarajat so‘rash',
  'reports.read': 'Hisobotlar', 'trips.write': 'Reys tuzish', 'trips.own': 'O‘z reysi', 'approvals.decide': 'Tasdiqlash', 'users.write': 'Xodimlar', 'modules.write': 'Modul va sozlamalar', 'audit.read': 'Audit jurnali',
} as const;
export type Permission = keyof typeof PERMISSIONS;
const ALL = Object.keys(PERMISSIONS) as Permission[];
export const ROLES: { key: string; rank: number; name: { uz: string; ru: string }; permissions: Permission[] }[] = [
  { key: 'super_admin', rank: 100, name: { uz: 'Super Admin', ru: 'Супер-админ' }, permissions: ALL.filter((p) => p !== 'trips.own') },
  { key: 'director', rank: 90, name: { uz: 'Rahbar', ru: 'Руководитель' }, permissions: ALL.filter((p) => !['modules.write', 'trips.own'].includes(p)) },
  { key: 'manager', rank: 50, name: { uz: 'Menejer', ru: 'Менеджер' }, permissions: ['catalog.read', 'catalog.write', 'orders.read', 'orders.write', 'pos.use', 'stock.read', 'debts.read', 'debts.write', 'customers.write', 'trips.write'] },
  { key: 'cashier', rank: 30, name: { uz: 'Kassir', ru: 'Кассир' }, permissions: ['catalog.read', 'orders.read', 'orders.write', 'pos.use', 'stock.read', 'debts.read'] },
  { key: 'storekeeper', rank: 30, name: { uz: 'Omborchi', ru: 'Кладовщик' }, permissions: ['catalog.read', 'orders.read', 'stock.read', 'stock.write', 'purchases.read'] },
  { key: 'buyer', rank: 50, name: { uz: 'Ta’minotchi', ru: 'Снабженец' }, permissions: ['catalog.read', 'catalog.write', 'costs.read', 'orders.read', 'stock.read', 'purchases.read', 'purchases.write', 'expense.request'] },
  { key: 'accountant', rank: 60, name: { uz: 'Moliyachi', ru: 'Финансист' }, permissions: ['catalog.read', 'costs.read', 'orders.read', 'stock.read', 'purchases.read', 'debts.read', 'debts.write', 'cash.read', 'cash.write', 'reports.read'] },
  { key: 'driver', rank: 10, name: { uz: 'Haydovchi', ru: 'Водитель' }, permissions: ['trips.own'] },
];

// ── O'lchov birliklari (TZ 10.1) ──
export const FIXED_UNITS: Record<string, number> = { kg: 1, g: 0.001, t: 1000 };
export const UNIT_LABEL: Record<string, I18n> = {
  kg: { uz: 'kg', ru: 'кг', en: 'kg' }, g: { uz: 'g', ru: 'г', en: 'g' }, t: { uz: 't', ru: 'т', en: 't' }, bag: { uz: 'qop', ru: 'мешок', en: 'bag' },
  pallet: { uz: 'palet', ru: 'паллета', en: 'pallet' }, bigbag: { uz: 'katta qop', ru: 'биг-бэг', en: 'big bag' }, ibc: { uz: 'yevrokub', ru: 'еврокуб', en: 'IBC tank' },
  l: { uz: 'litr', ru: 'литр', en: 'litre' }, can: { uz: 'kanistr', ru: 'канистра', en: 'canister' }, barrel: { uz: 'bochka', ru: 'бочка', en: 'barrel' }, container: { uz: 'konteyner', ru: 'контейнер', en: 'container' },
};

// ── Formatlash: bir xil bo'shliq bilan, server va brauzerda bir xil natija ──
const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
export function num(v: string | number | null | undefined, max = 2, min = 0): string {
  const n = Number(v ?? 0); if (!Number.isFinite(n)) return '0';
  let [i, f = ''] = Math.abs(n).toFixed(max).split('.');
  while (f.length > min && f.endsWith('0')) f = f.slice(0, -1);
  return (n < 0 && Number(Math.abs(n).toFixed(max)) !== 0 ? '−' : '') + group(i!) + (f ? ',' + f : '');
}
const SUM: Record<Lang, string> = { uz: 'so‘m', ru: 'сум', en: 'UZS' };
export const money = (v: string | number | null | undefined, lang: Lang = 'uz', cur = 'UZS') => (cur === 'USD' ? `${num(v, 2, 2)}\u00a0$` : `${num(v, 0)}\u00a0${SUM[lang]}`);
export const kg = (v: string | number | null | undefined, lang: Lang = 'uz') => { const n = Number(v ?? 0); return Math.abs(n) >= 10000 ? `${num(n / 1000, 2)}\u00a0${UNIT_LABEL.t![lang]}` : `${num(n, 3)}\u00a0${UNIT_LABEL.kg![lang]}`; };
/** “3 qop = 75 kg = 0,075 t” */
export function unitChain(unitQty: number, unit: string, factor: number, lang: Lang = 'uz') {
  const q = unitQty * factor; const out = [`${num(unitQty, 3)} ${tr(UNIT_LABEL[unit], lang) || unit}`];
  if (unit !== 'kg') out.push(`${num(q, 3)} ${tr(UNIT_LABEL.kg, lang)}`);
  if (unit !== 't') out.push(`${num(q / 1000, 6)} ${tr(UNIT_LABEL.t, lang)}`);
  return out.join(' = ');
}
export const ORDER_STATUS: Record<string, I18n> = { new: { uz: 'Yangi', ru: 'Новый', en: 'New' }, confirmed: { uz: 'Tasdiqlandi', ru: 'Подтверждён', en: 'Confirmed' }, picking: { uz: 'Yig‘ilyapti', ru: 'Собирается', en: 'Being picked' }, partial: { uz: 'Qisman jo‘natildi', ru: 'Отгружен частично', en: 'Partly shipped' }, shipped: { uz: 'Yo‘lda', ru: 'В пути', en: 'On the way' }, delivered: { uz: 'Yetkazildi', ru: 'Доставлен', en: 'Delivered' }, cancelled: { uz: 'Bekor qilingan', ru: 'Отменён', en: 'Cancelled' }, returned: { uz: 'Qaytarilgan', ru: 'Возвращён', en: 'Returned' }, closed: { uz: 'Yopilgan', ru: 'Закрыт', en: 'Closed' } };
export const PAY_METHODS = ['cash', 'card', 'transfer', 'online', 'credit', 'advance'] as const;
export type Availability = 'in' | 'low' | 'transit' | 'order';
export const INDUSTRIES: Record<string, I18n> = {
  dairy: { uz: 'Sut mahsulotlari', ru: 'Молочные продукты', en: 'Dairy' }, cheese: { uz: 'Pishloq', ru: 'Сыр', en: 'Cheese' }, meat: { uz: 'Go‘sht va kolbasa', ru: 'Мясо и колбаса', en: 'Meat' },
  sauce: { uz: 'Sous va mayonez', ru: 'Соусы и майонез', en: 'Sauces and mayonnaise' }, confectionery: { uz: 'Qandolat', ru: 'Кондитерские изделия', en: 'Confectionery' },
  bakery: { uz: 'Non va pishiriq', ru: 'Хлеб и выпечка', en: 'Bakery' }, snack: { uz: 'Chips va snek', ru: 'Чипсы и снеки', en: 'Chips and snacks' }, construction: { uz: 'Qurilish materiallari', ru: 'Стройматериалы', en: 'Construction materials' },
};

/** Hisobot nomlari va ustunlari ruschada: kabinet va Excel uchun bitta ro'yxat. */
/** Pul harakati turlari: ekran, Excel va hisobotda bir xil yoziladi. */
/** “Oddiy” ko'rinishda yashirin turadigan funksiyalar. Hammasi Sozlamalardan bittalab yoqiladi. */
export const ADVANCED = ['stats', 'reports', 'purchases', 'trips', 'tax', 'prices', 'usd', 'batches', 'transfers'];
/** Xato yozilsa bekor qilinadigan pul yozuvlari. Savdo puli bu yerda emas: u chekni bekor qilish yoki qaytarish bilan qaytadi. */
export const VOIDABLE = ['debt', 'supplier', 'goods', 'expense', 'opening', 'deposit', 'transfer', 'exchange', 'cash_out'];
export const PAY_KIND: Record<string, [string, string]> = { sale: ['Savdo', 'Продажа'], debt: ['Qarz to‘lovi', 'Оплата долга'], supplier: ['Yetkazib beruvchiga', 'Поставщику'], goods: ['Mahsulot uchun', 'За товар'], expense: ['Xarajat', 'Расход'], transfer: ['Hisoblar orasida', 'Между счетами'], exchange: ['Valyuta almashuvi', 'Обмен валюты'], driver_cash: ['Haydovchi olgan', 'Получил водитель'], driver_handover: ['Haydovchi topshirdi', 'Водитель сдал'], refund: ['Qaytarilgan pul', 'Возврат денег'], change: ['Qaytim', 'Сдача'], cash_out: ['Kassadan olindi', 'Изъятие из кассы'], opening: ['Boshlang‘ich qoldiq', 'Начальный остаток'], deposit: ['Kirim', 'Поступление'], storno: ['Bekor qilindi', 'Отмена записи'] };
export const REPORT_RU: Record<string, string> = { 'Foyda va zarar': 'Прибыль и убытки', 'Mahsulotlar foydasi': 'Прибыль по товарам', Mijozlar: 'Клиенты', 'Xodimlar savdosi': 'Продажи сотрудников', 'Narxdan chetlashish': 'Отклонение от цены', 'Turib qolgan tovar': 'Залежавшийся товар', 'Pul oqimi': 'Движение денег', 'Yetkazib beruvchilar': 'Поставщики', 'Asosiy narx': 'Базовая цена', Buyurtma: 'Заказ', Chiqim: 'Расход', 'Farq summasi': 'Сумма разницы', 'Farq, kg': 'Разница, кг', Foyda: 'Прибыль', 'Foyda foizi': 'Рентабельность', Hisob: 'Счёт', Hujjat: 'Документ', 'Kelgan kg': 'Поступило, кг', Kg: 'Кг', 'Kim sotdi': 'Кто продал', Kirim: 'Приход', 'Ko‘rsatkich': 'Показатель', Kun: 'Дней', Mahsulot: 'Товар', Mijoz: 'Клиент', 'Oxirgi xarid': 'Последняя покупка', 'O‘rtacha kechikish, kun': 'Среднее опоздание, дн.', Partiya: 'Партия', 'Qoldiq, kg': 'Остаток, кг', Sana: 'Дата', 'Sotilgan narx': 'Цена продажи', 'So‘m': 'Сум', Tannarx: 'Себестоимость', Turi: 'Вид', Tushum: 'Выручка', Valyuta: 'Валюта', Xarid: 'Закупка', Xodim: 'Сотрудник', 'Yaroqlilik muddati': 'Срок годности', 'Yetkazib beruvchi': 'Поставщик', 'Savdo tushumi': 'Выручка от продаж', 'Yalpi foyda': 'Валовая прибыль', 'Xarajatlar': 'Расходы', 'Hisobdan chiqarilgan tovar': 'Списанный товар', 'Kechilgan qarz': 'Списанный долг', 'Kechikib kelgan yuk xarajati (sotilgan qismi)': 'Поздние расходы на груз (проданная часть)', 'Kurs farqi': 'Курсовая разница', 'Sof natija': 'Чистый результат', 'Chakana mijoz': 'Розничный клиент', 'Biriktirilmagan': 'Не назначен' };
