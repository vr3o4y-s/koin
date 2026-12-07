-- 13: The group creator can delete a group (run after 09).
--
-- Deletes everything in it for everyone: members, invite links, shared expenses, payments,
-- and the personal transactions each member got from their shares (same as deleting each
-- expense one by one). Payment proof photos are removed by the app from Storage.

create or replace function public.delete_group(gid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can delete this group' using errcode = '42501';
  end if;

  -- A done group blocks deleting expenses (09); lift that first, all in this one transaction
  update public.groups set completed_at = null where id = gid;

  delete from public.transactions
    where split_id in (select s.id from public.splits s where s.group_id = gid);
  delete from public.split_shares
    where split_id in (select s.id from public.splits s where s.group_id = gid);
  delete from public.splits where group_id = gid;
  delete from public.group_invites where group_id = gid;
  delete from public.group_members where group_id = gid;
  delete from public.groups where id = gid;
end;
$$;

revoke execute on function public.delete_group(uuid) from public, anon;
grant execute on function public.delete_group(uuid) to authenticated;
