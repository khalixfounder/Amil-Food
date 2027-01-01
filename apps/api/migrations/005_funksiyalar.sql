-- Telefonda kam ishlatiladigan joylar ham alohida yoqiladi. Boshida yashirin turadi, ma'lumotga tegmaydi.
insert into modules(key,name,enabled) values ('stats','{"uz":"Grafik va tahlil","ru":"Графики и аналитика"}',false),('prices','{"uz":"Maxsus narxlar","ru":"Особые цены"}',false),('usd','{"uz":"Dollar bilan ishlash","ru":"Работа с долларом"}',false) on conflict do nothing;
