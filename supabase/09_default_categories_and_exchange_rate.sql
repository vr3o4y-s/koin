-- 09: Per-user exchange rate + starter categories for every user.
-- Run once in the Supabase SQL Editor. Safe to re-run.

-- 1) Exchange rate on the profile (riel per 1 US dollar), editable in Settings later
alter table public.profiles
  add column if not exists khr_per_usd numeric(12, 2) not null default 4000
  check (khr_per_usd > 0);

-- 2) Seed starter categories for one user (skips if they already have any)
create or replace function public.seed_default_categories(uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.categories where user_id = uid) then
    return;
  end if;

  insert into public.categories (user_id, name, icon) values
    (uid, 'Food & Drinks', '🍜'),
    (uid, 'Transport',     '🛺'),
    (uid, 'Shopping',      '🛍️'),
    (uid, 'Bills',         '🧾'),
    (uid, 'Entertainment', '🎬'),
    (uid, 'Health',        '💊'),
    (uid, 'Education',     '📚'),
    (uid, 'Other',         '📦');
end;
$$;

-- Only the trigger below should call it, not API users
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;

-- 3) Run it whenever a profile is created (the sign-up trigger creates profiles)
create or replace function public.handle_new_profile_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_default_categories(new.id);
  return new;
end;
$$;

drop trigger if exists on_profile_created_seed_categories on public.profiles;
create trigger on_profile_created_seed_categories
  after insert on public.profiles
  for each row execute function public.handle_new_profile_categories();

-- 4) Backfill users who already exist
select public.seed_default_categories(id) from public.profiles;
