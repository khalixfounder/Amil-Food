create extension if not exists pg_trgm;

-- ───────── Tizim ─────────
create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create table modules (key text primary key, name jsonb not null, enabled boolean not null default true, locked boolean not null default false);
create table roles (
  id serial primary key, key text unique not null, name jsonb not null,
  permissions text[] not null default '{}', rank int not null default 10
);
create table warehouses (id serial primary key, name text not null, address text, is_pos boolean not null default true, active boolean not null default true);
create table users (
  id uuid primary key default gen_random_uuid(), name text not null, phone text unique not null, position text,
  password_hash text, pin_hash text, role_id int not null references roles(id), warehouse_id int references warehouses(id),
  status text not null default 'invited' check (status in ('invited','active','suspended','dismissed')),
  max_discount numeric(5,2) not null default 0, max_credit numeric(18,2) not null default 0,
  hired_at date default current_date, failed_attempts int not null default 0, locked_until timestamptz,
  invite_hash text, invite_expires timestamptz, telegram_id text, created_at timestamptz not null default now()
);
create table audit_log (
  id bigserial primary key, at timestamptz not null default now(), user_id uuid references users(id),
  action text not null, entity text not null, entity_id text, before jsonb, after jsonb
);
create index on audit_log (at desc);
create table doc_counters (prefix text, year int, n int not null default 0, primary key (prefix, year));
create table approvals (
  id uuid primary key default gen_random_uuid(), kind text not null, title text not null, payload jsonb not null default '{}',
  amount numeric(18,2), status text not null default 'pending' check (status in ('pending','approved','rejected','used')),
  requested_by uuid references users(id), decided_by uuid references users(id), decided_at timestamptz, comment text,
  created_at timestamptz not null default now()
);
create table tasks (
  id uuid primary key default gen_random_uuid(), title text not null, assignee uuid references users(id), kind text, ref text,
  due_at timestamptz, status text not null default 'open', created_at timestamptz not null default now()
);
create table notifications (
  id bigserial primary key, channel text not null, recipient text not null, template text not null, body text not null, urgent boolean not null default false,
  status text not null default 'queued' check (status in ('queued','sent','failed','logged')), attempts int not null default 0, error text,
  send_after timestamptz not null default now(), sent_at timestamptz, created_at timestamptz not null default now()
);
create table templates (key text primary key, uz text not null, ru text not null);

-- ───────── Katalog ─────────
create table sellers (id serial primary key, name text not null);
create table categories (id serial primary key, slug text unique not null, name jsonb not null, sort int not null default 0);
-- Kabinetdan yuklangan mahsulot suratlari: bazada turadi, zaxira nusxaga ham tushadi
create table files (id uuid primary key default gen_random_uuid(), mime text not null check (mime in ('image/webp','image/jpeg','image/png')), bytes bytea not null, by_user uuid references users(id), created_at timestamptz not null default now());
create table products (
  id uuid primary key default gen_random_uuid(), slug text unique not null, sku text unique not null,
  category_id int not null references categories(id), seller_id int not null references sellers(id) default 1,
  name jsonb not null, trade_name text, e_code text, source text, manufacturer text, country text,
  summary jsonb not null default '{}', description jsonb not null default '{}', seo jsonb not null default '{}',
  industries text[] not null default '{}', problems text[] not null default '{}',
  swelling text not null default 'hot' check (swelling in ('hot','cold','none')),
  acid smallint not null default 0, heat smallint not null default 0, frost smallint not null default 0,
  facts jsonb not null default '{}', photo text, dosage jsonb not null default '{}', storage jsonb not null default '{}',
  shelf_months int not null default 24, base_unit text not null default 'kg', density numeric(10,4),
  mxik text, vat_rate numeric(5,2) not null default 12, min_order numeric(18,6) not null default 25, bag_kg numeric(18,6) not null default 25,
  price_currency text not null default 'UZS' check (price_currency in ('UZS','USD')), price numeric(18,2),
  min_price numeric(18,2), max_price numeric(18,2), markup_pct numeric(6,2), offline_quota numeric(18,6) not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  channels text[] not null default '{site,bot,pos}', oos_mode text not null default 'preorder' check (oos_mode in ('preorder','hide')),
  popular boolean not null default false, sort int not null default 100, search text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index products_search on products using gin (search gin_trgm_ops);
create table product_units (
  id serial primary key, product_id uuid not null references products(id) on delete cascade, unit text not null,
  factor numeric(18,6) not null check (factor > 0), gross_factor numeric(18,6), barcode text unique,
  valid_from date not null default current_date, active boolean not null default true
);
create table price_tiers (product_id uuid references products(id) on delete cascade, min_qty numeric(18,6), price numeric(18,2) not null, primary key (product_id, min_qty));
create table promotions (
  id serial primary key, product_id uuid references products(id), percent numeric(5,2) not null, starts_at timestamptz not null default now(),
  ends_at timestamptz not null, note text
);
create table documents (
  id uuid primary key default gen_random_uuid(), entity text not null, entity_id text not null, kind text not null, title text not null,
  url text not null, expires_at date, created_at timestamptz not null default now()
);
create table exchange_rates (date date not null, source text not null, rate numeric(18,4) not null check (rate > 0), created_at timestamptz not null default now(), primary key (date, source));

-- ───────── Mijozlar ─────────
create table companies (
  id uuid primary key default gen_random_uuid(), name text not null, inn text unique, address text, industry text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')), manager_id uuid references users(id),
  credit_limit numeric(18,2) not null default 0, payment_days int not null default 14, debt_currency text not null default 'UZS' check (debt_currency in ('UZS','USD')),
  blacklist text not null default 'none' check (blacklist in ('none','warn','block')), created_at timestamptz not null default now()
);
create table contacts (
  id uuid primary key default gen_random_uuid(), company_id uuid references companies(id), name text not null default '', phone text unique not null,
  role text not null default 'owner' check (role in ('owner','buyer','accountant')), order_limit numeric(18,2), telegram_id text unique,
  lang text not null default 'uz', active boolean not null default true, created_at timestamptz not null default now()
);
create table customer_prices (company_id uuid references companies(id), product_id uuid references products(id), price numeric(18,2) not null, currency text not null default 'UZS', valid_to date, primary key (company_id, product_id));
create table sessions (
  token_hash text primary key, kind text not null check (kind in ('staff','customer')), user_id uuid references users(id), contact_id uuid references contacts(id),
  created_at timestamptz not null default now(), expires_at timestamptz not null
);
create table otp_codes (
  id uuid primary key default gen_random_uuid(), purpose text not null, phone text not null, code_hash text not null, attempts int not null default 0,
  used boolean not null default false, expires_at timestamptz not null, created_at timestamptz not null default now()
);
create table leads (
  id uuid primary key default gen_random_uuid(), no text unique not null, kind text not null check (kind in ('sample','callback','question')),
  name text not null, phone text not null, company text, contact_id uuid references contacts(id), product_id uuid references products(id), message text,
  source text not null default 'site', status text not null default 'new' check (status in ('new','sent','testing','won','lost')), result text,
  manager_id uuid references users(id), created_at timestamptz not null default now()
);
create table stock_subscriptions (product_id uuid references products(id), phone text not null, created_at timestamptz not null default now(), notified_at timestamptz, primary key (product_id, phone));

-- ───────── Ta'minot ─────────
create table suppliers (
  id uuid primary key default gen_random_uuid(), name text not null, country text, currency text not null default 'USD', payment_days int not null default 30,
  lead_days int not null default 30, contact text, phone text, note text, active boolean not null default true
);
create table purchase_orders (
  id uuid primary key default gen_random_uuid(), no text unique not null, supplier_id uuid not null references suppliers(id), warehouse_id int not null references warehouses(id),
  currency text not null default 'USD', rate numeric(18,4) not null, status text not null default 'draft' check (status in ('draft','pending','in_transit','partial','received','cancelled')),
  eta date, note text, created_by uuid references users(id), approved_by uuid references users(id), created_at timestamptz not null default now()
);
create table purchase_items (
  id uuid primary key default gen_random_uuid(), purchase_id uuid not null references purchase_orders(id), product_id uuid not null references products(id),
  qty numeric(18,6) not null check (qty > 0), price numeric(18,6) not null check (price >= 0), received_qty numeric(18,6) not null default 0
);

-- ───────── Ombor ─────────
create table batches (
  id uuid primary key default gen_random_uuid(), code text unique not null, product_id uuid not null references products(id), supplier_id uuid references suppliers(id),
  purchase_id uuid references purchase_orders(id), purchase_item_id uuid references purchase_items(id), received_qty numeric(18,6) not null default 0,
  received_at timestamptz not null default now(), expires_at date not null, location text,
  base_cost_usd numeric(18,6) not null default 0, unit_cost_usd numeric(18,6) not null default 0, unit_cost numeric(18,6) not null default 0, coa_url text
);
create table batch_stock (
  batch_id uuid references batches(id), warehouse_id int references warehouses(id), qty numeric(18,6) not null default 0 check (qty >= 0),
  quarantine numeric(18,6) not null default 0 check (quarantine >= 0), primary key (batch_id, warehouse_id)
);
-- Bitta mahsulot + ombor uchun bitta qator: band qilish va ayirish shu qatorni bloklab bajariladi.
create table stock_totals (
  product_id uuid references products(id), warehouse_id int references warehouses(id), on_hand numeric(18,6) not null default 0, reserved numeric(18,6) not null default 0,
  quarantine numeric(18,6) not null default 0, in_transit numeric(18,6) not null default 0, yellow numeric(18,6) not null default 0, red numeric(18,6) not null default 0,
  primary key (product_id, warehouse_id),
  constraint stock_never_oversold check (on_hand >= 0 and reserved >= 0 and quarantine >= 0 and in_transit >= 0 and on_hand - reserved - quarantine >= 0)
);
create table stock_movements (
  id bigserial primary key, at timestamptz not null default now(), product_id uuid not null references products(id), batch_id uuid not null references batches(id),
  warehouse_id int not null references warehouses(id), qty numeric(18,6) not null, bucket text not null default 'stock' check (bucket in ('stock','quarantine')),
  kind text not null, doc_no text not null, user_id uuid references users(id), note text
);
create index on stock_movements (product_id, at desc);
create index on stock_movements (batch_id);
create table landed_costs (
  id uuid primary key default gen_random_uuid(), purchase_id uuid not null references purchase_orders(id), kind text not null, amount numeric(18,2) not null check (amount >= 0),
  currency text not null default 'USD', rate numeric(18,4) not null, method text not null default 'weight' check (method in ('weight','value')), created_by uuid references users(id), created_at timestamptz not null default now()
);
create table batch_costs (landed_cost_id uuid references landed_costs(id), batch_id uuid references batches(id), amount_usd numeric(18,6) not null, sold_part_uzs numeric(18,2) not null default 0, primary key (landed_cost_id, batch_id));
create table stock_docs (
  id uuid primary key default gen_random_uuid(), no text unique not null, kind text not null check (kind in ('transfer','writeoff','count')), status text not null,
  warehouse_id int not null references warehouses(id), to_warehouse_id int references warehouses(id), reason text, photo text,
  created_by uuid references users(id), approved_by uuid references users(id), created_at timestamptz not null default now(), closed_at timestamptz
);
create table stock_doc_lines (
  id uuid primary key default gen_random_uuid(), doc_id uuid not null references stock_docs(id), product_id uuid not null references products(id), batch_id uuid not null references batches(id),
  qty numeric(18,6), expected numeric(18,6), counted numeric(18,6), counted_at timestamptz, counted_by uuid references users(id), received numeric(18,6)
);

-- ───────── Savdo ─────────
create table cash_accounts (id serial primary key, name text not null, kind text not null check (kind in ('cash','bank','card','online')), currency text not null default 'UZS', warehouse_id int references warehouses(id), active boolean not null default true);
create table shifts (
  id uuid primary key default gen_random_uuid(), no text unique not null, user_id uuid not null references users(id), warehouse_id int not null references warehouses(id),
  opened_at timestamptz not null default now(), opening_uzs numeric(18,2) not null default 0, opening_usd numeric(18,2) not null default 0,
  closed_at timestamptz, report jsonb, note text
);
create unique index one_open_shift on shifts (user_id) where closed_at is null;
create table orders (
  id uuid primary key default gen_random_uuid(), no text unique not null, channel text not null check (channel in ('site','bot','pos','manager')),
  company_id uuid references companies(id), contact_id uuid references contacts(id), warehouse_id int not null references warehouses(id),
  status text not null check (status in ('new','confirmed','picking','partial','shipped','delivered','closed','cancelled')),
  payment_method text not null, rate numeric(18,4) not null, subtotal numeric(18,2) not null, discount numeric(18,2) not null default 0, delivery_fee numeric(18,2) not null default 0,
  total numeric(18,2) not null check (total >= 0), delivery text not null default 'pickup', address text, comment text, due_date date,
  manager_id uuid references users(id), shift_id uuid references shifts(id), created_by uuid references users(id), confirmed_at timestamptz, reserve_until timestamptz,
  cancel_reason text, escalated smallint not null default 0, idempotency_key text unique, created_at timestamptz not null default now()
);
create index on orders (company_id, created_at desc);
create index on orders (status, created_at desc);
create table order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references orders(id), product_id uuid not null references products(id), unit text not null, unit_factor numeric(18,6) not null,
  unit_qty numeric(18,6) not null, qty numeric(18,6) not null check (qty > 0), list_price numeric(18,2) not null, price numeric(18,2) not null check (price >= 0), total numeric(18,2) not null,
  shipped_qty numeric(18,6) not null default 0, returned_qty numeric(18,6) not null default 0
);
create index on order_items (order_id);
create table reservations (
  id uuid primary key default gen_random_uuid(), order_item_id uuid unique references order_items(id), shift_id uuid references shifts(id), product_id uuid not null references products(id),
  warehouse_id int not null references warehouses(id), qty numeric(18,6) not null check (qty >= 0), created_at timestamptz not null default now()
);
create table sale_lots (
  id uuid primary key default gen_random_uuid(), order_item_id uuid not null references order_items(id), batch_id uuid not null references batches(id), qty numeric(18,6) not null,
  unit_cost numeric(18,6) not null, returned_qty numeric(18,6) not null default 0, at timestamptz not null default now()
);
create index on sale_lots (batch_id);
create index on sale_lots (order_item_id);
create table returns (
  id uuid primary key default gen_random_uuid(), no text unique not null, order_id uuid not null references orders(id), order_item_id uuid not null references order_items(id), qty numeric(18,6) not null,
  amount numeric(18,2) not null, refund text not null, reason text not null, user_id uuid references users(id), created_at timestamptz not null default now()
);

-- ───────── Moliya ─────────
create table invoices (
  id uuid primary key default gen_random_uuid(), no text unique not null, kind text not null check (kind in ('receivable','payable')), company_id uuid references companies(id), supplier_id uuid references suppliers(id),
  order_id uuid references orders(id), purchase_id uuid references purchase_orders(id), currency text not null default 'UZS', rate numeric(18,4) not null default 1,
  amount numeric(18,2) not null check (amount >= 0), paid numeric(18,2) not null default 0 check (paid >= 0), due_date date not null, status text not null default 'open' check (status in ('open','paid','written_off')),
  opening boolean not null default false, hold boolean not null default false, created_at timestamptz not null default now()
);
create index on invoices (company_id, status, due_date);
create table payments (
  id uuid primary key default gen_random_uuid(), no text unique not null, direction text not null check (direction in ('in','out')), company_id uuid references companies(id), supplier_id uuid references suppliers(id),
  order_id uuid references orders(id), shift_id uuid references shifts(id), account_id int references cash_accounts(id), refund_of uuid references payments(id), kind text not null, method text not null, currency text not null default 'UZS', rate numeric(18,4) not null default 1,
  amount numeric(18,2) not null check (amount > 0), amount_uzs numeric(18,2) not null, note text, user_id uuid references users(id), created_at timestamptz not null default now()
);
create index on payments (company_id);
create index on payments (shift_id);
create table payment_allocations (id bigserial primary key, payment_id uuid references payments(id), invoice_id uuid not null references invoices(id), amount numeric(18,2) not null, amount_uzs numeric(18,2) not null, fx_diff numeric(18,2) not null default 0, note text, created_at timestamptz not null default now());
create table expenses (
  id uuid primary key default gen_random_uuid(), no text unique not null, category text not null, amount numeric(18,2) not null check (amount > 0), currency text not null default 'UZS', rate numeric(18,4) not null default 1, amount_uzs numeric(18,2) not null,
  account_id int references cash_accounts(id), note text, receipt text, status text not null default 'paid' check (status in ('pending','paid','rejected')), created_by uuid references users(id), created_at timestamptz not null default now()
);
create table promises (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id), date date not null, amount numeric(18,2), status text not null default 'open' check (status in ('open','kept','broken')), note text, created_by uuid references users(id), created_at timestamptz not null default now());

-- ───────── Yetkazish ─────────
create table vehicles (id serial primary key, name text not null, plate text not null, capacity_kg numeric(18,2) not null, active boolean not null default true);
create table trips (id uuid primary key default gen_random_uuid(), no text unique not null, vehicle_id int not null references vehicles(id), driver_id uuid not null references users(id), status text not null default 'planned' check (status in ('planned','on_way','done')), created_at timestamptz not null default now());
create table trip_stops (
  id uuid primary key default gen_random_uuid(), trip_id uuid not null references trips(id), order_id uuid not null unique references orders(id), seq int not null, status text not null default 'pending' check (status in ('pending','delivered','refused')),
  code text not null, cash numeric(18,2) not null default 0, note text, done_at timestamptz
);

-- Jurnal jadvallari faqat to'ldiriladi: o'zgartirish va o'chirish bazaning o'zida taqiqlangan.
create function forbid_change() returns trigger language plpgsql as $$ begin raise exception '% jadvali o''zgartirilmaydi', tg_table_name using errcode = 'P0001'; end $$;
create trigger stock_movements_append_only before update or delete on stock_movements for each row execute function forbid_change();
create trigger payments_append_only before update or delete on payments for each row execute function forbid_change();
create trigger audit_append_only before update or delete on audit_log for each row execute function forbid_change();
