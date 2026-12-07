-- 10: Better "paid back" flow. Run once in the Supabase SQL Editor, AFTER 09. Safe to re-run.
--
--   * Either side can record a payment: the person who paid ("I paid") or the person who got
--     the money ("Got it"), so it still works if one of them never opens the app.
--   * Optional: how it was paid (cash, ABA, Wing, bank, other) and a photo/screenshot as proof.
--   * Proof photos live in a PRIVATE storage bucket that only members of that group can see.
--   * Either side (or whoever recorded it) can undo a payment recorded by mistake.

-- 1) Extra details on settlement rows
alter table public.splits add column if not exists pay_method text;
alter table public.splits drop constraint if exists splits_pay_method_check;
alter table public.splits add constraint splits_pay_method_check
  check (pay_method is null or pay_method in ('cash', 'aba', 'wing', 'bank', 'other'));
alter table public.splits add column if not exists proof_path text;
alter table public.splits add column if not exists recorded_by uuid references auth.users (id) on delete set null;

-- 2) "Is the current user in this group?" (security definer: usable from storage policies without RLS loops)
create or replace function public.is_member_of_group(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = auth.uid())
      or exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid());
$$;

revoke execute on function public.is_member_of_group(uuid) from public, anon;
grant execute on function public.is_member_of_group(uuid) to authenticated;

-- 3) Record a payment in one step (the settlement row + who received it)
create or replace function public.record_settlement(
  gid uuid,
  payer uuid,
  payee uuid,
  amt numeric,
  cur text,
  on_date date,
  method text default null,
  proof text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
begin
  if auth.uid() is null or auth.uid() not in (payer, payee) then
    raise exception 'Only the person paying or the person getting paid can record this' using errcode = '42501';
  end if;
  if payer = payee then
    raise exception 'Pick two different people' using errcode = '22023';
  end if;
  if not exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = payer)
     or not exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = payee) then
    raise exception 'Both people must be in the group' using errcode = '42501';
  end if;
  if amt is null or amt <= 0 or cur not in ('USD', 'KHR') then
    raise exception 'Invalid amount' using errcode = '22023';
  end if;
  if method is not null and method not in ('cash', 'aba', 'wing', 'bank', 'other') then
    raise exception 'Unknown payment method' using errcode = '22023';
  end if;
  -- A proof photo must be one the caller uploaded into this group's folder
  if proof is not null and proof not like gid::text || '/' || auth.uid()::text || '/%' then
    raise exception 'Invalid proof photo' using errcode = '22023';
  end if;

  insert into public.splits (group_id, paid_by, total_amount, currency, description, date, is_settlement, pay_method, proof_path, recorded_by)
  values (gid, payer, amt, cur, 'Settlement', coalesce(on_date, current_date), true, method, proof, auth.uid())
  returning id into sid;

  insert into public.split_shares (split_id, user_id, share_amount, is_settled)
  values (sid, payee, amt, false);
  return sid;
end;
$$;

revoke execute on function public.record_settlement(uuid, uuid, uuid, numeric, text, date, text, text) from public, anon;
grant execute on function public.record_settlement(uuid, uuid, uuid, numeric, text, date, text, text) to authenticated;

-- 4) Deleting: the payer can delete anything they paid (as before). For a payment (settlement),
--    the person who got it and whoever recorded it can undo it too.
create or replace function public.delete_split(sid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.splits s
    where s.id = sid
      and (
        s.paid_by = auth.uid()
        or (s.is_settlement and (
              s.recorded_by = auth.uid()
              or exists (select 1 from public.split_shares sh where sh.split_id = s.id and sh.user_id = auth.uid())
            ))
      )
  ) then
    raise exception 'Only the people in this payment can undo it' using errcode = '42501';
  end if;
  delete from public.transactions where split_id = sid;
  delete from public.split_shares where split_id = sid;
  delete from public.splits where id = sid;
end;
$$;

revoke execute on function public.delete_split(uuid) from public, anon;
grant execute on function public.delete_split(uuid) to authenticated;

-- 5) Private bucket for proof photos: {group_id}/{uploader_id}/{random}.jpg, max 2 MB, images only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Group members can see payment proofs" on storage.objects;
create policy "Group members can see payment proofs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and public.is_member_of_group(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "Members upload proofs into their own folder" on storage.objects;
create policy "Members upload proofs into their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_member_of_group(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "Uploaders can delete their proofs" on storage.objects;
create policy "Uploaders can delete their proofs"
  on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and (storage.foldername(name))[2] = auth.uid()::text);
