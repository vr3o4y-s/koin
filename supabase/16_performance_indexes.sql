-- 16: Indexes for the queries every page runs, so they stay fast as data grows. Safe to re-run.
--
-- Postgres doesn't index foreign keys by itself, and RLS checks like "is this user a member of
-- that group?" run for every row read. Each index is only made if its columns exist.

do $$
declare
  ix text[];
  ixs text[][] := array[
    -- table,           columns,                   index name
    array['transactions', 'user_id, date desc',      'transactions_user_date_idx'],
    array['transactions', 'split_id',                'transactions_split_idx'],
    array['transactions', 'category_id',             'transactions_category_idx'],
    array['categories',   'user_id',                 'categories_user_idx'],
    array['subscriptions','user_id',                 'subscriptions_user_idx'],
    array['groups',       'created_by',              'groups_created_by_idx'],
    array['group_members','user_id',                 'group_members_user_idx'],
    array['group_members','group_id',                'group_members_group_idx'],
    array['splits',       'group_id, date desc',     'splits_group_date_idx'],
    array['splits',       'paid_by',                 'splits_paid_by_idx'],
    array['split_shares', 'split_id',                'split_shares_split_idx'],
    array['split_shares', 'user_id',                 'split_shares_user_idx'],
    array['group_invites','group_id',                'group_invites_group_idx']
  ];
  col text;
  ok boolean;
begin
  foreach ix slice 1 in array ixs loop
    ok := to_regclass('public.' || ix[1]) is not null;
    -- every column named in the index must exist
    foreach col in array string_to_array(regexp_replace(ix[2], '\s+(desc|asc)', '', 'gi'), ',') loop
      ok := ok and exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = ix[1] and column_name = trim(col)
      );
    end loop;
    if ok then
      execute format('create index if not exists %I on public.%I (%s)', ix[3], ix[1], ix[2]);
    else
      raise notice 'Skipped % (table or column not found)', ix[3];
    end if;
  end loop;
end;
$$;

-- Older duplicates of the indexes above (same columns, or covered by a two-column index above).
-- Every insert and update has to keep each index up to date, so extra copies only slow writes.
drop index if exists public.transactions_user_id_idx;   -- covered by transactions_user_date_idx
drop index if exists public.splits_group_id_idx;        -- covered by splits_group_date_idx
drop index if exists public.categories_user_id_idx;     -- same as categories_user_idx
drop index if exists public.subscriptions_user_id_idx;  -- same as subscriptions_user_idx
drop index if exists public.group_members_user_id_idx;  -- same as group_members_user_idx
drop index if exists public.group_invites_group_id_idx; -- same as group_invites_group_idx

-- Fresh planner statistics after adding the indexes
analyze public.transactions, public.splits, public.split_shares, public.group_members;
