-- 15: Mark a group as done once everyone has settled up. Run once in the Supabase SQL Editor,
-- AFTER 14. Safe to re-run.
--
-- A done group is read-only: no new or deleted expenses, payments or members, until the
-- creator reopens it. The app checks this too, but the triggers below make it a hard rule
-- even for someone calling the database directly with the public key.

-- 1) When the group was marked done (null = still open)
alter table public.groups add column if not exists completed_at timestamptz;

-- 2) Creator marks done / reopens
create or replace function public.set_group_completed(gid uuid, done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can mark it as done' using errcode = '42501';
  end if;
  update public.groups
     set completed_at = case when done then coalesce(completed_at, now()) else null end
   where id = gid;
end;
$$;

revoke execute on function public.set_group_completed(uuid, boolean) from public, anon;
grant execute on function public.set_group_completed(uuid, boolean) to authenticated;

-- 3) Block changes inside a done group
create or replace function public.block_if_group_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  gid uuid;
begin
  if tg_table_name = 'split_shares' then
    select s.group_id into gid from public.splits s where s.id = new.split_id;
  elsif tg_op = 'DELETE' then
    gid := old.group_id;
  else
    gid := new.group_id;
  end if;

  if exists (select 1 from public.groups g where g.id = gid and g.completed_at is not null) then
    raise exception 'This group is marked as done. Ask the creator to reopen it first.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists splits_block_when_completed on public.splits;
create trigger splits_block_when_completed
  before insert or delete on public.splits
  for each row execute function public.block_if_group_completed();

drop trigger if exists split_shares_block_when_completed on public.split_shares;
create trigger split_shares_block_when_completed
  before insert on public.split_shares
  for each row execute function public.block_if_group_completed();

drop trigger if exists group_members_block_when_completed on public.group_members;
create trigger group_members_block_when_completed
  before insert on public.group_members
  for each row execute function public.block_if_group_completed();

-- 4) Invite links don't work while a group is done (same as 14's version, plus the completed_at check),
--    so nobody creates a guest account just to be turned away
create or replace function public.invite_preview(tok text)
returns table (group_name text, inviter_name text, member_count int, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.name,
         coalesce(p.name, 'Someone'),
         (select count(*)::int from public.group_members m where m.group_id = g.id),
         i.role
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  left join public.profiles p on p.id = g.created_by
  where i.token = tok and not i.revoked and i.expires_at > now() and g.completed_at is null;
$$;

revoke execute on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;
