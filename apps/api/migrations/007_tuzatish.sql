-- Xato yozilgan pul o'chirilmaydi: teskari yozuv (storno) qo'shiladi, tarix butun qoladi.
alter table expenses add column payment_id uuid references payments(id), drop constraint expenses_status_check, add constraint expenses_status_check check (status in ('pending','paid','rejected','cancelled'));
update expenses e set payment_id=x.pid from (
  select e.id,p.id pid from (select id,account_id,amount,currency,row_number() over (partition by account_id,amount,currency order by created_at,no) n from expenses where status='paid') e
  join (select id,account_id,amount,currency,row_number() over (partition by account_id,amount,currency order by created_at,no) n from payments where kind='expense' and direction='out') p using (account_id,amount,currency,n)) x where x.id=e.id;
create unique index payment_storno_once on payments (refund_of) where kind='storno';

-- O'chirilgan mijozning telefoni va STIRi bo'shaydi, eski buyurtmalarda esa ko'rinib turadi.
alter table companies add column deleted_at timestamptz, drop constraint companies_inn_key;
create unique index companies_inn_alive on companies (inn) where deleted_at is null;
alter table contacts drop constraint contacts_phone_key;
create unique index contacts_phone_alive on contacts (phone) where active;

-- To'lovlar jurnali avvalgidek yopiq. Yagona istisno: ikki mijoz birlashtirilganda egasi almashadi, puli va sanasi emas.
create function payments_guard() returns trigger language plpgsql as $$ begin
  if tg_op='UPDATE' and current_setting('amil.merge',true)='on' and to_jsonb(new)-'company_id'=to_jsonb(old)-'company_id' then return new; end if;
  raise exception 'payments jadvali o''zgartirilmaydi' using errcode='P0001'; end $$;
drop trigger payments_append_only on payments;
create trigger payments_append_only before update or delete on payments for each row execute function payments_guard();
