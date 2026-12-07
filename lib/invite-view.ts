// Read-only group view behind an invite link (supabase/12_invite_view.sql). Plain TypeScript.

import { isCurrency } from "@/lib/currency";
import { distinctNames } from "@/lib/names";
import type { GroupSplit } from "@/lib/supabase/groups";

export type InviteView = {
  groupName: string;
  inviterName: string;
  role: "editor" | "viewer";
  /** The person looking is already in the group */
  isMember: boolean;
  /** Only given to members (so they can open the group page) */
  groupId: string | null;
  createdBy: string;
  members: { id: string; name: string; emoji: string | null }[];
  splits: GroupSplit[];
};

type Raw = {
  group_name?: unknown;
  inviter_name?: unknown;
  role?: unknown;
  is_member?: unknown;
  group_id?: unknown;
  created_by?: unknown;
  members?: { id: string; name: string | null; emoji: string | null }[] | null;
  splits?: (Omit<GroupSplit, "currency"> & { currency: string })[] | null;
};

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

/** Turn the RPC's JSON into a typed view; null for a link that doesn't work. */
export function parseInviteView(data: unknown): InviteView | null {
  if (!data || typeof data !== "object") return null;
  const raw = data as Raw;
  const members = raw.members ?? [];
  const names = distinctNames(
    members.map((m) => m.id),
    new Map(members.map((m) => [m.id, m.name])),
  );
  return {
    groupName: str(raw.group_name, "Group"),
    inviterName: str(raw.inviter_name, "Someone"),
    role: raw.role === "viewer" ? "viewer" : "editor",
    isMember: raw.is_member === true,
    groupId: typeof raw.group_id === "string" ? raw.group_id : null,
    createdBy: str(raw.created_by),
    members: members.map((m) => ({ id: m.id, name: names.get(m.id) ?? "Member", emoji: m.emoji ?? null })),
    splits: (raw.splits ?? [])
      .filter((s) => isCurrency(s.currency))
      .map((s) => ({ ...s, currency: s.currency as GroupSplit["currency"], shares: s.shares ?? [] })),
  };
}
