// How someone paid a friend back. Keys match the check constraint in supabase/10_payment_proof.sql.

export const PAY_METHODS = {
  cash: "Cash",
  aba: "ABA",
  wing: "Wing",
  bank: "Bank",
  other: "Other",
} as const;

export type PayMethod = keyof typeof PAY_METHODS;

export function isPayMethod(v: unknown): v is PayMethod {
  return typeof v === "string" && v in PAY_METHODS;
}

/** Private storage bucket for proof screenshots: {group_id}/{uploader_id}/{random}.{ext} */
export const PROOF_BUCKET = "payment-proofs";
export const MAX_PROOF_BYTES = 2 * 1024 * 1024;
export const PROOF_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
