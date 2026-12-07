-- 11: Groups, shared expenses and settling up.
-- Run once in the Supabase SQL Editor. Safe to re-run.

-- 1) Mark "A paid B back" records, so they don't count as spending
alter table public.splits
  add column if not exists is_settlement boolean not null default false;

-- 2) Group creator adds a member by email.
-- Profiles of strangers are hidden by RLS (and emails live in auth.users),
-- so this runs as security definer and checks the caller itself.
create or replace function public.add_group_member_by_email(gid uuid, member_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can add members' using errcode = '42501';
  end if;

  select u.id into uid from auth.users u where lower(u.email) = lower(trim(member_email));
  if uid is null then
    raise exception 'No Money App account uses that email. Ask them to sign up first.' using errcode = 'P0002';
  end if;

  insert into public.group_members (group_id, user_id) values (gid, uid)
  on conflict do nothing;
  return uid;
end;
$$;

revoke execute on function public.add_group_member_by_email(uuid, text) from public, anon;
grant execute on function public.add_group_member_by_email(uuid, text) to authenticated;

-- 3) Each member's share becomes their own personal transaction (source = 'split')
create or replace function public.handle_split_share_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sp record;
  rate numeric;
begin
  select * into sp from public.splits where id = new.split_id;
  if sp is null or sp.is_settlement or new.share_amount <= 0 then
    return new;
  end if;

  select coalesce(p.khr_per_usd, 4000) into rate from public.profiles p where p.id = new.user_id;
  rate := coalesce(rate, 4000);

  insert into public.transactions (user_id, amount, currency, amount_usd, note, date, source, split_id)
  values (
    new.user_id,
    new.share_amount,
    sp.currency,
    case when sp.currency = 'USD' then round(new.share_amount, 2) else round(new.share_amount / rate, 2) end,
    sp.description,
    sp.date,
    'split',
    sp.id
  );
  return new;
end;
$$;

drop trigger if exists on_split_share_created on public.split_shares;
create trigger on_split_share_created
  after insert on public.split_shares
  for each row execute function public.handle_split_share_transaction();

-- 4) Payer deletes a shared expense: its shares and everyone's linked transactions go too
create or replace function public.delete_split(sid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.splits s where s.id = sid and s.paid_by = auth.uid()) then
    raise exception 'Only the person who paid can delete this' using errcode = '42501';
  end if;
  delete from public.transactions where split_id = sid;
  delete from public.split_shares where split_id = sid;
  delete from public.splits where id = sid;
end;
$$;

revoke execute on function public.delete_split(uuid) from public, anon;
grant execute on function public.delete_split(uuid) to authenticated;
