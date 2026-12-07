"use server";

import { revalidatePath } from "next/cache";
import { isCurrency, parseAmount } from "@/lib/currency";
import { isISODate, todayISO } from "@/lib/dates";
import { isBillingCycle, rollForward, type BillingCycle } from "@/lib/subscriptions";
import { userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";

export type SubFormState = { error?: string; ok?: boolean; key?: number };

const refresh = () => revalidatePath("/", "layout");

export async function saveSubscription(_prev: SubFormState, formData: FormData): Promise<SubFormState> {
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { error: "You are logged out. Log in again." };

  const id = String(formData.get("id") ?? "") || null;
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const currency = formData.get("currency");
  const cycle = formData.get("billing_cycle");
  const date = String(formData.get("next_billing_date") ?? "");
  const remind = Number(formData.get("remind_days_before") ?? 3);
  const categoryId = String(formData.get("category_id") ?? "") || null;

  if (!name) return { error: "Give the subscription a name." };
  if (!isCurrency(currency)) return { error: "Choose USD or KHR." };
  const amount = parseAmount(String(formData.get("amount") ?? ""), currency);
  if (amount === null) {
    return { error: currency === "KHR" ? "Enter a whole riel amount above 0." : "Enter an amount above 0 (max 2 decimals)." };
  }
  if (!isBillingCycle(cycle)) return { error: "Choose monthly or yearly." };
  if (!isISODate(date)) return { error: "Choose the next payment date." };
  if (date < todayISO()) return { error: "The next payment date can't be in the past." };
  if (!Number.isInteger(remind) || remind < 0 || remind > 30) return { error: "Remind between 0 and 30 days before." };

  const values = {
    name,
    amount,
    currency,
    billing_cycle: cycle,
    next_billing_date: date,
    billing_day: Number(date.slice(8, 10)),
    remind_days_before: remind,
    category_id: categoryId,
  };

  const { error } = id
    ? await supabase.from("subscriptions").update(values).eq("id", id)
    : await supabase.from("subscriptions").insert({ ...values, is_active: true });
  if (error) return { error: userMessage(error) };

  refresh();
  return { ok: true, key: Date.now() };
}

export async function setActive(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (!id) return;
  const supabase = await createClient();

  if (!active) {
    await supabase.from("subscriptions").update({ is_active: false }).eq("id", id);
  } else {
    // Resuming: skip renewals missed while paused, so they aren't charged retroactively
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("next_billing_date, billing_cycle, billing_day")
      .eq("id", id)
      .maybeSingle();
    if (!sub) return;
    const next = rollForward(
      sub.next_billing_date,
      sub.billing_cycle as BillingCycle,
      sub.billing_day,
      todayISO()
    );
    await supabase.from("subscriptions").update({ is_active: true, next_billing_date: next }).eq("id", id);
  }
  refresh();
}

export async function deleteSubscription(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  // Past charges stay as normal transactions
  await supabase.from("transactions").update({ subscription_id: null }).eq("subscription_id", id);
  await supabase.from("subscriptions").delete().eq("id", id);
  refresh();
}
