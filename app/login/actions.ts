"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/supabase/user";

export type AuthState = { error?: string; message?: string; key?: number };

function readCredentials(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

/** Set by the Turnstile widget when captcha is enabled; Supabase verifies it. */
function captchaToken(formData: FormData) {
  return String(formData.get("captcha_token") ?? "") || undefined;
}

// Every failure gets a new key, so the form can reset its single-use captcha
const fail = (error: string): AuthState => ({ error, key: Date.now() });

function friendly(message: string) {
  if (/captcha/i.test(message)) return "Please complete the human check and try again.";
  if (/rate limit|too many/i.test(message)) return "Too many attempts right now. Please wait a few minutes and try again.";
  return message;
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  if (!email || !password) return fail("Enter your email and password.");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken: captchaToken(formData) },
  });
  if (error) return fail(friendly(error.message));

  redirect(safeNextPath(formData.get("next")) ?? "/");
}

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!email || !password) return fail("Enter your email and password.");
  if (password.length < 8) return fail("Password must be at least 8 characters.");

  // e.g. /join/<token>: after confirming their email they land back on the group invite
  const next = safeNextPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await siteUrl()}/auth/confirm${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      data: { name },
      captchaToken: captchaToken(formData),
    },
  });
  if (error) return fail(friendly(error.message));

  // Email confirmation turned off in Supabase: already logged in, go straight on
  if (data.session) redirect(next ?? "/");
  return {
    message: next?.startsWith("/join/")
      ? "Check your email for a confirmation link. It brings you back to the group to join."
      : "Check your email for a confirmation link, then log in.",
    key: Date.now(),
  };
}

/** Change the password of the logged-in account. */
export async function setPassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return fail("Password must be at least 8 characters.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("You are logged out. Log in again.");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return fail(friendly(error.message));

  revalidatePath("/", "layout");
  return { message: "Password saved. You can now log in on any device.", key: Date.now() };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
