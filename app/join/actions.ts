"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AuthState } from "@/app/login/actions";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/supabase/errors";
import { getUserId } from "@/lib/supabase/user";

const fail = (error: string): AuthState => ({ error, key: Date.now() });

async function join(supabase: Awaited<ReturnType<typeof createClient>>, token: string): Promise<AuthState> {
  const { data: groupId, error } = await supabase.rpc("join_group_with_invite", { tok: token });
  const failed = "Couldn't join the group. Please try again.";
  if (error) return fail(userMessage(error, failed));
  if (!groupId) return fail(failed);
  revalidatePath("/", "layout");
  redirect(`/groups/${groupId}`);
}

/** Logged in: join. People without an account see the group read-only and sign up first. */
export async function joinGroup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return fail("You are logged out. Reload the page.");
  return join(supabase, String(formData.get("token") ?? ""));
}
