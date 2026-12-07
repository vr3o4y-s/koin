import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { confirmNextPath } from "@/lib/supabase/user";

// Links in Koin's emails (confirm sign-up, reset password) land here. Handles both styles:
//   ?code=...                   Supabase's default: only works in the browser that asked for the email
//   ?token_hash=...&type=...    the README's email templates: works on any device or email app
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // e.g. someone who signed up from an invite link comes back to /join/<token> to join.
  // A password reset link always goes on to choosing the new password.
  const next = type === "recovery" ? "/reset-password" : (confirmNextPath(searchParams.get("next")) ?? "/");

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/auth/error`);
}
