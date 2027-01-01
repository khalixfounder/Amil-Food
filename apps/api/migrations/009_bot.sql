-- Telegram savdo boti. Token “connections”da shifrlangan turadi, katalog, narx, qoldiq va buyurtmalar sayt bilan bitta.
alter table connections drop constraint connections_key_check;
alter table connections add constraint connections_key_check check (key in ('fiscal','didox','onec','bot'));
create table bot_chats (
  chat_id text primary key, lang text not null default '' check (lang in ('','uz','ru')), name text not null default '', phone text,
  cart jsonb not null default '[]', step text not null default '', data jsonb not null default '{}', blocked boolean not null default false,
  created_at timestamptz not null default now(), seen_at timestamptz not null default now()
);
create index on bot_chats (phone) where phone is not null;
-- Telegramga bir marta yuklangan rasm qayta yuklanmaydi
create table bot_files (key text primary key, file_id text not null);
