-- Kirim qaysi birlikda yozilgani (5 bochka, 2 tonna) saqlanadi. Qoldiq avvalgidek kiloda yuradi.
alter table stock_doc_lines add column unit text, add column unit_qty numeric(18,6), add column unit_kg numeric(18,6);
-- O'chirilgan xodim ro'yxatdan yo'qoladi, eski chek va tarixda ismi qoladi.
alter table users add column deleted_at timestamptz;
