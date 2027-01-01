import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { kg, money, num, ORDER_STATUS, tr, UNIT_LABEL } from '@amil/shared';
import { D, setting, zPhone, type Db, type Q, type Row } from './core.ts';
import { unseal } from './crypt.ts';
import { linkTelegram } from './sales.service.ts';
import { findProducts, freeKg, placeOrder, quoteOf, unitsOf } from './shop.service.ts';

// ── Telegram bilan aloqa ──
export class TgError extends Error { constructor(public code: number, message: string, public wait = 0) { super(message); } }
/** Token manzil ichida ketadi, shuning uchun xato matniga hech qachon manzil yozilmaydi. */
export async function tg(token: string, method: string, body: object | FormData = {}, ms = 15000, signal?: AbortSignal): Promise<any> {
  const form = body instanceof FormData; const t = AbortSignal.timeout(ms), at = Date.now(); let r: Response;
  const go = () => fetch(`${process.env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${token}/${method}`, { method: 'POST', ...(form ? { body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: signal ? AbortSignal.any([t, signal]) : t });
  // Uzilib qolgan eski ulanishga tushsa, bir marta qayta uriniladi
  try { r = await go().catch((e) => { if (signal || Date.now() - at > 2000) throw e; return new Promise((w) => setTimeout(w, 400)).then(go); }); } catch { throw new TgError(0, 'Telegramga ulanib bo‘lmadi'); }
  const b: any = await r.json().catch(() => ({})); if (!b.ok) throw new TgError(b.error_code ?? r.status, b.description ?? `Telegram ${r.status}`, b.parameters?.retry_after ?? 0); return b.result;
}
export async function botConf(q: Q): Promise<{ token: string | null; config: Row }> {
  const [c] = await q("select config,secret from connections where key='bot'"); return { token: process.env.TELEGRAM_BOT_TOKEN || (c?.config.on && c.secret ? unseal<string>(c.secret) : null), config: c?.config ?? {} };
}
/** Bot bloklangan bo'lsa, xabarlar yana SMSga o'tsin. */
export async function forget(q: Q, chat: string) { await q('update bot_chats set blocked=true where chat_id=$1', [chat]); await q('update contacts set telegram_id=null where telegram_id=$1', [chat]); await q('update users set telegram_id=null where telegram_id=$1', [chat]); }

/** Tasdiqlangan raqam mijozga ham, shu raqamli xodimga ham bog'lanadi. Qaytadi: xodim bo'lsa ismi. */
async function bind(q: Q, chat: string, phone: string): Promise<string | undefined> { await linkTelegram(q, phone); await q('update users set telegram_id=null where telegram_id=$1 and phone<>$2', [chat, phone]); return (await q("update users set telegram_id=$1 where phone=$2 and status='active' returning name", [chat, phone]))[0]?.name; }

// ── Suhbat ──
type Item = { p: string; u: string; n: number }; type Btn = { text: string; callback_data?: string; url?: string };
type Chat = { chat_id: string; lang: 'uz' | 'ru' | ''; name: string; phone: string | null; cart: Item[]; step: '' | 'phone' | 'address' | 'confirm'; data: Row };
const MENU = { uz: ['🛍 Mahsulotlar', '🛒 Savat', '📦 Buyurtmalarim', '☎️ Aloqa'], ru: ['🛍 Каталог', '🛒 Корзина', '📦 Мои заказы', '☎️ Контакты'] }; const WHAT = ['list', 'cart', 'orders', 'contact'] as const;
const CMD: Record<string, (typeof WHAT)[number] | 'lang'> = { '/katalog': 'list', '/savat': 'cart', '/buyurtmalar': 'orders', '/aloqa': 'contact', '/til': 'lang' };
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); const MAX = 9999;
const RU: Record<string, string> = { OUT_OF_STOCK: 'Столько сейчас нет на складе. Уменьшите количество.', WAITING: 'По вашему номеру уже 5 заказов ждут подтверждения. Менеджер скоро позвонит.', MIN_ORDER: 'Меньше минимального заказа.', NO_PRICE: 'На товар ещё не указана цена.', NOT_FOUND: 'Товар снят с продажи.' };

class Talk {
  constructor(private db: Db, private token: string, private c: Chat, private msg: Row | null) {}
  private get q() { return this.db.q; } private t = (uz: string, ru: string) => (this.c.lang === 'ru' ? ru : uz); private get l() { return this.c.lang || 'uz'; }
  private call = async (m: string, b: object | FormData) => { try { return await tg(this.token, m, b); } catch (e) { if (e instanceof TgError && e.code === 429 && e.wait <= 10) { await new Promise((r) => setTimeout(r, e.wait * 1000)); return tg(this.token, m, b); } throw e; } };
  private menu = () => ({ keyboard: [[0, 1], [2, 3]].map((r) => r.map((i) => ({ text: MENU[this.l][i] }))), resize_keyboard: true, is_persistent: true });
  say = (text: string, kb?: object) => this.call('sendMessage', { chat_id: this.c.chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: kb ?? this.menu() });
  /** Tugma bosilganda yangi xabar yubormasdan o'sha xabar o'zgaradi. */
  private async show(text: string, rows: Btn[][]) {
    const reply_markup = { inline_keyboard: rows }; const m = this.msg; if (!m?.date || m.photo) return this.say(text, reply_markup);
    try { return await this.call('editMessageText', { chat_id: this.c.chat_id, message_id: m.message_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup }); } catch (e) { if (e instanceof TgError && e.code === 400) { if (/not modified/.test(e.message)) return; return this.say(text, reply_markup); } throw e; }
  }
  private unit = (u: string) => tr(UNIT_LABEL[u], this.l) || u; private name = (n: any) => tr(n, this.l); private sum = (v: string | number) => money(v, this.l);

  lang() { return this.show('Tilni tanlang\nВыберите язык', [[{ text: 'O‘zbekcha', callback_data: 'l:uz' }, { text: 'Русский', callback_data: 'l:ru' }]]); }
  hello() { return this.say(this.t(`<b>Amil Food</b>\n\nKraxmal, maltodekstrin va glitserin. Narx va qoldiq saytdagi bilan bir xil.\n\nMahsulot nomini yozib qidirsangiz ham bo‘ladi.`, `<b>Amil Food</b>\n\nКрахмал, мальтодекстрин и глицерин. Цены и остатки те же, что на сайте.\n\nМожно просто написать название товара.`)); }

  // ── Katalog ──
  async list(category?: string) {
    const cats = await this.q("select c.slug,c.name,count(p.id)::int n from categories c join products p on p.category_id=c.id and p.status='published' and 'bot'=any(p.channels) group by c.id order by c.sort"); const all = cats.reduce((a, x) => a + x.n, 0);
    if (!all) return this.say(this.t('Hozircha mahsulot qo‘yilmagan.', 'Товаров пока нет.'));
    if (!category && all > 12) return this.show(this.t('<b>Mahsulotlar</b>\nTurini tanlang yoki nomini yozing.', '<b>Каталог</b>\nВыберите раздел или напишите название.'), cats.map((x) => [{ text: `${this.name(x.name)} (${x.n})`, callback_data: `c:${x.slug}` }]));
    const rows = await findProducts(this.q, { category: category === '*' ? undefined : category, channel: 'bot' }, 60); const k = cats.find((x) => x.slug === category);
    return this.show(`<b>${esc(k ? this.name(k.name) : this.t('Mahsulotlar', 'Каталог'))}</b>\n${this.t('Birini tanlang yoki nomini yozing.', 'Выберите товар или напишите название.')}`, [...this.names(rows), ...(all > 12 ? [[{ text: this.t('◀️ Turlari', '◀️ Разделы'), callback_data: 'c' }]] : [])]);
  }
  private names = (rows: Row[]) => rows.map((p) => [{ text: `${this.name(p.name)}${p.stock === 'order' || p.stock === 'transit' ? `, ${this.t('hozir yo‘q', 'нет в наличии')}` : p.price ? `, ${this.sum(p.price)}` : ''}`, callback_data: `p:${p.id}` }]);
  async search(text: string) {
    const rows = await findProducts(this.q, { q: text.slice(0, 120), channel: 'bot' }, 10); const s = esc(text.slice(0, 60));
    if (!rows.length) return this.say(this.t(`“${s}” bo‘yicha hech narsa topilmadi. Boshqacha yozib ko‘ring yoki ro‘yxatdan tanlang.`, `По запросу «${s}» ничего не найдено. Напишите иначе или выберите из списка.`), { inline_keyboard: [[{ text: MENU[this.l][0]!, callback_data: 'c' }]] });
    if (rows.length === 1) return this.card(rows[0]!.id); return this.say(this.t(`“${s}” bo‘yicha topildi:`, `Найдено по запросу «${s}»:`), { inline_keyboard: this.names(rows) });
  }
  private async item(id: string, u?: string, n?: number) {
    const [p] = await findProducts(this.q, { id, channel: 'bot' }); if (!p) return null; const units = await unitsOf(this.q, id); if (!units.length) units.push({ unit: 'kg', factor: '1' }); const was = this.c.cart.find((x) => x.p === id);
    const one = units.find((x) => x.unit === (u ?? was?.u)) ?? units.find((x) => Number(x.factor) >= Number(p.min_order)) ?? units[0]!; const f = Number(one.factor); const free = Number(await freeKg(this.q, id)); const min = Math.max(1, Math.ceil(Number(p.min_order) / f)), max = Math.min(MAX, Math.floor(free / f)); const want = n ?? (was && was.u === one.unit ? was.n : min);
    return { p, units, unit: one.unit as string, f, min, max, n: Math.max(min, Math.min(want, Math.max(max, min))), cut: want > max, was, here: max >= min };
  }
  async card(id: string, u?: string, n?: number, edit = false) {
    const x = await this.item(id, u, n); if (!x) return this.say(this.t('Bu mahsulot sotuvdan olingan.', 'Этот товар снят с продажи.')); const { p } = x; this.c.data.last = { p: id, u: x.unit }; const one = this.unit(x.unit); const back = { text: MENU[this.l][0]!, callback_data: 'c' }, cart = { text: `${MENU[this.l][1]} (${this.c.cart.length})`, callback_data: 's' };
    const state = { in: this.t('✅ Omborda bor', '✅ В наличии'), low: this.t('🟡 Kam qoldi', '🟡 Осталось мало'), transit: this.t('🚚 Yo‘lda, hali kelmagan', '🚚 В пути'), order: this.t('Hozir omborda yo‘q', 'Сейчас нет на складе') }[x.here ? (p.stock === 'low' ? 'low' : 'in') : p.stock === 'transit' ? 'transit' : 'order'];
    const about = tr(p.summary, this.l).slice(0, 300); const text = [`<b>${esc(this.name(p.name))}</b>`, about && esc(about), '', p.price ? `<b>${this.sum(p.price)}</b> / 1 ${this.unit('kg')}${p.list_price !== p.price ? `  <s>${this.sum(p.list_price)}</s>` : ''}\n1 ${one} = ${kg(x.f, this.l)}, ${this.sum(D(p.price).mul(x.f).toString())}` : this.t('Narxi so‘rov bo‘yicha', 'Цена по запросу'), state, ...(x.here && p.price ? ['', this.t('Sonini tugma bilan tanlang yoki raqamini yozib yuboring.', 'Выберите количество кнопками или просто напишите число.')] : [])].join('\n').replace(/\n{3,}/g, '\n\n');
    const same = x.was?.u === x.unit && x.was.n === x.n; const cost = p.price ? this.sum(D(p.price).mul(x.f).mul(x.n).toString()) : '';
    const rows: Btn[][] = !p.price ? [[{ text: this.t('☎️ Narxini so‘rash', '☎️ Узнать цену'), callback_data: 'i' }]] : !x.here ? [[{ text: this.t('🔔 Kelganda xabar bering', '🔔 Сообщить о поступлении'), callback_data: `w:${id}` }]]
      : [[{ text: '➖', callback_data: `q:${id}:${x.unit}:${x.n - 1}` }, { text: `${x.n} ${one}`, callback_data: 'x' }, { text: '➕', callback_data: `q:${id}:${x.unit}:${x.n + 1}` }], ...(x.units.length > 1 ? [x.units.map((v) => ({ text: `${v.unit === x.unit ? '• ' : ''}${this.unit(v.unit)}, ${kg(v.factor, this.l)}`, callback_data: `q:${id}:${v.unit}:0` }))] : []), [same ? { text: this.t(`✅ Savatda: ${cost}`, `✅ В корзине: ${cost}`), callback_data: 's' } : { text: x.was ? this.t(`Savatni yangilash: ${cost}`, `Обновить корзину: ${cost}`) : this.t(`Savatga qo‘shish: ${cost}`, `В корзину: ${cost}`), callback_data: `a:${id}:${x.unit}:${x.n}` }]];
    rows.push(this.c.cart.length ? [back, cart] : [back]); const reply_markup = { inline_keyboard: rows }; const m = this.msg;
    if (edit && m?.date) { try { await this.call(m.photo ? 'editMessageCaption' : 'editMessageText', { chat_id: this.c.chat_id, message_id: m.message_id, [m.photo ? 'caption' : 'text']: text, parse_mode: 'HTML', reply_markup }); return x; } catch (e) { if (!(e instanceof TgError) || e.code !== 400) throw e; if (/not modified/.test(e.message)) return x; } }
    await this.photo(p.photo, text, reply_markup); return x;
  }
  /** Rasm Telegramga bir marta yuklanadi, keyin uning belgisi yuboriladi. Rasm bo'lmasa, matnning o'zi boradi. */
  private async photo(path: string | null, caption: string, reply_markup: object) {
    const base = { chat_id: this.c.chat_id, caption, parse_mode: 'HTML' }; const key = `${this.token.split(':')[0]}|${path}`; const [had] = await this.q('select file_id from bot_files where key=$1', [key]);
    if (had) try { return await this.call('sendPhoto', { ...base, photo: had.file_id, reply_markup }); } catch (e) { if (!(e instanceof TgError) || e.code !== 400) throw e; await this.q('delete from bot_files where key=$1', [key]); }
    let file: Blob | null = null; const up = /^\/api\/files\/([\w-]{36})$/.exec(path ?? ''), pack = /^\/pack\/([\w-]+)\.webp$/.exec(path ?? '');
    if (up) { const [f] = await this.q('select mime,bytes from files where id=$1', [up[1]]); if (f) file = new Blob([f.bytes], { type: f.mime }); } else if (pack) file = await readFile(new URL(`../assets/pack/${pack[1]}.jpg`, import.meta.url)).then((b) => new Blob([new Uint8Array(b)], { type: 'image/jpeg' }), () => null);
    if (file) try { const f = new FormData(); for (const [k, v] of Object.entries(base)) f.set(k, v); f.set('reply_markup', JSON.stringify(reply_markup)); f.set('photo', file, `rasm.${file.type.split('/')[1]}`); const r = await this.call('sendPhoto', f); const id = r?.photo?.at(-1)?.file_id; if (id) await this.q('insert into bot_files values ($1,$2) on conflict (key) do update set file_id=$2', [key, id]); return r; } catch (e) { if (!(e instanceof TgError) || e.code !== 400) throw e; }
    return this.say(caption, reply_markup);
  }
  async add(id: string, u: string, n: number): Promise<string> {
    const x = await this.item(id, u, n); if (!x || !x.p.price || !x.here) return this.t(`⚠️ ${x ? this.name(x.p.name) : 'Mahsulot'}: hozir omborda yo‘q`, `⚠️ ${x ? this.name(x.p.name) : 'Товар'}: сейчас нет на складе`).slice(0, 190); const i = this.c.cart.findIndex((v) => v.p === id); const it = { p: id, u: x.unit, n: x.n }; if (i < 0) { if (this.c.cart.length >= 40) return this.t('Savat to‘ldi', 'Корзина заполнена'); this.c.cart.push(it); } else this.c.cart[i] = it;
    return x.cut ? this.t(`Omborda hozir ${x.max} ${this.unit(x.unit)} bor`, `На складе сейчас ${x.max} ${this.unit(x.unit)}`) : this.t('Savatga qo‘shildi', 'Добавлено в корзину');
  }

  // ── Savat va buyurtma ──
  private quote = () => quoteOf(this.q, this.c.cart.map((x) => ({ productId: x.p, unit: x.u, qty: String(x.n) })));
  private bad = (l: Row) => l.gone || !l.price || !l.enough || l.belowMin;
  async cart(note = '') {
    this.c.step = ''; if (!this.c.cart.length) return this.show(`${note ? `${note}\n\n` : ''}${this.t('<b>Savat bo‘sh</b>\nMahsulotni tanlab, savatga qo‘shing.', '<b>Корзина пуста</b>\nВыберите товар и добавьте его.')}`, [[{ text: MENU[this.l][0]!, callback_data: 'c' }]]);
    const q = await this.quote(); const warn = q.lines.some(this.bad); const text = [note && `${note}\n`, `<b>${this.t('Savat', 'Корзина')}</b>`, '', ...q.lines.map((l, i) => `${i + 1}. <b>${esc(l.gone ? this.t('Sotuvdan olingan mahsulot', 'Снятый с продажи товар') : this.name(l.name))}</b>${l.gone ? '' : `\n${num(l.qty)} ${this.unit(l.unit)} = ${kg(l.kg, this.l)}, ${this.sum(l.sum)}`}${!l.gone && this.bad(l) ? `\n⚠️ ${!l.enough ? this.t('omborda hozircha buncha yo‘q', 'столько сейчас нет на складе') : this.t('bu miqdorda sotilmaydi', 'в таком количестве не продаётся')}` : ''}`), '', `<b>${this.t('Jami', 'Итого')}: ${this.sum(q.total)}</b>, ${kg(q.kg, this.l)}`, q.delivery.fee ? this.t(`Yetkazish ${this.sum(q.delivery.fee)}, ${this.sum(q.delivery.freeFrom)}dan boshlab bepul.`, `Доставка ${this.sum(q.delivery.fee)}, от ${this.sum(q.delivery.freeFrom)} бесплатно.`) : this.t('Yetkazish bepul.', 'Доставка бесплатная.')].filter((x, i) => x || i).join('\n');
    return this.show(text, [...this.c.cart.map((x, i) => [{ text: x.n > 1 ? '➖' : '🗑', callback_data: `n:${x.p}:${x.n - 1}` }, { text: `${i + 1}. ${x.n} ${this.unit(x.u)}`, callback_data: `p:${x.p}` }, { text: '➕', callback_data: `n:${x.p}:${x.n + 1}` }]), warn ? [] : [{ text: this.t('Buyurtma berish', 'Оформить заказ'), callback_data: 'o' }], [{ text: this.t('🛍 Yana qo‘shish', '🛍 Добавить ещё'), callback_data: 'c' }, { text: this.t('Bo‘shatish', 'Очистить'), callback_data: 'e' }]].filter((r) => r.length));
  }
  private async askPhone(next: string) {
    this.c.step = 'phone'; this.c.data.next = next; return this.say(this.t('Telefon raqamingiz kerak. Pastdagi tugmani bosing, raqamni yozish shart emas.', 'Нужен ваш номер телефона. Нажмите кнопку ниже, вводить номер не нужно.'), { keyboard: [[{ text: this.t('📱 Raqamimni yuborish', '📱 Отправить мой номер'), request_contact: true }], [{ text: this.t('Bekor qilish', 'Отмена') }]], resize_keyboard: true });
  }
  async phone(k: Row, from: number) {
    const p = zPhone.safeParse(k.phone_number); if (k.user_id !== from) return this.say(this.t('Boshqa odamning raqami bo‘lmaydi. “Raqamimni yuborish” tugmasini bosing.', 'Чужой номер не подойдёт. Нажмите кнопку «Отправить мой номер».'), { keyboard: [[{ text: this.t('📱 Raqamimni yuborish', '📱 Отправить мой номер'), request_contact: true }], [{ text: this.t('Bekor qilish', 'Отмена') }]], resize_keyboard: true });
    if (!p.success) return this.say(this.t('Hozircha faqat +998 bilan boshlanadigan raqamlar qabul qilinadi. Bizga qo‘ng‘iroq qiling, buyurtmani menejer yozadi.', 'Пока принимаем только номера +998. Позвоните нам, менеджер оформит заказ.'));
    this.c.phone = p.data; this.c.name = [k.first_name, k.last_name].filter(Boolean).join(' ').trim().slice(0, 120) || this.c.name; await this.q('update bot_chats set phone=$2,name=$3 where chat_id=$1', [this.c.chat_id, p.data, this.c.name]); const u = await bind(this.q, this.c.chat_id, p.data);
    const next = this.c.data.next; this.c.step = ''; delete this.c.data.next;
    await this.say(u ? this.t(`${esc(u)}, siz xodim sifatida ulandingiz. Ish xabarlari endi shu yerga keladi.`, `${esc(u)}, вы подключены как сотрудник. Рабочие уведомления будут приходить сюда.`) : this.t('Rahmat, raqamingiz saqlandi.', 'Спасибо, номер сохранён.')); this.msg = null; if (next === 'order') return this.order(); if (next === 'orders') return this.orders(); if (next) return this.wait(next);
  }
  async order() {
    if (!this.c.cart.length || (await this.quote()).lines.some(this.bad)) return this.cart(); if (!this.c.phone) return this.askPhone('order'); this.c.step = ''; const q = await this.quote(); this.c.data = { addr: this.c.data.addr, key: `bot:${this.c.chat_id}:${randomUUID()}` };
    return this.show(this.t('<b>Qanday olasiz?</b>', '<b>Как получите заказ?</b>'), [[{ text: this.t(`🚚 Yetkazib berish, ${q.delivery.fee ? this.sum(q.delivery.fee) : 'bepul'}`, `🚚 Доставка, ${q.delivery.fee ? this.sum(q.delivery.fee) : 'бесплатно'}`), callback_data: 'd:delivery' }], [{ text: this.t('🏬 O‘zim olib ketaman, bepul', '🏬 Самовывоз, бесплатно'), callback_data: 'd:pickup' }], [{ text: this.t('◀️ Savat', '◀️ Корзина'), callback_data: 's' }]]);
  }
  async delivery(v: 'delivery' | 'pickup') {
    if (!this.c.data.key) return this.order(); this.c.data.delivery = v; if (v === 'pickup') { delete this.c.data.address; return this.pay(); } this.c.step = 'address'; const old = this.c.data.addr;
    return this.say(this.t('<b>Qayerga olib boramiz?</b>\nManzilni yozing yoki joylashuvingizni yuboring.', '<b>Куда доставить?</b>\nНапишите адрес или отправьте геолокацию.'), { keyboard: [[{ text: this.t('📍 Joylashuvimni yuborish', '📍 Отправить геолокацию'), request_location: true }], ...(old ? [[{ text: this.old() }]] : []), [{ text: this.t('Bekor qilish', 'Отмена') }]], resize_keyboard: true });
  }
  /** Oldin yuborilgan joylashuv tugmada raqamlar emas, oddiy so'z bo'lib turadi. */
  private old = () => (/^(Joylashuv|Геолокация): /.test(this.c.data.addr ?? '') ? this.t('📍 Oldingi joyga', '📍 Туда же, что и раньше') : (this.c.data.addr as string));
  async address(text: string) { if (this.c.data.addr && text === this.old()) text = this.c.data.addr; if (text.length < 5) return this.say(this.t('Manzilni to‘liqroq yozing: tuman, ko‘cha, uy.', 'Напишите адрес подробнее: район, улица, дом.'), { keyboard: [[{ text: this.t('Bekor qilish', 'Отмена') }]], resize_keyboard: true }); this.c.data.address = text.slice(0, 400); this.c.data.addr = this.c.data.address; this.c.step = ''; await this.say(this.t('Manzil yozildi.', 'Адрес записан.')); this.msg = null; return this.pay(); }
  private pay() { return this.show(this.t('<b>Qanday to‘laysiz?</b>', '<b>Как оплатите?</b>'), [[{ text: this.t('Naqd yoki karta, olganda', 'Наличные или карта при получении'), callback_data: 'm:cash' }], [{ text: this.t('Bank o‘tkazmasi', 'Банковский перевод'), callback_data: 'm:transfer' }], [{ text: this.t('◀️ Savat', '◀️ Корзина'), callback_data: 's' }]]); }
  async confirm(method?: 'cash' | 'transfer', note = '') {
    const d = this.c.data; if (method) d.method = method; if (!d.key || !d.delivery || !d.method) return this.order(); const q = await this.quote(); if (!q.lines.length || q.lines.some(this.bad)) return this.cart(); this.c.step = 'confirm'; d.exp = Object.fromEntries(q.lines.map((l) => [l.productId, l.price])); const fee = d.delivery === 'delivery' ? q.delivery.fee : 0;
    return this.show([note && `${note}\n`, `<b>${this.t('Buyurtmani tekshiring', 'Проверьте заказ')}</b>`, '', ...q.lines.map((l) => `${esc(this.name(l.name))}\n${num(l.qty)} ${this.unit(l.unit)} = ${kg(l.kg, this.l)}, ${this.sum(l.sum)}`), '', d.delivery === 'delivery' ? `${this.t('Yetkazish', 'Доставка')}: ${fee ? this.sum(fee) : this.t('bepul', 'бесплатно')}\n📍 ${esc(d.address)}` : this.t('🏬 O‘zingiz olib ketasiz', '🏬 Самовывоз'), d.method === 'cash' ? this.t('💵 Naqd yoki karta, olganda', '💵 Наличные или карта при получении') : this.t('🏦 Bank o‘tkazmasi', '🏦 Банковский перевод'), `📞 ${this.c.phone}`, ...(d.comment ? [`💬 ${esc(d.comment)}`] : []), '', `<b>${this.t('Jami', 'Итого')}: ${this.sum(D(q.total).plus(fee).toString())}</b>`, ...(d.comment ? [] : ['', this.t('Izohingiz bo‘lsa, yozib yuboring.', 'Если есть комментарий, просто напишите его.')])].filter((x, i) => x || i).join('\n'), [[{ text: this.t('✅ Buyurtma beraman', '✅ Подтверждаю заказ'), callback_data: 'y' }], [{ text: this.t('◀️ Savat', '◀️ Корзина'), callback_data: 's' }]]);
  }
  async place() {
    const d = this.c.data; if (!this.c.phone || !d.key || !d.delivery || !d.method || !this.c.cart.length) return this.cart();
    try {
      const o = await this.db.tx((q) => placeOrder(q, { name: this.c.name.length > 1 ? this.c.name : 'Telegram mijozi', phone: this.c.phone!, lang: this.l, lines: this.c.cart.map((x) => ({ productId: x.p, unit: x.u, qty: String(x.n), expected: d.exp?.[x.p] ?? undefined })), method: d.method, delivery: d.delivery, address: d.delivery === 'delivery' ? d.address : undefined, comment: d.comment, channel: 'bot', key: d.key }));
      this.c.cart = []; this.c.step = ''; this.c.data = { addr: d.addr }; const h = await setting(this.q, 'reserve_hours', 24);
      return this.show(this.t(`<b>Buyurtmangiz qabul qilindi</b>\n\nRaqami: <b>${o.no}</b>\nJami: <b>${this.sum(o.total)}</b>\n\nMenejer ${this.c.phone} raqamiga qo‘ng‘iroq qilib tasdiqlaydi. Mahsulot ${h} soat siz uchun band turadi. Holati o‘zgarsa, shu yerga yozamiz.`, `<b>Заказ принят</b>\n\nНомер: <b>${o.no}</b>\nИтого: <b>${this.sum(o.total)}</b>\n\nМенеджер позвонит на ${this.c.phone} и подтвердит. Товар забронирован на ${h} ч. Если статус изменится, напишем сюда.`), [[{ text: MENU[this.l][2]!, callback_data: 'h' }]]);
    } catch (e: any) {
      if (!e?.getStatus) throw e; const b = e.getResponse(); if (b.code === 'PRICE_CHANGED') return this.confirm(undefined, this.t('⚠️ Narx yangilandi, qayta tekshiring.', '⚠️ Цена обновилась, проверьте ещё раз.')); return this.cart(`⚠️ ${esc(this.c.lang === 'ru' ? RU[b.code] ?? 'Не получилось оформить. Попробуйте ещё раз.' : b.message)}`);
    }
  }

  // ── Buyurtmalarim ──
  /** Faqat Telegram tasdiqlagan raqam egasining buyurtmalari. Qarz va hujjatlar bu yerda ko'rsatilmaydi. */
  private mine = (w = '', v: unknown[] = []) => this.q(`select o.id,o.no,o.status,o.total,o.created_at from orders o join contacts c on c.phone=$1 and c.active and c.company_id=o.company_id where o.channel<>'pos' ${w} order by o.created_at desc limit 5`, [this.c.phone, ...v]);
  async orders() {
    if (!this.c.phone) return this.askPhone('orders'); const rows = await this.mine(); if (!rows.length) return this.show(this.t('<b>Buyurtmalar yo‘q</b>\nBirinchi buyurtmangizni bering.', '<b>Заказов пока нет</b>\nОформите первый заказ.'), [[{ text: MENU[this.l][0]!, callback_data: 'c' }]]);
    const it = await this.q('select i.order_id,i.unit,i.unit_qty,p.name from order_items i join products p on p.id=i.product_id where i.order_id=any($1) order by p.sort', [rows.map((r) => r.id)]);
    return this.show([`<b>${this.t('Oxirgi buyurtmalaringiz', 'Ваши последние заказы')}</b>`, ...rows.map((o) => `\n<b>${o.no}</b>, ${new Date(o.created_at).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' })}\n${it.filter((x) => x.order_id === o.id).map((x) => `${esc(this.name(x.name))}, ${num(x.unit_qty)} ${this.unit(x.unit)}`).join('\n')}\n${this.sum(o.total)}, <i>${tr(ORDER_STATUS[o.status], this.l)}</i>`)].join('\n'), rows.map((o) => [{ text: this.t(`🔁 ${o.no} ni takrorlash`, `🔁 Повторить ${o.no}`), callback_data: `r:${o.id}` }]));
  }
  async repeat(id: string) {
    if (!this.c.phone || !(await this.mine('and o.id=$2', [id])).length) return this.orders(); const items = await this.q('select product_id,unit,unit_qty from order_items where order_id=$1', [id]); let miss = 0; this.c.cart = [];
    for (const i of items) { const x = await this.item(i.product_id, i.unit, Math.ceil(Number(i.unit_qty))); if (!x || !x.here || !x.p.price) { miss++; continue; } this.c.cart.push({ p: i.product_id, u: x.unit, n: x.n }); if (x.cut) miss++; }
    this.msg = null; return this.cart(miss ? this.t('⚠️ Ba’zi mahsulot hozir yetarli emas, savatga bori qo‘yildi.', '⚠️ Часть товаров сейчас в нехватке, в корзине то, что есть.') : '');
  }
  async wait(id: string) { if (!this.c.phone) return this.askPhone(id); const [p] = await this.q('select name from products where id=$1', [id]); if (!p) return; await this.q('insert into stock_subscriptions(product_id,phone) values ($1,$2) on conflict (product_id,phone) do update set notified_at=null', [id, this.c.phone]); return this.say(this.t(`${esc(this.name(p.name))} kelishi bilan shu yerga yozamiz.`, `Напишем сюда, как только ${esc(this.name(p.name))} поступит на склад.`)); }
  async contact() {
    const [a, b, c, d] = [await setting(this.q, 'phone', ''), await setting(this.q, 'phone2', ''), await setting(this.q, 'telegram', ''), await setting(this.q, 'address', {})]; const url = String(c).replace(/^@/, 'https://t.me/');
    return this.show([`<b>${this.t('Aloqa', 'Контакты')}</b>`, '', ...[a, b].filter(Boolean).map((x) => `📞 ${x}`), ...(tr(d as any, this.l) ? [`📍 ${esc(tr(d as any, this.l))}`] : [])].join('\n'), [...(/^https:\/\/t\.me\//.test(url) ? [[{ text: this.t('Menejerga yozish', 'Написать менеджеру'), url }]] : []), [this.c.lang === 'ru' ? { text: 'O‘zbekcha', callback_data: 'l:uz' } : { text: 'Русский', callback_data: 'l:ru' }]]);
  }

  /** Oddiy xabar: menyu, buyruq, raqam, manzil, izoh yoki qidiruv. */
  async text(m: Row) {
    const c = this.c; if (m.contact) return c.lang ? this.phone(m.contact, m.from?.id) : this.lang(); const s = String(m.text ?? '').trim(); const [cmd, arg] = s.split(/[\s@]+/, 2);
    if (cmd === '/start' && arg && c.lang) { const [p] = await this.q("select id from products where slug=$1 and status='published'", [arg.slice(0, 64)]); if (p) return this.card(p.id); } if (!c.lang) return this.lang(); if (cmd === '/start') { c.step = ''; return this.hello(); }
    const w = CMD[cmd!] ?? WHAT[[...MENU.uz, ...MENU.ru].indexOf(s) % 4]; if (w) { c.step = ''; return this[w](); } if (['Bekor qilish', 'Отмена'].includes(s)) { c.step = ''; await this.say(this.t('Bekor qilindi.', 'Отменено.')); return c.cart.length ? this.cart() : undefined; }
    if (c.step === 'phone') return this.askPhone(c.data.next); if (c.step === 'address') return m.location ? this.address(`${this.t('Joylashuv', 'Геолокация')}: ${Number(m.location.latitude).toFixed(6)}, ${Number(m.location.longitude).toFixed(6)}`) : s ? this.address(s) : undefined; if (!s) return this.hello(); if (c.step === 'confirm') { c.data.comment = s.slice(0, 500); return this.confirm(); }
    const last = c.data.last; if (/^\d{1,4}$/.test(s) && last && Number(s) > 0) { const note = await this.add(last.p, last.u, Number(s)); return this.cart(esc(note)); } return this.search(s);
  }
  /** Tugma. Qaytgan matn tepada bir lahza ko'rinadi. */
  async tap(data: string): Promise<string | void> {
    const [k, a = '', b = '', n = ''] = data.split(':'); if (k === 'l') { this.c.lang = a === 'ru' ? 'ru' : 'uz'; await this.hello(); return; } if (!this.c.lang) { await this.lang(); return; } if (!['y', 'x'].includes(k!)) this.c.step = '';
    if (k === 'c') await this.list(a || undefined); else if (k === 'p') await this.card(a); else if (k === 'x') return this.t('Sonini raqam bilan yozib yuborsangiz ham bo‘ladi', 'Можно просто написать число'); else if (k === 's') await this.cart(); else if (k === 'i') await this.contact(); else if (k === 'o') await this.order(); else if (k === 'h') await this.orders(); else if (k === 'r') await this.repeat(a); else if (k === 'w') await this.wait(a); else if (k === 'y') await this.place();
    else if (k === 'q') { const x = await this.card(a, b, Number(n) || undefined, true); if (x && 'cut' in x && x.cut) return this.t(`Omborda hozir ${x.max} ${this.unit(x.unit)} bor`, `На складе сейчас ${x.max} ${this.unit(x.unit)}`); if (x && 'min' in x && n !== '0' && Number(n) < x.min) return this.t(`Eng kami ${x.min} ${this.unit(x.unit)}`, `Минимум ${x.min} ${this.unit(x.unit)}`); }
    else if (k === 'a') { const note = await this.add(a, b, Number(n)); await this.card(a, b, undefined, true); return note; }
    else if (k === 'n') { const i = this.c.cart.findIndex((x) => x.p === a); let note = ''; if (i >= 0) { if (Number(b) < 1) this.c.cart.splice(i, 1); else note = await this.add(a, this.c.cart[i]!.u, Number(b)); } await this.cart(); return /\d/.test(note) ? note : undefined; }
    else if (k === 'e') await this.show(this.t('<b>Savat bo‘shatilsinmi?</b>', '<b>Очистить корзину?</b>'), [[{ text: this.t('Ha, bo‘shatilsin', 'Да, очистить'), callback_data: 'z' }, { text: this.t('Yo‘q', 'Нет'), callback_data: 's' }]]); else if (k === 'z') { this.c.cart = []; await this.cart(); }
    else if (k === 'd') await this.delivery(a === 'pickup' ? 'pickup' : 'delivery'); else if (k === 'm') await this.confirm(a === 'transfer' ? 'transfer' : 'cash');
  }
}

/** Bitta hodisa. Suhbat holati bazada turadi, shuning uchun server qayta yonsa ham savat yo'qolmaydi. */
export async function handle(db: Db, token: string, u: Row) {
  const own = u.my_chat_member; if (own) { const id = String(own.chat.id); if (own.chat.type !== 'private') return; if (['kicked', 'left'].includes(own.new_chat_member?.status)) return forget(db.q, id); const [b] = await db.q('update bot_chats set blocked=false where chat_id=$1 returning phone', [id]); if (b?.phone) await bind(db.q, id, b.phone); return; }
  const cb = u.callback_query; const m = cb?.message ?? u.message; if (!m || m.chat?.type !== 'private') return; const from = cb?.from ?? m.from; const id = String(m.chat.id);
  const [c] = await db.q("insert into bot_chats(chat_id,name) values ($1,$2) on conflict (chat_id) do update set seen_at=now(),blocked=false returning chat_id,lang,name,phone,cart,step,data", [id, [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 120)]); const chat = c as Chat; const talk = new Talk(db, token, chat, cb ? m : null); let note: string | void = undefined;
  try { if (cb) note = await talk.tap(String(cb.data ?? '')); else await talk.text(m); }
  catch (e: any) { if (e instanceof TgError && e.code === 403) return forget(db.q, id); console.error('[bot]', e instanceof Error ? e.message : e); await talk.say(chat.lang === 'ru' ? 'Что-то пошло не так. Попробуйте ещё раз.' : 'Nimadir xato ketdi. Qaytadan urinib ko‘ring.').catch(() => {}); }
  finally { await db.q('update bot_chats set lang=$2,cart=$3,step=$4,data=$5 where chat_id=$1', [id, chat.lang, JSON.stringify(chat.cart), chat.step, JSON.stringify(chat.data)]); if (cb) await tg(token, 'answerCallbackQuery', { callback_query_id: cb.id, ...(note ? { text: note } : {}) }).catch(() => {}); }
}

// ── Ishga tushirish ──
/** Sayt https manzilda bo'lsa, botda “Do‘kon” tugmasi chiqadi va sayt Telegram ichida ochiladi (Mini App). */
const shopButton = (token: string) => { const site = process.env.SITE_URL ?? ''; return tg(token, 'setChatMenuButton', { menu_button: site.startsWith('https://') ? { type: 'web_app', text: 'Do‘kon', web_app: { url: `${site}/uz/katalog` } } : { type: 'commands' } }); };
let wake = () => {}; export const wakeBot = () => wake();
/** Telegramdan xabarlarni so'rab turadi: domen ham, ochiq port ham kerak emas. */
export function startBot(db: Db) {
  let stop = false, off = 0, now = '', ctl = new AbortController(); const nap = (ms: number) => new Promise<void>((r) => { const s = ctl.signal; if (s.aborted) return r(); const i = setTimeout(r, ms); s.addEventListener('abort', () => { clearTimeout(i); r(); }, { once: true }); });
  const mark = (error: string | null, on = true) => db.q("update connections set config=config||jsonb_build_object('error',$1::text)||(case when $2 then '{}'::jsonb else '{\"on\":false}'::jsonb end) where key='bot' and (config->>'error' is distinct from $1 or not $2)", [error, on]); wake = () => ctl.abort();
  const run = async () => { while (!stop) { ctl = new AbortController(); try {
    const { token } = await botConf(db.q); if (!token) { await nap(30000); continue; } if (token !== now) { now = token; off = 0; await shopButton(token).catch(() => {}); }
    const ups: Row[] = await tg(token, 'getUpdates', { offset: off, timeout: 25, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }, 35000, ctl.signal); await mark(null); if (!ups.length) continue;
    const by = new Map<unknown, Row[]>(); for (const u of ups) { const k = (u.callback_query?.message ?? u.message ?? u.my_chat_member)?.chat?.id ?? 0; by.set(k, [...(by.get(k) ?? []), u]); } await Promise.all([...by.values()].map(async (l) => { for (const u of l) await handle(db, token, u).catch((e) => console.error('[bot]', e?.message ?? e)); })); off = ups.at(-1)!.update_id + 1;
  } catch (e) { if (stop || ctl.signal.aborted) continue; const t = e instanceof TgError ? e : null; if (t && [401, 404].includes(t.code)) { await mark('Telegram tokenni qabul qilmadi. BotFather’dan yangisini oling', false).catch(() => {}); continue; } if (t?.code !== 409) console.error('[bot]', e instanceof Error ? e.message : e); await mark(t?.message ?? 'Telegramga ulanib bo‘lmadi').catch(() => {}); await nap((t?.wait || 5) * 1000); } } };
  void run(); return () => { stop = true; ctl.abort(); };
}
/** Yangi token: tekshiriladi, buyruqlar va tanishtiruv matni qo'yiladi. */
export async function setupBot(token: string): Promise<{ id: number; username: string; name: string }> {
  const me = await tg(token, 'getMe'); await tg(token, 'deleteWebhook'); const cmd = (d: string[]) => ['katalog', 'savat', 'buyurtmalar', 'aloqa', 'til'].map((command, i) => ({ command, description: d[i] }));
  await tg(token, 'setMyCommands', { commands: cmd(['Mahsulotlar', 'Savat', 'Buyurtmalarim', 'Aloqa', 'Tilni almashtirish']) }); await tg(token, 'setMyCommands', { commands: cmd(['Каталог', 'Корзина', 'Мои заказы', 'Контакты', 'Сменить язык']), language_code: 'ru' });
  await tg(token, 'setMyDescription', { description: 'Amil Food: kraxmal, maltodekstrin va glitserin. Narxni ko‘ring va buyurtma bering.\n\nКрахмал, мальтодекстрин и глицерин. Цены и заказ.' });
  return { id: me.id, username: me.username, name: me.first_name };
}
