import type { SupabaseClient } from "@supabase/supabase-js";

/** The logged-in user's id from the verified JWT, or null. */
export async function getUserId(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}

/** User id plus whether it's an old guest (anonymous) session; the proxy ends those, so normally false. */
export async function getSessionInfo(
  supabase: SupabaseClient
): Promise<{ userId: string | null; isAnonymous: boolean }> {
  const { data } = await supabase.auth.getClaims();
  return { userId: data?.claims?.sub ?? null, isAnonymous: data?.claims?.is_anonymous === true };
}

/** Only allow redirects to our own pages (blocks "//evil.com" and full URLs). */
export function safeNextPath(value: unknown): string | null {
  return typeof value === "string" && /^\/(?![/\\])[\w\-/]*$/.test(value) ? value : null;
}
