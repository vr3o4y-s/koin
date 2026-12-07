-- 12: Invite links open a read-only view of the group (run after 11).
--
-- Before: opening an invite link without an account made a throwaway guest account.
-- Now: anyone with a valid link can SEE the group (members, bills, who owes whom) without
-- an account. To add anything they log in or sign up, then join, so everything they do is
-- tied to a real account they can get back into.
--
-- invite_group_view returns null for a bad, revoked or expired link, or a finished group.
-- It never returns payment proof photos, emails, or anything outside this one group.

create or replace function public.invite_group_view(tok text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'group_name', g.name,
    'inviter_name', coalesce(p.name, 'Someone'),
    'role', i.role,
    'is_member', exists (
      select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid()
    ),
    'group_id', case
      when exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid())
      then g.id
    end,
    'created_by', g.created_by,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.user_id,
               'name', mp.name,
               'emoji', mp.avatar_emoji
             ) order by (m.user_id = g.created_by) desc, m.user_id)
      from public.group_members m
      left join public.profiles mp on mp.id = m.user_id
      where m.group_id = g.id
    ), '[]'::jsonb),
    'splits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id,
               'paid_by', s.paid_by,
               'total_amount', s.total_amount,
               'currency', s.currency,
               'description', s.description,
               'date', s.date,
               'is_settlement', s.is_settlement,
               'shares', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'user_id', sh.user_id,
                          'share_amount', sh.share_amount,
                          'is_settled', sh.is_settled
                        ))
                 from public.split_shares sh
                 where sh.split_id = s.id
               ), '[]'::jsonb)
             ) order by s.date desc)
      from public.splits s
      where s.group_id = g.id
    ), '[]'::jsonb)
  )
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  left join public.profiles p on p.id = g.created_by
  where i.token = tok and not i.revoked and i.expires_at > now() and g.completed_at is null;
$$;

revoke execute on function public.invite_group_view(text) from public;
grant execute on function public.invite_group_view(text) to anon, authenticated;
