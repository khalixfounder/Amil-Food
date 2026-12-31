-- Mijoz kabineti yo'q: saytdan yoki botdan buyurtma bergan odam to'g'ridan-to'g'ri “Mijozlar”ga tushadi.
alter table companies add column source text not null default 'manager' check (source in ('manager','site','bot'));
update companies set source='site',status='approved' where status='pending';
-- Avval kompaniyasiz qolgan buyurtmachilar ham ro'yxatga qo'shiladi
do $$ declare k record; co uuid; begin
  for k in select c.id,c.name,c.phone,(select o.channel from orders o where o.contact_id=c.id and o.company_id is null order by o.created_at limit 1) ch from contacts c where c.company_id is null and exists(select 1 from orders o where o.contact_id=c.id and o.company_id is null) loop
    insert into companies(name,status,source) values (coalesce(nullif(k.name,''),k.phone),'approved',case when k.ch='bot' then 'bot' else 'site' end) returning id into co;
    update contacts set company_id=co where id=k.id; update orders set company_id=co where contact_id=k.id and company_id is null;
  end loop; end $$;
delete from sessions where kind='customer'; delete from otp_codes where purpose='customer';
delete from tasks where kind='company_review'; delete from templates where key='company_approved';
