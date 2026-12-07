import Link from "next/link";
import { ui } from "@/components/ui";
import { Emoji } from "@/components/emoji";

export default function AuthErrorPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className={`${ui.surface} flex max-w-sm flex-col gap-3 p-8 text-center`}>
        <div className="pixel-tile mx-auto flex size-12 items-center justify-center bg-amber-100 text-2xl dark:bg-amber-500/20">
          <Emoji emoji="🔗" size={36} />
        </div>
        <h1 className="font-display text-sm leading-relaxed uppercase">Link didn&apos;t work</h1>
        <p className="text-sm text-zinc-500">
          The link is invalid, has expired or was already used, or signing in with Google was cancelled.
          If it was a sign-up link, your email may already be confirmed: try logging in. To reset your
          password, ask for a new link.
        </p>
        <Link href="/login" className={`${ui.btnPrimary} w-full`}>
          Go to login
        </Link>
        <Link href="/forgot-password" className={`${ui.btnSecondary} w-full`}>
          Get a new password reset link
        </Link>
      </div>
    </main>
  );
}
