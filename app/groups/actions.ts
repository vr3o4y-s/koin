"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isCurrency, parseAmount } from "@/lib/currency";
import { isISODate, todayISO } from "@/lib/dates";
import { isPayMethod, MAX_PROOF_BYTES, PROOF_BUCKET, PROOF_TYPES } from "@/lib/payments";
import { netBalances, settlementPlan } from "@/lib/settle";
import { computeShares, isSplitMode } from "@/lib/split";
import { loadGroup } from "@/lib/supabase/groups";
import { userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";

export type GroupActionState = { error?: string; ok?: boolean; key?: number };

const ok = (): GroupActionState => {
  revalidatePath("/", "layout");
  return { ok: true, key: Date.now() };
};

async function session() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  return { supabase, userId };
}

export async function createGroup(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  if (!name) return { error: "Give the group a name." };

  const { data: group, error } = await supabase
    .from("groups")
    .insert({ name, created_by: userId })
    .select("id")
    .single();
  if (error) return { error: userMessage(error) };

  // The creator must be a member too, or they can't add expenses
  const { error: memberError } = await supabase.from("group_members").insert({ group_id: group.id, user_id: userId });
  if (memberError) return { error: memberError.message };

  revalidatePath("/", "layout");
  redirect(`/groups/${group.id}`);
}

export async function addMember(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");
  const email = String(formData.get("email") ?? "").trim();
  if (!email.includes("@")) return { error: "Enter their email address." };

  const { error } = await supabase.rpc("add_group_member_by_email", { gid: groupId, member_email: email });
  return error ? { error: userMessage(error) } : ok();
}

/** Creator removes someone, or a member leaves (memberId = themselves). Balance must be zero. */
export async function removeMember(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");

  const group = await loadGroup(supabase, groupId);
  if (!group) return { error: "Group not found." };
  const leaving = memberId === userId;
  if (leaving && group.created_by === userId) return { error: "The creator can't leave the group." };
  if (!leaving && group.created_by !== userId) return { error: "Only the creator can remove members." };

  const unsettled = [...netBalances(group.splits).values()].some((nets) => Math.abs(nets.get(memberId) ?? 0) > 0.005);
  if (unsettled) return { error: `${leaving ? "You" : "They"} still have an unsettled balance. Settle up first.` };

  const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", memberId);
  if (error) return { error: userMessage(error) };

  revalidatePath("/", "layout");
  if (leaving) redirect("/groups");
  return { ok: true, key: Date.now() };
}

export async function addSharedExpense(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");
  const description = String(formData.get("description") ?? "").trim().slice(0, 100);
  const currency = formData.get("currency");
  const date = String(formData.get("date") ?? "");
  const participants = formData.getAll("participants").map(String);

  if (!description) return { error: "What was it for?" };
  if (!isCurrency(currency)) return { error: "Choose USD or KHR." };
  const amount = parseAmount(String(formData.get("amount") ?? ""), currency);
  if (amount === null) {
    return { error: currency === "KHR" ? "Enter a whole riel amount above 0." : "Enter an amount above 0 (max 2 decimals)." };
  }
  if (!isISODate(date) || date > todayISO()) return { error: "Choose a valid date (not in the future)." };

  const group = await loadGroup(supabase, groupId);
  if (!group) return { error: "Group not found." };
  if (group.completed_at) return { error: "This group is marked as done. Reopen it to add expenses." };
  // View-only members can't add expenses (the database enforces this too)
  if (group.members.find((m) => m.id === userId)?.role !== "editor") {
    return { error: "You have view-only access to this group. Ask the creator for edit access." };
  }
  const memberIds = new Set(group.members.map((m) => m.id));
  const people = [...new Set(participants)].filter((id) => memberIds.has(id));
  if (people.length === 0) return { error: "Choose who shares this expense." };

  // Equal, exact amounts, percentages or shares. Recomputed here; the browser's preview isn't trusted.
  const modeRaw = formData.get("split_mode");
  const mode = isSplitMode(modeRaw) ? modeRaw : "equal";
  const values = new Map(
    people.map((id) => [id, Number(String(formData.get(`part_${id}`) ?? "").replace(/[,\s%]/g, "")) || 0]),
  );
  const result = computeShares(amount, currency, mode, people, values);
  if (!result.ok) return { error: result.error };
  if (result.shares.length === 1 && result.shares[0].userId === userId) return { error: "Choose at least one other person." };

  const { data: split, error } = await supabase
    .from("splits")
    .insert({ group_id: groupId, paid_by: userId, total_amount: amount, currency, description, date })
    .select("id")
    .single();
  if (error) return { error: userMessage(error) };

  const shares = result.shares.map((s) => ({
    split_id: split.id,
    user_id: s.userId,
    share_amount: s.amount,
    is_settled: s.userId === userId, // your own share isn't a debt
  }));
  const { error: sharesError } = await supabase.from("split_shares").insert(shares);
  if (sharesError) {
    await supabase.rpc("delete_split", { sid: split.id });
    return { error: sharesError.message };
  }
  return ok();
}

/**
 * A payment between two members, recorded by either of them: the payer ("I paid") or the person
 * who got the money ("Got it"). Optional: how it was paid and a proof photo. The amount always
 * comes from the server's own settle-up plan, never from the browser.
 */
export async function recordPayment(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");
  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "");
  const currency = formData.get("currency");
  const methodRaw = formData.get("method");
  const method = isPayMethod(methodRaw) ? methodRaw : null;

  if (userId !== from && userId !== to) return { error: "Only the two people in this payment can record it." };
  const group = await loadGroup(supabase, groupId);
  if (!group) return { error: "Group not found." };
  if (group.completed_at) return { error: "This group is marked as done." };
  const payment = settlementPlan(group.splits).find((p) => p.from === from && p.to === to && p.currency === currency);
  if (!payment) return { error: "Nothing to pay here anymore. Someone may have just recorded it." };

  // Optional proof photo -> private bucket at {group_id}/{user_id}/{random}.{ext}
  let proofPath: string | null = null;
  const proof = formData.get("proof");
  if (proof instanceof File && proof.size > 0) {
    const ext = PROOF_TYPES[proof.type];
    if (!ext) return { error: "The proof must be a JPG, PNG or WebP image." };
    if (proof.size > MAX_PROOF_BYTES) return { error: "That image is too large (max 2 MB)." };
    proofPath = `${groupId}/${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(PROOF_BUCKET).upload(proofPath, proof, { contentType: proof.type });
    if (error) {
      return { error: /bucket not found/i.test(error.message) ? NEEDS_SQL_10 : userMessage(error, "The photo couldn't be uploaded. Please try again.") };
    }
  }

  const { error } = await supabase.rpc("record_settlement", {
    gid: groupId,
    payer: from,
    payee: to,
    amt: payment.amount,
    cur: payment.currency,
    on_date: todayISO(),
    method,
    proof: proofPath,
  });
  if (error) {
    if (proofPath) await supabase.storage.from(PROOF_BUCKET).remove([proofPath]);
    return { error: error.code === "PGRST202" ? NEEDS_SQL_10 : userMessage(error) };
  }
  return ok();
}

const NEEDS_SQL_10 = "Run supabase/10_payment_proof.sql in the Supabase SQL Editor first.";

/** Delete a shared expense (the payer), or undo a payment (either person in it). */
export async function deleteSplit(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const splitId = String(formData.get("split_id") ?? "");
  // Note the proof photo first, so it can be removed with the payment (only its uploader may delete it)
  const { data: row } = await supabase.from("splits").select("proof_path").eq("id", splitId).maybeSingle();
  const { error } = await supabase.rpc("delete_split", { sid: splitId });
  if (error) return { error: userMessage(error) };
  const proofPath = (row as { proof_path?: string | null } | null)?.proof_path;
  if (proofPath && proofPath.split("/")[1] === userId) await supabase.storage.from(PROOF_BUCKET).remove([proofPath]);
  return ok();
}

const isRole = (v: unknown): v is "editor" | "viewer" => v === "editor" || v === "viewer";

/** Creator replaces the edit or view invite link; the old one stops working. */
export async function resetInviteLink(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");
  const role = formData.get("role");
  if (!isRole(role)) return { error: "Unknown access level." };
  const { error } = await supabase.rpc("get_group_invite", { gid: groupId, invite_role: role, reset: true });
  return error ? { error: userMessage(error) } : ok();
}

/** Creator switches a member between edit and view access. */
export async function setMemberRole(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const role = formData.get("role");
  if (!isRole(role)) return { error: "Unknown access level." };
  const { error } = await supabase.rpc("set_member_role", {
    gid: String(formData.get("group_id") ?? ""),
    member: String(formData.get("member_id") ?? ""),
    new_role: role,
  });
  return error ? { error: userMessage(error) } : ok();
}

/** Creator deletes the whole group, for everyone. */
export async function deleteGroup(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");

  const group = await loadGroup(supabase, groupId);
  if (!group) return { error: "Group not found." };
  if (group.created_by !== userId) return { error: "Only the group creator can delete it." };

  // Proof photos you uploaded ({group}/{you}/...). Storage only lets each person delete their own;
  // anyone else's become unreachable once the group is gone, since only members can open them.
  const folder = `${groupId}/${userId}`;
  const { data: files } = await supabase.storage.from(PROOF_BUCKET).list(folder, { limit: 1000 });

  const { error } = await supabase.rpc("delete_group", { gid: groupId });
  if (error) {
    return {
      error: error.code === "PGRST202" ? "Run supabase/13_delete_group.sql in the Supabase SQL Editor first." : userMessage(error),
    };
  }
  if (files?.length) await supabase.storage.from(PROOF_BUCKET).remove(files.map((f) => `${folder}/${f.name}`));

  revalidatePath("/", "layout");
  redirect("/groups");
}

/** Creator marks the group as done (only once everyone is settled up), or reopens it. */
export async function setGroupCompleted(_prev: GroupActionState, formData: FormData): Promise<GroupActionState> {
  const { supabase, userId } = await session();
  if (!userId) return { error: "You are logged out. Log in again." };
  const groupId = String(formData.get("group_id") ?? "");
  const done = formData.get("done") === "true";

  const group = await loadGroup(supabase, groupId);
  if (!group) return { error: "Group not found." };
  if (group.created_by !== userId) return { error: "Only the group creator can do this." };
  // Recheck on the server: done means nobody owes anything
  if (done && settlementPlan(group.splits).length > 0) return { error: "Someone still owes money. Settle up first." };

  const { error } = await supabase.rpc("set_group_completed", { gid: groupId, done });
  if (error) {
    return {
      error: error.code === "PGRST202" ? "Run supabase/09_complete_groups.sql in the Supabase SQL Editor first." : userMessage(error),
    };
  }
  return ok();
}
