"use server";

import { revalidatePath } from "next/cache";
import { isAvatarEmoji } from "@/lib/avatars";
import { parseBudget } from "@/lib/budgets";
import { isCurrency } from "@/lib/currency";
import { userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";

export type ActionState = { error?: string; ok?: boolean; key?: number };

const done = (): ActionState => {
  revalidatePath("/", "layout");
  return { ok: true, key: Date.now() };
};

export async function updateProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { error: "You are logged out. Log in again." };

  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const currency = formData.get("default_currency");
  const rate = Number(String(formData.get("khr_per_usd") ?? "").replace(/[,\s]/g, ""));

  if (!isCurrency(currency)) return { error: "Choose USD or KHR." };
  if (!Number.isFinite(rate) || rate < 1000 || rate > 10000) {
    return { error: "Exchange rate should be between 1,000 and 10,000 riel per dollar." };
  }

  // Avatar: one of the offered emoji, or none (initials)
  const avatarRaw = formData.get("avatar_emoji");
  const avatar = isAvatarEmoji(avatarRaw) ? avatarRaw : null;

  const basic = { name: name || null, default_currency: currency, khr_per_usd: rate };
  const { error } = await supabase.from("profiles").update({ ...basic, avatar_emoji: avatar }).eq("id", userId);
  if (error?.code === "PGRST204") {
    // avatar_emoji comes from supabase/17_budgets_avatars_live.sql; save the rest without it
    const retry = await supabase.from("profiles").update(basic).eq("id", userId);
    if (retry.error) return { error: userMessage(retry.error) };
    return avatar ? { error: "Saved, but avatars need supabase/17_budgets_avatars_live.sql run first." } : done();
  }
  return error ? { error: userMessage(error) } : done();
}

function readCategory(formData: FormData) {
  return {
    name: String(formData.get("name") ?? "").trim().slice(0, 40),
    icon: String(formData.get("icon") ?? "").trim().slice(0, 8) || null,
    budget: parseBudget(String(formData.get("budget") ?? "")),
  };
}

const BUDGET_ERROR = "Budget should be a dollar amount like 150 or 99.50, or empty for none.";
const NEEDS_SQL_17 = "Saved, but budgets need supabase/17_budgets_avatars_live.sql run first.";

/**
 * Write a category with its budget. If the budget column doesn't exist yet (17 not run,
 * PostgREST PGRST204), save the name and icon anyway and say why the budget didn't stick.
 */
async function writeCategory(
  run: (values: Record<string, unknown>) => PromiseLike<{ error: { code?: string; message: string } | null }>,
  base: { name: string; icon: string | null },
  budget: number | null,
): Promise<ActionState> {
  const { error } = await run({ ...base, monthly_budget_usd: budget });
  if (error?.code === "PGRST204") {
    const retry = await run(base);
    if (retry.error) return { error: userMessage(retry.error) };
    return budget !== null ? { error: NEEDS_SQL_17 } : done();
  }
  return error ? { error: userMessage(error) } : done();
}

export async function addCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { name, icon, budget } = readCategory(formData);
  if (!name) return { error: "Give the category a name." };
  if (budget === undefined) return { error: BUDGET_ERROR };
  const supabase = await createClient();
  return writeCategory((values) => supabase.from("categories").insert(values), { name, icon }, budget);
}

export async function saveCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const { name, icon, budget } = readCategory(formData);
  if (!id) return { error: "Missing category." };
  if (!name) return { error: "Name can't be empty." };

  const supabase = await createClient();

  if (formData.get("intent") === "delete") {
    // Keep the transactions, just remove their category
    const { error: unlinkError } = await supabase
      .from("transactions")
      .update({ category_id: null })
      .eq("category_id", id);
    if (unlinkError) return { error: unlinkError.message };
    const { error } = await supabase.from("categories").delete().eq("id", id);
    return error ? { error: userMessage(error) } : done();
  }

  if (budget === undefined) return { error: BUDGET_ERROR };
  return writeCategory((values) => supabase.from("categories").update(values).eq("id", id), { name, icon }, budget);
}
