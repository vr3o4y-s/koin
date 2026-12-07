-- 13: Only real accounts can create (lead) groups. Guests (anonymous sign-ins) can only join
-- through an invite link. Run once in the Supabase SQL Editor. Safe to re-run.
--
-- A RESTRICTIVE policy is ANDed with the existing insert policy on groups, so this adds a rule
-- without replacing yours. The app checks the same thing, but this also stops someone calling
-- the database directly with the public key.

drop policy if exists "Only real accounts can create groups" on public.groups;

create policy "Only real accounts can create groups"
  on public.groups
  as restrictive
  for insert
  to authenticated
  with check (coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);
