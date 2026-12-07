import type { SupabaseClient } from "@supabase/supabase-js";
import { isCurrency, type Currency } from "@/lib/currency";
import { distinctNames } from "@/lib/names";
import type { SplitWithShares } from "@/lib/settle";

export type GroupSplit = SplitWithShares & {
  id: string;
  total_amount: number;
  description: string | null;
  date: string;
  is_settlement: boolean;
  /** Payments only (from supabase/10_payment_proof.sql): how it was paid, proof photo, who recorded it */
  pay_method?: string | null;
  proof_path?: string | null;
  recorded_by?: string | null;
};

/** editor: can add/delete shared expenses. viewer: read-only, but can record their own payments. */
export type MemberRole = "editor" | "viewer";

export type GroupDetail = {
  id: string;
  name: string;
  created_by: string;
  /** When the creator marked it as done (read-only from then on); null while open */
  completed_at: string | null;
  /** emoji: their avatar emoji (from 11_budgets_avatars_live.sql), if they picked one */
  members: { id: string; name: string; role: MemberRole; emoji: string | null }[];
  splits: GroupSplit[];
};

type RawSplit = Omit<GroupSplit, "shares" | "currency"> & {
  currency: string;
  split_shares: GroupSplit["shares"];
};

export function normalizeSplits(raw: RawSplit[] | null | undefined): GroupSplit[] {
  return (raw ?? [])
    .filter((s) => isCurrency(s.currency))
    .map(({ split_shares, ...s }) => ({ ...s, currency: s.currency as Currency, shares: split_shares ?? [] }));
}

export const SPLIT_SELECT =
  "id, paid_by, total_amount, currency, description, date, is_settlement, split_shares(user_id, share_amount, is_settled)";

/** Everything the group page needs. RLS returns null if the user isn't a member. */
export async function loadGroup(supabase: SupabaseClient, groupId: string): Promise<GroupDetail | null> {
  // completed_at comes from supabase/09_complete_groups.sql. Until that's run (Postgres 42703,
  // unknown column), load without it so groups keep working.
  const cols = "id, name, created_by, group_members(user_id, role)";
  // The bills don't depend on the group row (RLS checks membership), so start loading them now
  // instead of after: one database round trip less per page view
  const splitsReq = supabase
    .from("splits")
    .select(`${SPLIT_SELECT}, pay_method, proof_path, recorded_by`)
    .eq("group_id", groupId)
    .order("date", { ascending: false })
    .overrideTypes<RawSplit[], { merge: false }>()
    .then(async (res) =>
      // Payment details come from 10_payment_proof.sql; without it, load the basic columns
      res.error?.code === "42703"
        ? supabase
            .from("splits")
            .select(SPLIT_SELECT)
            .eq("group_id", groupId)
            .order("date", { ascending: false })
            .overrideTypes<RawSplit[], { merge: false }>()
        : res,
    );
  let res = await supabase.from("groups").select(`completed_at, ${cols}`).eq("id", groupId).maybeSingle();
  if (res.error?.code === "42703") res = await supabase.from("groups").select(cols).eq("id", groupId).maybeSingle();
  const group = res.data as {
    id: string;
    name: string;
    created_by: string;
    completed_at?: string | null;
    group_members: { user_id: string; role: string | null }[] | null;
  } | null;
  if (!group) return null;

  const memberRows: { user_id: string; role: string | null }[] = group.group_members ?? [];
  const memberIds = memberRows.map((m) => m.user_id);
  const roleOf = new Map(memberRows.map((m) => [m.user_id, m.role === "viewer" ? "viewer" : "editor"] as const));
  const [profiles, { data: splits }] = await Promise.all([loadProfiles(supabase, memberIds), splitsReq]);

  // Same-name members get a number in join order, so "dee pays dee" can't happen
  const names = distinctNames(memberIds, new Map(profiles.map((p) => [p.id, p.name])));
  const emojis = new Map(profiles.map((p) => [p.id, p.avatar_emoji ?? null]));
  return {
    id: group.id,
    name: group.name,
    created_by: group.created_by,
    completed_at: group.completed_at ?? null,
    // The creator always edits, whatever the row says
    members: memberIds.map((id) => ({
      id,
      name: names.get(id) ?? "Member",
      emoji: emojis.get(id) ?? null,
      role: id === group.created_by ? "editor" : (roleOf.get(id) ?? "editor"),
    })),
    splits: normalizeSplits(splits),
  };
}

export type ProfileLite = { id: string; name: string | null; avatar_emoji?: string | null };

/** Names (and avatar emoji, once 11_budgets_avatars_live.sql is run) for a set of people. */
export async function loadProfiles(supabase: SupabaseClient, ids: string[]): Promise<ProfileLite[]> {
  if (ids.length === 0) return [];
  const res = await supabase.from("profiles").select("id, name, avatar_emoji").in("id", ids);
  if (res.error?.code === "42703") {
    const basic = await supabase.from("profiles").select("id, name").in("id", ids);
    return (basic.data ?? []) as ProfileLite[];
  }
  return (res.data ?? []) as ProfileLite[];
}
