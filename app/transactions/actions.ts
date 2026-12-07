"use server";

import { revalidatePath } from "next/cache";
import { DEFAULT_KHR_PER_USD, isCurrency, parseAmount, toUsd } from "@/lib/currency";
import { isISODate } from "@/lib/dates";
import { userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";

const RECEIPT_BUCKET = "receipts";
const MAX_RECEIPT_BYTES = 1.5 * 1024 * 1024;
const RECEIPT_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export type TransactionFormState = { error?: string; ok?: boolean; key?: number };

export async function addTransaction(
  _prev: TransactionFormState,
  formData: FormData
): Promise<TransactionFormState> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { error: "You are logged out. Log in again." };

  const currency = formData.get("currency");
  if (!isCurrency(currency)) return { error: "Choose USD or KHR." };

  const amount = parseAmount(String(formData.get("amount") ?? ""), currency);
  if (amount === null) {
    return {
      error: currency === "KHR" ? "Enter a whole riel amount above 0." : "Enter an amount above 0 (max 2 decimals).",
    };
  }

  const date = String(formData.get("date") ?? "");
  if (!isISODate(date)) return { error: "Choose a valid date." };

  const categoryId = String(formData.get("category_id") ?? "") || null;
  const note = String(formData.get("note") ?? "").trim().slice(0, 200) || null;

  // Rate comes from the database, never from the form
  const { data: profile } = await supabase
    .from("profiles")
    .select("khr_per_usd")
    .eq("id", userId)
    .maybeSingle();
  const rate = Number(profile?.khr_per_usd) || DEFAULT_KHR_PER_USD;

  // Optional receipt photo -> private bucket at {user_id}/{random}.{ext}
  let receiptPath: string | null = null;
  const receipt = formData.get("receipt");
  if (receipt instanceof File && receipt.size > 0) {
    const ext = RECEIPT_TYPES[receipt.type];
    if (!ext) return { error: "Receipt must be a JPG, PNG or WebP image." };
    if (receipt.size > MAX_RECEIPT_BYTES) return { error: "Receipt image is too large (max 1.5 MB)." };
    receiptPath = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .upload(receiptPath, receipt, { contentType: receipt.type, upsert: false });
    if (uploadError) {
      return {
        error: /bucket not found/i.test(uploadError.message)
          ? "Receipt storage isn't set up yet: run supabase/23_receipts_bucket.sql in the Supabase SQL Editor."
          : userMessage(uploadError, "The receipt couldn't be uploaded. Please try again."),
      };
    }
  }

  const { error } = await supabase.from("transactions").insert({
    amount,
    currency,
    amount_usd: toUsd(amount, currency, rate),
    category_id: categoryId,
    note,
    date,
    source: receiptPath ? "receipt" : "manual",
    receipt_url: receiptPath,
  });
  if (error) {
    if (receiptPath) await supabase.storage.from(RECEIPT_BUCKET).remove([receiptPath]);
    return { error: userMessage(error) };
  }

  revalidatePath("/", "layout");
  return { ok: true, key: Date.now() };
}

/** Change an expense you added (not a bill share from a group: those follow the group's expense). */
export async function updateTransaction(
  _prev: TransactionFormState,
  formData: FormData
): Promise<TransactionFormState> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { error: "You are logged out. Log in again." };

  const id = String(formData.get("id") ?? "");
  const currency = formData.get("currency");
  if (!isCurrency(currency)) return { error: "Choose USD or KHR." };
  const amount = parseAmount(String(formData.get("amount") ?? ""), currency);
  if (amount === null) {
    return {
      error: currency === "KHR" ? "Enter a whole riel amount above 0." : "Enter an amount above 0 (max 2 decimals).",
    };
  }
  const date = String(formData.get("date") ?? "");
  if (!isISODate(date)) return { error: "Choose a valid date." };
  const categoryId = String(formData.get("category_id") ?? "") || null;
  const note = String(formData.get("note") ?? "").trim().slice(0, 200) || null;

  // RLS only returns your own rows
  const { data: row } = await supabase
    .from("transactions")
    .select("amount, currency, amount_usd, source")
    .eq("id", id)
    .maybeSingle();
  if (!row) return { error: "Transaction not found." };
  if (row.source === "split") return { error: "This is your share of a group bill. Change it in the group instead." };

  // Same amount and currency: keep the USD value it was saved with. Otherwise use today's rate.
  let amountUsd = Number(row.amount_usd);
  if (Number(row.amount) !== amount || row.currency !== currency) {
    const { data: profile } = await supabase.from("profiles").select("khr_per_usd").eq("id", userId).maybeSingle();
    amountUsd = toUsd(amount, currency, Number(profile?.khr_per_usd) || DEFAULT_KHR_PER_USD);
  }

  const { error } = await supabase
    .from("transactions")
    .update({ amount, currency, amount_usd: amountUsd, date, category_id: categoryId, note })
    .eq("id", id);
  if (error) return { error: userMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true, key: Date.now() };
}

export async function deleteTransaction(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  // RLS makes sure users can only delete their own rows
  const { data: row } = await supabase.from("transactions").select("receipt_url, source").eq("id", id).maybeSingle();
  // A share of a group bill follows the group's expense: delete that in the group instead
  if (!row || row.source === "split") return;
  const { error } = await supabase.from("transactions").delete().eq("id", id);
  if (!error && row.receipt_url) {
    await supabase.storage.from(RECEIPT_BUCKET).remove([row.receipt_url]);
  }
  revalidatePath("/", "layout");
}
