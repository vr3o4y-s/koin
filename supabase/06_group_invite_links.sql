-- 06: Group invite links (and guest-friendly groups).
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- A link is /join/<token>. The token is a 64-character random string (two random UUIDs, ~244 bits),
-- so it can't be guessed. Links expire after 7 days and the group creator can reset them.
-- The table has RLS on and NO policies: nobody reads it directly, only through the functions below,
-- which check who is calling.

create table if not exists public.group_invites (
  token text primary key
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid not null default auth.uid(),
  expires_at timestamptz not null default now() + interval '7 days',
  revoked boolean not null default false
);

create index if not exists group_invites_group_idx on public.group_invites (group_id);

alter table public.group_invites enable row level security;
revoke all on public.group_invites from anon, authenticated;

-- 1) Creator gets the group's current link, making one if there's no valid link
create or replace function public.get_group_invite(gid uuid, reset boolean default false)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can share an invite link' using errcode = '42501';
  end if;

  if reset then
    update public.group_invites i set revoked = true where i.group_id = gid and not i.revoked;
  end if;

  return query
    select i.token, i.expires_at from public.group_invites i
    where i.group_id = gid and not i.revoked and i.expires_at > now()
    order by i.expires_at desc
    limit 1;
  if found then
    return;
  end if;

  return query
    insert into public.group_invites (group_id, created_by) values (gid, auth.uid())
    returning group_invites.token, group_invites.expires_at;
end;
$$;

revoke execute on function public.get_group_invite(uuid, boolean) from public, anon;
grant execute on function public.get_group_invite(uuid, boolean) to authenticated;

-- 2) What the join page shows. Works logged out: holding the token is what grants a look.
--    08 later adds a role column, so drop any newer version first (a function's columns can't change in place).
drop function if exists public.invite_preview(text);
create or replace function public.invite_preview(tok text)
returns table (group_name text, inviter_name text, member_count int)
language sql
stable
security definer
set search_path = ''
as $$
  select g.name,
         coalesce(p.name, 'Someone'),
         (select count(*)::int from public.group_members m where m.group_id = g.id)
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  left join public.profiles p on p.id = g.created_by
  where i.token = tok and not i.revoked and i.expires_at > now();
$$;

revoke execute on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

-- 3) Join with a valid link (logged-in or guest user). Returns the group id.
create or replace function public.join_group_with_invite(tok text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  gid uuid;
begin
  if auth.uid() is null then
    raise exception 'Log in or continue as a guest first' using errcode = '42501';
  end if;

  select i.group_id into gid from public.group_invites i
  where i.token = tok and not i.revoked and i.expires_at > now();
  if gid is null then
    raise exception 'This invite link is invalid or has expired. Ask for a new one.' using errcode = 'P0002';
  end if;

  insert into public.group_members (group_id, user_id) values (gid, auth.uid())
  on conflict do nothing;
  return gid;
end;
$$;

revoke execute on function public.join_group_with_invite(text) from public, anon;
grant execute on function public.join_group_with_invite(text) to authenticated;
