-- 15: OPTIONAL. Delete every guest (anonymous) account made before 14, with all its data.
-- This can't be undone. To see how many there are first, run only this line:
--   select count(*) from auth.users where is_anonymous;
--
-- What goes, for each guest:
--   * their transactions, categories, subscriptions, receipts and profile
--   * their group memberships and their shares in other people's bills (so nobody is still
--     owed money by an account that no longer exists)
--   * bills and payments they paid, and the shares those created in other members' spending
--   * any group a guest created (and everything in it)
-- Files they uploaded stay in Storage, private: delete their folders from the Storage page if you like.
--
-- It is one statement (a DO block), so it runs as a single transaction: if anything fails,
-- nothing is deleted. (No temporary tables: the SQL Editor may run separate statements on
-- separate connections, where a temporary table from the previous statement doesn't exist.)

do $$
declare
  guests uuid[];
  guest_groups uuid[];
  guest_splits uuid[];
  t record;
begin
  select coalesce(array_agg(id), '{}') into guests from auth.users where is_anonymous;
  if cardinality(guests) = 0 then
    raise notice 'No guest accounts to remove.';
    return;
  end if;

  -- Groups a guest created, with everything in them
  select coalesce(array_agg(id), '{}') into guest_groups from public.groups where created_by = any (guests);

  -- Bills in those groups, plus bills and payments a guest paid anywhere
  select coalesce(array_agg(id), '{}') into guest_splits from public.splits
    where group_id = any (guest_groups) or paid_by = any (guests);

  -- A "done" group blocks deleting its bills (09); allow it just for this cleanup
  alter table public.splits disable trigger splits_block_when_completed;

  delete from public.transactions where split_id = any (guest_splits);
  delete from public.split_shares where split_id = any (guest_splits);
  delete from public.splits where id = any (guest_splits);

  -- Their shares in other people's bills, and the transactions those made
  delete from public.transactions where user_id = any (guests) and split_id is not null;
  delete from public.split_shares where user_id = any (guests);

  delete from public.group_invites where group_id = any (guest_groups);
  delete from public.group_members where group_id = any (guest_groups) or user_id = any (guests);
  delete from public.groups where id = any (guest_groups);

  -- Everything else they own: any table with a user_id column (transactions first: they can
  -- point at receipts and categories)
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'user_id' and tb.table_type = 'BASE TABLE'
    order by (c.table_name = 'transactions') desc, c.table_name
  loop
    execute format('delete from public.%I where user_id = any ($1)', t.table_name) using guests;
  end loop;

  delete from public.profiles where id = any (guests);
  delete from auth.users where id = any (guests);

  alter table public.splits enable trigger splits_block_when_completed;

  raise notice 'Removed % guest account(s), % group(s) they created and % bill(s)/payment(s) they paid.',
    cardinality(guests), cardinality(guest_groups), cardinality(guest_splits);
end;
$$;
