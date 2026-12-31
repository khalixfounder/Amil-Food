-- Soliq va 1C: fiskal cheklar, elektron hisob-fakturalar, 1C bilan almashinuv.
alter table products add column mxik_name text, add column package_code text, add column package_name text,
  add column package_kg numeric(18,6) not null default 1 check (package_kg > 0), add column origin smallint not null default 2 check (origin in (1,2)), add column ext_id text unique, add column deleted_at timestamptz;
alter table companies add column legal_name text, add column vat_code text, add column vat_status smallint, add column bank_account text, add column mfo text,
  add column director text, add column contract_no text, add column contract_date date;

-- Tashqi xizmatlarga ulanish. Maxfiy kalitlar shifrlangan holda turadi va hech qaysi javobda qaytmaydi.
create table connections (key text primary key check (key in ('fiscal','didox','onec')), config jsonb not null default '{}', secret text, updated_at timestamptz not null default now());

create table fiscal_receipts (
  id uuid primary key default gen_random_uuid(), no text unique not null, order_id uuid not null references orders(id), kind text not null check (kind in ('sale','refund')), refund_of uuid references fiscal_receipts(id),
  status text not null default 'wait' check (status in ('wait','sending','done','error','cancelled')), lines jsonb not null, total numeric(18,2) not null check (total > 0), vat numeric(18,2) not null default 0,
  cash numeric(18,2) not null default 0, card numeric(18,2) not null default 0, terminal text, number text, sign text, url text, fiscal_at timestamptz,
  attempts int not null default 0, next_try timestamptz, error text, unsure boolean not null default false, by_user uuid references users(id), created_at timestamptz not null default now(), done_at timestamptz
);
create index on fiscal_receipts (order_id);
create index on fiscal_receipts (status, created_at desc);
-- Bitta fiskal chek ikki savdoga yozilib qolmasin
create unique index fiscal_once on fiscal_receipts (terminal, number) where status='done';

create table einvoices (
  id uuid primary key default gen_random_uuid(), no text unique not null, order_id uuid not null references orders(id), company_id uuid not null references companies(id), corrects uuid references einvoices(id),
  status text not null default 'draft' check (status in ('draft','sending','ready','sent','signed','refused','cancelled')), doc_date date not null, contract_no text not null, contract_date date not null,
  buyer jsonb not null, lines jsonb not null, total numeric(18,2) not null, vat numeric(18,2) not null, manual boolean not null default false, outer_no text,
  remote_id text unique, factura_id text, remote_status int, error text, unsure boolean not null default false, sent_at timestamptz, synced_at timestamptz, by_user uuid references users(id), created_at timestamptz not null default now()
);
create index on einvoices (order_id, created_at desc);
create index on einvoices (created_at desc);
create unique index einvoice_once on einvoices (order_id) where corrects is null and status not in ('cancelled','refused');
create unique index einvoice_fix_once on einvoices (corrects) where corrects is not null and status not in ('cancelled','refused');

create table onec_orders (order_id uuid primary key references orders(id), sent text, pending text, sent_at timestamptz);
create table onec_files (name text primary key, data bytea not null, at timestamptz not null default now());
create table onec_log (id bigserial primary key, at timestamptz not null default now(), kind text not null check (kind in ('orders','goods','prices','error')), n int not null default 0, note text, manual boolean not null default false);
create index on onec_log (at desc);

-- Kabinet “Oddiy” ko'rinishda ochiladi: kamroq kerak bo'ladigan funksiyalar Sozlamalardan yoqiladi.
insert into modules(key,name,enabled) values ('tax','{"uz":"Soliq va 1C","ru":"Налоги и 1С"}',false),('transfers','{"uz":"Omborlararo ko‘chirish","ru":"Перемещения"}',false),('batches','{"uz":"Partiya va muddat","ru":"Партии и сроки"}',false) on conflict do nothing;
update modules set enabled=false where key in ('purchases','trips','reports');
-- Tovar kirimi: xarid hujjatisiz, to'g'ridan-to'g'ri omborga
alter table stock_docs add column key text unique, drop constraint stock_docs_kind_check, add constraint stock_docs_kind_check check (kind in ('transfer','writeoff','count','intake'));
