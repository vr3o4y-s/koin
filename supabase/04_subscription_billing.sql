-- 04: Subscription billing.
-- Adds a category + billing day to subscriptions, and a daily job that turns
-- due subscriptions into transactions (source = 'subscription') and moves
-- next_billing_date forward. Run once in the Supabase SQL Editor. Safe to re-run.

-- 1) New columns
alter table public.subscriptions
  add column if not exists category_id uuid references public.categories (id) on delete set null,
  -- Day of month the subscription renews on (keeps "the 31st" from drifting to the 28th after February)
  add column if not exists billing_day smallint check (billing_day between 1 and 31);

update public.subscriptions
  set billing_day = extract(day from next_billing_date)::smallint
  where billing_day is null;

-- 2) Next billing date after `d` (mirrors lib/subscriptions.ts)
create or replace function public.advance_billing_date(d date, cycle text, bday int)
returns date
language sql
immutable
set search_path = ''
as $$
  with target as (
    select date_trunc('month', d + case when cycle = 'yearly' then interval '1 year' else interval '1 month' end)::date as m
  )
  select (m + (least(bday, extract(day from (m + interval '1 month - 1 day'))::int) - 1))::date
  from target;
$$;

-- 3) Record every due charge and advance the dates
create or replace function public.process_due_subscriptions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Phnom_Penh')::date;
  s record;
  due date;
  rate numeric;
  created integer := 0;
  guard integer;
begin
  for s in
    select * from public.subscriptions
    where is_active and next_billing_date <= today
    for update
  loop
    select coalesce(p.khr_per_usd, 4000) into rate from public.profiles p where p.id = s.user_id;
    rate := coalesce(rate, 4000);
    due := s.next_billing_date;
    guard := 0;

    while due <= today and guard < 36 loop
      -- Skip if this charge was already recorded
      if not exists (
        select 1 from public.transactions t
        where t.subscription_id = s.id and t.date = due
      ) then
        insert into public.transactions
          (user_id, amount, currency, amount_usd, category_id, note, date, source, subscription_id)
        values (
          s.user_id,
          s.amount,
          s.currency,
          case when s.currency = 'USD' then round(s.amount, 2) else round(s.amount / rate, 2) end,
          s.category_id,
          s.name,
          due,
          'subscription',
          s.id
        );
        created := created + 1;
      end if;

      due := public.advance_billing_date(
        due, s.billing_cycle, coalesce(s.billing_day, extract(day from s.next_billing_date)::int)
      );
      guard := guard + 1;
    end loop;

    update public.subscriptions set next_billing_date = due where id = s.id;
  end loop;

  return created;
end;
$$;

-- Only the scheduled job (and you, in the SQL Editor) may run it
revoke execute on function public.process_due_subscriptions() from public, anon, authenticated;

-- 4) Run it every day at 00:05 Cambodia time (17:05 UTC)
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'process-due-subscriptions';
select cron.schedule(
  'process-due-subscriptions',
  '5 17 * * *',
  $$select public.process_due_subscriptions();$$
);

-- 5) Catch up anything already due
select public.process_due_subscriptions() as charges_recorded;
