-- 08: Edit / view access for group members and invite links.
-- Run once in the Supabase SQL Editor, AFTER 06. Safe to re-run.
--
--   editor : can add and delete shared expenses (everyone who joined before this file stays an editor)
--   viewer : can see the group, balances and activity, and record their own "I paid this" payments,
--            but can't add or delete shared expenses
-- The group creator is always an editor. Each group has one link per access level.

-- 1) Roles on members and on invite links
alter table public.group_members
  add column if not exists role text not null default 'editor';
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members add constraint group_members_role_check check (role in ('editor', 'viewer'));

alter table public.group_invites
  add column if not exists role text not null default 'editor';
alter table public.group_invites drop constraint if exists group_invites_role_check;
alter table public.group_invites add constraint group_invites_role_check check (role in ('editor', 'viewer'));

-- 2) "Can this user add shared expenses here?" (security definer so policies can use it without RLS loops)
create or replace function public.can_edit_group(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid())
      or exists (
        select 1 from public.group_members m
        where m.group_id = gid and m.user_id = auth.uid() and m.role = 'editor'
      );
$$;

revoke execute on function public.can_edit_group(uuid) from public, anon;
grant execute on function public.can_edit_group(uuid) to authenticated;

-- 3) Viewers may only insert settlements ("I paid this"). ANDed with your existing insert policy.
drop policy if exists "Viewers can only record settlements" on public.splits;
create policy "Viewers can only record settlements"
  on public.splits
  as restrictive
  for insert
  to authenticated
  with check (is_settlement or public.can_edit_group(group_id));

-- 4) Invite links now carry a role. The signatures change, so drop the old versions first.
drop function if exists public.get_group_invite(uuid, boolean);
drop function if exists public.invite_preview(text);

create or replace function public.get_group_invite(gid uuid, invite_role text default 'editor', reset boolean default false)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if invite_role not in ('editor', 'viewer') then
    raise exception 'Unknown access level' using errcode = '22023';
  end if;
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can share an invite link' using errcode = '42501';
  end if;

  if reset then
    update public.group_invites i set revoked = true
    where i.group_id = gid and i.role = invite_role and not i.revoked;
  end if;

  return query
    select i.token, i.expires_at from public.group_invites i
    where i.group_id = gid and i.role = invite_role and not i.revoked and i.expires_at > now()
    order by i.expires_at desc
    limit 1;
  if found then
    return;
  end if;

  return query
    insert into public.group_invites (group_id, created_by, role) values (gid, auth.uid(), invite_role)
    returning group_invites.token, group_invites.expires_at;
end;
$$;

revoke execute on function public.get_group_invite(uuid, text, boolean) from public, anon;
grant execute on function public.get_group_invite(uuid, text, boolean) to authenticated;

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
  where i.token = tok and not i.revoked and i.expires_at > now();
$$;

revoke execute on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

-- 5) Joining gives the link's role. Someone already in the group keeps their current role.
create or replace function public.join_group_with_invite(tok text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  gid uuid;
  r text;
begin
  if auth.uid() is null then
    raise exception 'Log in or continue as a guest first' using errcode = '42501';
  end if;

  select i.group_id, i.role into gid, r from public.group_invites i
  where i.token = tok and not i.revoked and i.expires_at > now();
  if gid is null then
    raise exception 'This invite link is invalid or has expired. Ask for a new one.' using errcode = 'P0002';
  end if;

  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), r)
  on conflict do nothing;
  return gid;
end;
$$;

revoke execute on function public.join_group_with_invite(text) from public, anon;
grant execute on function public.join_group_with_invite(text) to authenticated;

-- 6) Creator switches a member between edit and view
create or replace function public.set_member_role(gid uuid, member uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new_role not in ('editor', 'viewer') then
    raise exception 'Unknown access level' using errcode = '22023';
  end if;
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can change access' using errcode = '42501';
  end if;
  if member = auth.uid() then
    raise exception 'The creator always has edit access' using errcode = '22023';
  end if;

  update public.group_members set role = new_role where group_id = gid and user_id = member;
end;
$$;

revoke execute on function public.set_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
