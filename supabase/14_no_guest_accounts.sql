-- 14: No guest (anonymous) accounts, and no guest data. Run after 13. Safe to re-run.
--
-- Only people who create a real account (email + password) can save anything.
--   1) Supabase can't create anonymous users, even if "Allow anonymous sign-ins" is switched on.
--   2) Every write to the app's tables from a guest session is refused, including writes made
--      through the app's database functions.
--   3) Guests can't upload files (receipts, payment proof photos).
-- Invite links still work without an account: they only read (supabase/12_invite_view.sql).
-- To delete guest accounts and data made before this, run 15_remove_guest_accounts.sql.

-- True when the request comes from an anonymous (guest) session
create or replace function public.is_guest()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

-- 1) Block anonymous sign-ups at the source
create or replace function public.block_anonymous_users()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_anonymous then
    raise exception 'Guest accounts are not allowed. Create an account with an email.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists block_anonymous_users on auth.users;
create trigger block_anonymous_users
  before insert on auth.users
  for each row execute function public.block_anonymous_users();

-- 2) Refuse inserts and updates from guest sessions on every table in public.
--    A trigger (not only RLS), so it also covers security-definer functions like joining a group.
create or replace function public.block_guest_writes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_guest() then
    raise exception 'Guest accounts can''t save data. Log in or create an account.' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop trigger if exists block_guest_writes on public.%I', t.tablename);
    execute format(
      'create trigger block_guest_writes before insert or update on public.%I
         for each row execute function public.block_guest_writes()',
      t.tablename
    );
  end loop;
end;
$$;

-- 3) No uploads from guest sessions, in any bucket
drop policy if exists "No uploads from guest accounts" on storage.objects;
create policy "No uploads from guest accounts"
  on storage.objects
  as restrictive
  for insert
  to authenticated
  with check (not public.is_guest());
