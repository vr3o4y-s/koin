-- 17: Monthly budgets, emoji avatars and live group updates.
-- Run once in the Supabase SQL Editor, AFTER 16. Safe to re-run.

-- 1) Optional monthly budget per category, in USD (null = no budget)
alter table public.categories add column if not exists monthly_budget_usd numeric(12, 2);
alter table public.categories drop constraint if exists categories_monthly_budget_check;
alter table public.categories add constraint categories_monthly_budget_check
  check (monthly_budget_usd is null or (monthly_budget_usd > 0 and monthly_budget_usd < 10000000));

-- 2) Optional emoji avatar (shown instead of initials). Short text only.
alter table public.profiles add column if not exists avatar_emoji text;
alter table public.profiles drop constraint if exists profiles_avatar_emoji_check;
alter table public.profiles add constraint profiles_avatar_emoji_check
  check (avatar_emoji is null or char_length(avatar_emoji) between 1 and 16);

-- 3) Live updates on the group page: send row changes for these tables over Supabase Realtime.
--    Realtime still applies your RLS, so people only hear about groups they're in.
do $$
declare
  t text;
begin
  foreach t in array array['splits', 'split_shares', 'group_members', 'groups'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
