"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import { getUserId, safeNextPath } from "@/lib/supabase/user";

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

/**
 * "Continue with Google" (log in or sign up): send the browser to Google. It comes back through
 * /auth/confirm, then on to ?next (e.g. a group invite). No email is sent and there's no password.
 */
export async function signInWithGoogle(formData: FormData) {
  const next = safeNextPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await siteUrl()}/auth/confirm${next ? `?next=${encodeURIComponent(next)}` : ""}` },
  });
  if (error || !data.url) {
    console.error("Google sign-in failed to start:", error?.message);
    redirect("/auth/error");
  }
  redirect(data.url);
}

/** Forgot password: email a link that logs the person in and lets them choose a new password. */
export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return fail("Enter your email.");

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/reset-password`,
    captchaToken: captchaToken(formData),
  });
  if (error) {
    if (/captcha|rate limit|too many/i.test(error.message)) return fail(friendly(error.message));
    console.error("Password reset email failed:", error.status, error.message);
    return fail("Couldn't send the email right now. Please try again in a few minutes.");
  }
  // The same answer whether or not the email has an account, so nobody can use this to find out who uses Koin
  return {
    message: "If an account uses that email, a link to choose a new password is on its way. Check your inbox and spam folder.",
    key: Date.now(),
  };
}

/** After opening the reset link (which logs them in): set the new password, then go to the app. */
export async function resetPassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return fail("Password must be at least 8 characters.");
  if (password !== String(formData.get("confirm") ?? "")) return fail("The two passwords don't match.");

  const supabase = await createClient();
  if (!(await getUserId(supabase))) return fail("This reset link has expired. Ask for a new one from the login page.");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return fail(friendly(error.message));

  revalidatePath("/", "layout");
  redirect("/");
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
