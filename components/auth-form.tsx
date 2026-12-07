"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useActionState, type ReactNode } from "react";
import type { AuthState } from "@/app/login/actions";
import { Captcha } from "@/components/captcha";
import { LivePond } from "@/components/live-pond";
import { KoiLogo } from "@/components/koi-logo";
import { ui } from "@/components/ui";
import { Emoji } from "@/components/emoji";
import { asEmoji } from "@/lib/emoji";

type Mode = "login" | "signup" | "forgot" | "reset";

type Props = {
  mode: Mode;
  action: (state: AuthState, formData: FormData) => Promise<AuthState>;
};

/** Carries ?next=/join/... through login and signup, so invite links still work afterwards. */
function NextField() {
  const next = useSearchParams().get("next");
  if (!next) return null;
  return (
    <>
      <input type="hidden" name="next" value={next} />
      {next.startsWith("/join/") && (
        <p className="pixel-tile flex items-center gap-2 bg-[var(--card-2)] px-3 py-2 text-sm">
          <Emoji emoji="🔗" size={22} />
          <span>You&apos;ll go back to your group invite afterwards.</span>
        </p>
      )}
    </>
  );
}

/** "Log in" / "Create an account" link that keeps ?next, so switching forms doesn't lose the invite. */
function SwitchLink({ href, children }: { href: string; children: ReactNode }) {
  const next = useSearchParams().get("next");
  return (
    <Link href={next ? `${href}?next=${encodeURIComponent(next)}` : href} className={ui.link}>
      {children}
    </Link>
  );
}

const FEATURES = [
  { icon: "🧾", title: "Scan receipts", text: "Snap a photo and the total, date and shop fill themselves in." },
  { icon: "👥", title: "Split bills", text: "Share costs with friends and settle up in the fewest payments." },
  { icon: "🔁", title: "Track subscriptions", text: "Get reminded before Netflix or your phone plan renews." },
  { icon: "៛", title: "Dollars and riel", text: "Enter USD or KHR; every total is shown in one currency." },
];

const COPY: Record<Mode, { title: string; intro: string; submit: string }> = {
  login: { title: "Welcome back", intro: "Log in to see where your money went.", submit: "Log in" },
  signup: { title: "Create your account", intro: "Start tracking in under a minute.", submit: "Create account" },
  forgot: {
    title: "Forgot password",
    intro: "Enter your account's email and we'll send you a link to choose a new password.",
    submit: "Send reset link",
  },
  reset: { title: "New password", intro: "Choose a new password for your account.", submit: "Save new password" },
};

/** A text link a size smaller than ui.link, for next to a field label */
const smallLink = ui.link.replace("text-sm", "text-xs");

export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const isSignup = mode === "signup";
  const copy = COPY[mode];
  // A new password is chosen when signing up and when resetting; logging in types the current one
  const newPassword = isSignup || mode === "reset";

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="pixel-scene pixel-scene-tall hidden shadow-[3px_0_0_0_var(--ink)] lg:flex lg:flex-col lg:justify-between lg:p-10">
        <LivePond seed={3} />
        <p className="pixel-dialog flex w-fit items-center gap-3 px-4 py-3">
          <KoiLogo />
          <span className="font-display text-sm uppercase">Koin</span>
        </p>
        <div className="pixel-dialog max-w-md p-6">
          <h2 className="font-display text-sm leading-relaxed text-[var(--dialog-accent)] uppercase">All your money, in one calm place.</h2>
          <ul className="mt-6 space-y-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-3">
                <span aria-hidden className="flex w-6 shrink-0 justify-center pt-0.5 text-lg">
                  {asEmoji(f.icon) ? <Emoji emoji={f.icon} size={22} /> : f.icon}
                </span>
                <div>
                  <p className="font-bold">{f.title}</p>
                  <p className="text-sm text-[var(--dialog-muted)]">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 animate-pulse text-right text-xs text-[var(--dialog-accent)]">▼</p>
        </div>
      </section>

      <section className="flex flex-col items-center justify-center gap-8 p-6">
        <form action={formAction} className={`${ui.surface} w-full max-w-sm space-y-5 p-7`}>
          <div>
            <p className="mb-6 flex items-center gap-2.5 lg:hidden">
              <KoiLogo />
              <span className="font-display text-sm uppercase">Koin</span>
            </p>
            <h1 className="font-display text-lg leading-relaxed uppercase">{copy.title}</h1>
            <p className="mt-1 text-sm text-zinc-500">{copy.intro}</p>
          </div>
          {(mode === "login" || isSignup) && (
            <Suspense fallback={null}>
              <NextField />
            </Suspense>
          )}

          {isSignup && (
            <label className="block space-y-1.5">
              <span className={ui.label}>Name</span>
              <input name="name" type="text" autoComplete="name" className={ui.input} />
            </label>
          )}

          {mode !== "reset" && (
            <label className="block space-y-1.5">
              <span className={ui.label}>Email</span>
              <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={ui.input} />
            </label>
          )}

          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="password" className={ui.label}>
                  {mode === "reset" ? "New password" : "Password"}
                </label>
                {mode === "login" && (
                  <Link href="/forgot-password" className={smallLink}>
                    Forgot password?
                  </Link>
                )}
              </div>
              <input
                id="password"
                name="password"
                type="password"
                required
                minLength={newPassword ? 8 : undefined}
                autoComplete={newPassword ? "new-password" : "current-password"}
                className={ui.input}
              />
              {newPassword && <span className={ui.hint}>At least 8 characters.</span>}
            </div>
          )}

          {mode === "reset" && (
            <label className="block space-y-1.5">
              <span className={ui.label}>Repeat new password</span>
              <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={ui.input} />
            </label>
          )}

          {state.error && (
            <p role="alert" className={ui.error}>
              {state.error}
            </p>
          )}
          {state.message && (
            <p
              role="status"
              className="pixel-tile bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              {state.message}
            </p>
          )}

          {/* Supabase checks the captcha on everything that doesn't need a session yet */}
          {mode !== "reset" && <Captcha resetKey={state.key} />}

          <button type="submit" disabled={pending} className={`${ui.btnPrimary} w-full py-3`}>
            {pending ? "Please wait…" : copy.submit}
          </button>

          {mode === "forgot" && (
            <p className="text-center text-sm text-zinc-500">
              Remembered it?{" "}
              <Link href="/login" className={ui.link}>
                Log in
              </Link>
            </p>
          )}

          {(mode === "login" || isSignup) && (
            <p className="text-center text-sm text-zinc-500">
              {isSignup ? "Already have an account? " : "New here? "}
              <Suspense
                fallback={
                  <Link href={isSignup ? "/login" : "/signup"} className={ui.link}>
                    {isSignup ? "Log in" : "Create an account"}
                  </Link>
                }
              >
                <SwitchLink href={isSignup ? "/login" : "/signup"}>{isSignup ? "Log in" : "Create an account"}</SwitchLink>
              </Suspense>
            </p>
          )}
        </form>
      </section>
    </main>
  );
}
