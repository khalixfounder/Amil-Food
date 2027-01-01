# Amil Food

Kraxmal, maltodekstrin va glitserin sotadigan kompaniya uchun sayt va ichki boshqaruv dasturi. Ikkalasi bitta manzilda turadi: mijoz saytdan buyurtma beradi, xodimlar “Kompaniya kabineti”da ishlaydi.

## Ishga tushirish

Kerak: Node.js 20.19 yoki undan yangi, PostgreSQL 18 (`brew install postgresql@18`).

```bash
npm install
npm run dev
```

| Nima | Manzil |
| --- | --- |
| Sayt | http://localhost:4200 |
| Kabinet | http://localhost:4200/uz/boshqaruv |
| API | http://localhost:4250/api |

`npm run dev` bazani `.data` papkasida o‘zi yaratadi va namuna ma’lumot yozadi. Namuna xodimlar: `+998 90 000 00 01` dan `08` gacha, parol `amil-demo-2026`. Sinov rejimida SMS yuborilmaydi, kirish kodi ekranda o‘zi chiqadi.

```bash
npm test
npm run typecheck
npm run build
```

Testlar haqiqiy PostgreSQL ustida, alohida `amil_test_*` bazalarida yuradi va ishchi bazaga tegmaydi.

## Qanday ishlaydi

**Sayt** o‘zbek, rus va ingliz tillarida. Mijoz ro‘yxatdan o‘tmaydi: ism va telefon yozib buyurtma beradi. Buyurtma kabinetdagi “Buyurtmalar”ga tushadi, mijozning o‘zi “Mijozlar” ro‘yxatiga qo‘shiladi. Telefon raqami bir xil bo‘lsa, yangi mijoz ochilmaydi.

**Kabinet** “Oddiy” ko‘rinishda ochiladi: Bosh oyna, Mahsulotlar, Buyurtmalar, Kassa, So‘rovlar, Mijozlar, Qarzlar, Ombor, Pul va xarajat, Xodimlar, Sozlamalar. Har xodim faqat o‘z lavozimiga ochilgan bo‘limlarni ko‘radi. “Tasdiqlar” faqat ruxsat kutayotgan so‘rov bo‘lsa chiqadi.

Grafik va tahlil, Hisobotlar, Xaridlar, Yetkazish, Soliq va 1C, Maxsus narxlar, Dollar bilan ishlash, Partiya va muddat, Omborlararo ko‘chirish boshida yashirin turadi. Super Admin ularni “Sozlamalar → Funksiyalar”da bittalab yoki “To‘liq” tugmasi bilan yoqadi. O‘chirilgan funksiyaning ma’lumoti o‘chmaydi.

- Yangi mahsulot “Saytga chiqarish” yoqilsa darrov saytda ko‘rinadi, o‘chirilsa faqat kabinetda turadi.
- Asosiy ish quroli telefon. Bosh oynada to‘rtta tez tugma bor: Savdo qilish, Tovar keldi, To‘lov olish, Xarajat yozish. Telefonda ro‘yxatlar ixcham, kompyuterda batafsil chiqadi.
- Yangi mahsulot uchun nom, toifa, qadoq va narx yetarli. Qolgani “Qo‘shimcha ma’lumot” ichida, keyin ham to‘ldirsa bo‘ladi.
- “Savdo qilish”da hamma mahsulot suratli katakchalarda chiqadi, ustida qoldig‘i. Smena birinchi mahsulot bosilganda so‘raladi. Chek 80 mm printerga mos, pastida shtrix-kodi bor.
- “Cheklar” alohida bo‘lim: davr jami, to‘lov turlari, qidiruv, chop etish, qaytarish va bekor qilish.
- Yangi yuk kelsa, Ombordagi “Tovar keldi” yoki mahsulot yonidagi “+” bosiladi. Kilogramm, tonna, qop, bochka va litrda yozsa bo‘ladi, qoldiq kiloda yuradi. Bochka va litrning og‘irligi bir marta yoziladi, keyin o‘zi chiqadi.
- Kelgan mahsulotning puli shu yerning o‘zida yoziladi: hozir to‘landi (hisobdan chiqadi), qarzga olindi (“Yetkazib beruvchiga qarz”ga tushadi) yoki yozilmasin. Bu pul xarajat hisoblanmaydi: tannarx mahsulot sotilganda foydadan ayriladi, shuning uchun ikki marta ayrilmaydi.
- Shtrix-kod telefon kamerasi bilan o‘qiladi. Jonli kamera faqat `https` manzilda ochiladi, boshqa joyda kod suratga olinadi.
- Chek mijozga Telegram orqali yuboriladi: matn tayyor turadi, yuborishni xodim o‘zi bosadi. Buning uchun bot kerak emas.
- Xato yozilgan xarajat, to‘lov, kirim yoki o‘tkazma “Pul va xarajat”da bekor qilinadi. Yozuv o‘chmaydi: teskari yozuv tushadi, qarz qayta ochiladi. Xodim faqat bugungi o‘z yozuvini, Rahbar istalganini bekor qiladi.
- Super Admin mijozni o‘chiradi va takror yozilganlarini birlashtiradi.
- Smenani yopish, kirim, pul yozuvi, tasdiq kabi muhim amallardan oldin dastur qayta so‘raydi.
- Inventarizatsiyada har mahsulotga bitta son yoziladi. Yozilmagani o‘zgarmaydi, sanagandan keyingi savdo farqqa qo‘shilmaydi. Super Adminniki darrov, boshqa xodimniki Rahbar tasdig‘idan keyin kuchga kiradi.
- Mahsulot va xodimni faqat Super Admin butunlay o‘chiradi. Eski chek va hisobotlarda nomi qoladi. Smenasi ochiq yoki zimmasida naqd puli bor xodim o‘chmaydi.
- Mijozlar va Qarzlar alohida bo‘lim: birida aloqa, buyurtma va shaxsiy narx, ikkinchisida hisob, to‘lov, va’da va limit.
- Har xodim o‘z telefoni va parolini o‘zi almashtiradi. Super Admin istalgan xodimning ma’lumoti va parolini o‘zgartiradi.
- Excel va hisobot PDF fayllarini faqat Super Admin yuklab oladi. Buni server ham tekshiradi, har yuklash tarixga yoziladi.
- Limitdan katta chegirma, nasiya yoki xarajat Rahbar tasdig‘ini kutadi.

## Tuzilishi

```
apps/web         Sayt va kabinet (Next.js)
apps/api         API, hisob-kitob, Excel va PDF (NestJS, PostgreSQL)
packages/shared  Ikkalasi ishlatadigan umumiy qoidalar
scripts          Lokal baza va ishga tushirish
```

## Serverga qo‘yish

| O‘zgaruvchi | Vazifasi |
| --- | --- |
| `NODE_ENV=production` | Kirish kodi ekranda chiqmaydi, namuna ma’lumot yozilmaydi |
| `DATABASE_URL` | PostgreSQL manzili |
| `ADMIN_PHONE`, `ADMIN_PASSWORD` | Birinchi Super Admin, parol kamida 12 belgi. `npm run seed -w @amil/api` bir marta yaratadi |
| `SITE_URL` | Saytning tashqi manzili |
| `API_URL` | Sayt API’ni qayerdan oladi. Yig‘ish (`build`) paytida ham kerak |
| `API_PORT`, `API_HOST` | API porti va manzili, odatda `4250` va `127.0.0.1` |
| `SECRET_KEY` | Didox, kassa, 1C va bot kalitlarini bazada shifrlash uchun uzun tasodifiy matn. Almashtirilsa, kalitlar qayta kiritiladi |
| `ESKIZ_TOKEN`, `ESKIZ_FROM` | SMS yuborish (Eskiz). Bularsiz xodim kabinetga kira olmaydi |
| `TELEGRAM_BOT_TOKEN` | Shart emas: bot kaliti odatda kabinetda kiritiladi. Bu yerga yozilsa, kabinetdagisi o‘rniga shu ishlaydi |
| `PG_BIN` | `pg_dump` turgan papka, o‘zi topilmasa |
| `BACKUP_DIR` | Zaxira nusxalar papkasi, odatda `.data/zaxira` |
| `PDF_FONT` | Kirill harfli TTF shrift yo‘li, serverda Arial yoki DejaVu bo‘lmasa |

Ishga tushirish: `npm run build`, keyin `npm start -w @amil/api` va `npm start -w @amil/web`. Baza jadvallari API yonganda o‘zi yangilanadi.

## Soliq va 1C

Bo‘lim “Sozlamalar → Funksiyalar”da yoqiladi, ulanishlar “Soliq va 1C → Ulanish”da kiritiladi.

- **Elektron hisob-faktura** Didox orqali. Didox bergan hamkor kaliti va kompaniya paroli kerak. Kabinet hujjatni tayyorlab yuboradi, E-IMZO bilan imzolash Didox’ning o‘zida qilinadi.
- **Fiskal chek** uchun soliqda ro‘yxatdan o‘tgan kassa kerak. Kassa dasturi ulansa, chek o‘zi ketadi. Ulanmasa, kassa chiqargan chekning QR kodi savdoga biriktiriladi.
- **1C** bilan CommerceML almashinuvi: 1C’dagi “Обмен с сайтом” sozlamasiga `<sayt>/api/1c_exchange` manzili va kabinetda berilgan login-parol yoziladi.

Uchala ulanish soxta serverlar bilan sinalgan. Haqiqiy kalitlar bilan hali sinalmagan.

## Zaxira nusxa va tiklash

Baza har kuni bir marta o‘zi nusxalanadi (`pg_dump`), oxirgi 14 tasi `.data/zaxira` papkasida turadi. Super Admin “Sozlamalar → Zaxira nusxa”da holatini ko‘radi, hozir nusxa oladi va yuklab oladi. Nusxa ichida hamma ma’lumot bor, begonaga berilmaydi.

Tiklash uchun dasturni to‘xtatib (`Ctrl+C`), quyidagini bajaring. Hozirgi holat avval alohida saqlanadi, xato chiqsa baza o‘zgarmaydi.

```bash
npm run restore -- .data/zaxira/amil-2027-01-01-0900.dump
```

`SECRET_KEY` yoki `.data/secret.key` nusxaga kirmaydi, uni alohida saqlang: usiz Didox, kassa, 1C va bot kalitlari qayta kiritiladi.

## Telegram savdo boti

Mijoz botda mahsulotlarni ko‘radi, qidiradi, savatga yig‘adi va buyurtma beradi. Katalog, narx, qoldiq va buyurtmalar navbati sayt bilan bitta, alohida baza yo‘q. O‘zbekcha va ruscha ishlaydi.

Ulash (faqat Super Admin): Telegramda `@BotFather`ga `/newbot` yoziladi, u bergan kod “Sozlamalar → Telegram bot”ga qo‘yiladi. Kod bazada shifrlanib turadi va qayta ko‘rsatilmaydi.

- Bot Telegramdan xabarlarni o‘zi so‘rab turadi, shuning uchun domen va ochiq port kerak emas. Dastur turgan kompyuter o‘chsa yoki uxlab qolsa, bot ham javob bermaydi.
- Bitta kod bilan bir vaqtda faqat bitta server ishlasin.
- Telefon raqami faqat “Raqamimni yuborish” tugmasi orqali olinadi, ya’ni uni Telegram tasdiqlaydi. Mijoz faqat o‘z buyurtmalarini ko‘radi, qarz va hujjatlar botda yo‘q.
- Raqami tasdiqlangan mijozga buyurtma holati, xodimga esa yangi buyurtma xabari Telegramda boradi.
- `SITE_URL` `https` bo‘lsa, botda “Do‘kon” tugmasi chiqadi va sayt Telegram ichida ochiladi (Mini App).
- Mahsulotni botdan olib qo‘yish: mahsulot sahifasida “Qayerda sotiladi”dan Telegram o‘chiriladi.
- Qadoq suratlarining bot uchun nusxasi `apps/api/assets/pack` ichida, chunki Telegram shaffof fonni ko‘rsatmaydi.

## Hali qilinmagan

Payme, Click va Uzum to‘lovi, Uzum Market kabi tashqi marketpleyslar bilan ulanish, xodimlar va rahbar uchun alohida botlar. To‘lov xizmatlari uchun shartnoma va kalitlar kerak. Fiskal kassa ulanmaguncha kassa cheki ichki chek hisoblanadi.

## Litsenziyalar

Shrift: Onest (SIL Open Font License). Ikonkalar: Lucide (ISC). Shtrix-kod o‘qigich: barcode-detector va zxing-wasm (MIT).
