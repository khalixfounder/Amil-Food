-- Tovar kirimi kimdan kelgani va puli: hisobdan to'langan yoki qarzga olingan. Xarajat emas: tannarx mahsulot sotilganda foydadan ayriladi.
alter table stock_docs add column supplier_id uuid references suppliers(id), add column payment_id uuid references payments(id), add column invoice_id uuid references invoices(id);
