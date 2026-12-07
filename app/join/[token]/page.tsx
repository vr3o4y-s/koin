import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionButton } from "@/components/action-button";
import { ArrowRightIcon } from "@/components/icons";
import { LivePond } from "@/components/live-pond";
import { Emoji } from "@/components/emoji";
import { KoiLogo } from "@/components/koi-logo";
import { Avatar, Card, EmptyState, IconBadge, PageSkeleton, Pill, ui } from "@/components/ui";
import { formatMoney } from "@/lib/currency";
import { formatDate } from "@/lib/dates";
import { parseInviteView, type InviteView } from "@/lib/invite-view";
import { settlementPlan } from "@/lib/settle";
import { createClient } from "@/lib/supabase/server";
import { getSessionInfo } from "@/lib/supabase/user";
import { joinGroup } from "../actions";

export const metadata: Metadata = { title: "Join a group" };

type Preview = { group_name: string; inviter_name: string; member_count: number; role: "editor" | "viewer" };

/** Shown on this page; the full list is in the group once you've joined */
const RECENT = 8;

async function loadInvite(token: string): Promise<{ view: InviteView | null; preview: Preview | null }> {
  const supabase = await createClient();
  const res = await supabase.rpc("invite_group_view", { tok: token });
  // Until supabase/18_invite_view.sql is run, show the short summary instead
  if (res.error?.code === "PGRST202") {
    const { data } = await supabase.rpc("invite_preview", { tok: token });
    return { view: null, preview: (data as Preview[] | null)?.[0] ?? null };
  }
  return { view: parseInviteView(res.data), preview: null };
}

function BrokenLink() {
  return (
    <div className={`${ui.card} w-full max-w-md`}>
      <EmptyState icon="🔗" title="This invite link doesn't work">
        It may have expired or been reset, or the group is finished. Ask whoever sent it for a new one.
      </EmptyState>
      <p className="mt-5 text-center">
        <Link href="/" className={ui.link}>
          Go to Koin
        </Link>
      </p>
    </div>
  );
}

/** What you can do next: sign up / log in, join, or open the group you're already in. */
function JoinBox({ token, userId, isMember, groupId }: { token: string; userId: string | null; isMember: boolean; groupId: string | null }) {
  const next = encodeURIComponent(`/join/${token}`);
  if (isMember && groupId) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-zinc-500">You&apos;re already in this group.</p>
        <Link href={`/groups/${groupId}`} className={`${ui.btnPrimary} pixel-focus px-6 py-3`}>
          Open group <ArrowRightIcon width={16} height={16} />
        </Link>
      </div>
    );
  }
  if (userId) {
    return (
      <ActionButton
        action={joinGroup}
        fields={{ token }}
        label="Join group"
        pendingLabel="Joining…"
        className={`${ui.btnPrimary} px-6 py-3`}
      />
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-500">
        You&apos;re looking without an account. To join and add bills, use an account so you can come back to it
        from any device.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href={`/signup?next=${next}`} className={`${ui.btnPrimary} pixel-focus px-5 py-3`}>
          Create account to join
        </Link>
        <Link href={`/login?next=${next}`} className={`${ui.btnSecondary} pixel-focus px-5 py-3`}>
          Log in
        </Link>
      </div>
      <p className={ui.hint}>Free, takes a minute. You come straight back here to join.</p>
    </div>
  );
}

async function JoinContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Tokens are 64 hex characters; anything else can't be valid, so skip the lookup
  if (!/^[a-f0-9]{64}$/.test(token)) return <BrokenLink />;

  const supabase = await createClient();
  const [{ view, preview }, { userId }] = await Promise.all([loadInvite(token), getSessionInfo(supabase)]);
  const head = view
    ? { group: view.groupName, inviter: view.inviterName, role: view.role, count: view.members.length }
    : preview
      ? { group: preview.group_name, inviter: preview.inviter_name, role: preview.role, count: preview.member_count }
      : null;
  if (!head) return <BrokenLink />;

  const nameOf = (id: string) => view?.members.find((m) => m.id === id)?.name ?? "Member";
  const emojiOf = (id: string) => view?.members.find((m) => m.id === id)?.emoji ?? null;
  const plan = view ? settlementPlan(view.splits) : [];
  const recent = view?.splits.slice(0, RECENT) ?? [];

  return (
    <div className="w-full max-w-3xl space-y-4 md:space-y-6">
      <div className={`${ui.surface} overflow-hidden`}>
        <div className="pixel-scene h-28 shadow-[0_3px_0_0_var(--ink)]">
          <LivePond seed={4} />
        </div>
        <div className="space-y-5 p-6 md:p-7">
          <div>
            <p className="text-sm text-zinc-500">{head.inviter} invited you to split bills in</p>
            <h1 className="mt-2 font-display text-lg leading-relaxed uppercase">{head.group}</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {head.count} member{head.count === 1 ? "" : "s"}
              {view && ` · ${view.splits.filter((s) => !s.is_settlement).length} bills so far`}
            </p>
            <p className="pixel-tile mt-4 flex max-w-xl items-start gap-2 bg-[var(--card-2)] px-3 py-2 text-sm">
              <Emoji emoji={head.role === "viewer" ? "👀" : "✏️"} size={20} />
              <span>
                {head.role === "viewer"
                  ? "Joining gives you view access: you'll see every expense and can record your own payments."
                  : "Joining gives you edit access: you can add shared expenses and settle up."}
              </span>
            </p>
          </div>
          <div className="border-t-2 border-dashed border-zinc-200 pt-5 dark:border-white/[0.08]">
            <JoinBox token={token} userId={userId} isMember={view?.isMember ?? false} groupId={view?.groupId ?? null} />
          </div>
        </div>
      </div>

      {view && (
        <>
          <p className="flex items-center justify-center gap-2 text-center text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            <Emoji emoji="👀" size={20} /> Preview · read only
          </p>
          <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-2">
            <Card title="Settle up" hint="Who owes whom right now">
              {plan.length === 0 ? (
                <div className="flex items-center gap-3">
                  <IconBadge tone="emerald">✓</IconBadge>
                  <p className="text-sm text-zinc-500">Everyone is settled up</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {plan.map((p) => (
                    <li
                      key={`${p.from}-${p.to}-${p.currency}`}
                      className="pixel-tile flex items-center gap-3 bg-zinc-50 p-3 dark:bg-white/[0.03]"
                    >
                      <Avatar id={p.from} name={nameOf(p.from)} emoji={emojiOf(p.from)} size="sm" />
                      <ArrowRightIcon width={16} height={16} className="shrink-0 text-zinc-400" />
                      <Avatar id={p.to} name={nameOf(p.to)} emoji={emojiOf(p.to)} size="sm" />
                      <p className="min-w-0 flex-1 text-sm">
                        <span className="font-medium">{nameOf(p.from)}</span> pays{" "}
                        <span className="font-medium">{nameOf(p.to)}</span>
                        <span className="block font-semibold tabular-nums">{formatMoney(p.amount, p.currency)}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Members" hint={`${view.members.length} in this group`}>
              <ul className={`-my-2 ${ui.divide}`}>
                {view.members.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2">
                    <Avatar id={m.id} name={m.name} emoji={m.emoji} />
                    <span className="flex-1 text-sm font-medium">
                      {m.id === userId ? "You" : m.name}
                      {m.id === view.createdBy && (
                        <span className="ml-2">
                          <Pill tone="emerald">Creator</Pill>
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <section className={`${ui.surface} overflow-hidden`}>
            <h2 className="px-5 py-4 font-display text-xs leading-relaxed uppercase">Recent activity</h2>
            {recent.length === 0 ? (
              <div className="px-5 pb-5">
                <EmptyState icon="🧾" title="No shared expenses yet">
                  Once you join, you can add the first bill.
                </EmptyState>
              </div>
            ) : (
              <ul className={`border-t-2 border-dashed border-zinc-200 dark:border-white/[0.08] ${ui.divide}`}>
                {recent.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <IconBadge tone={s.is_settlement ? "emerald" : "neutral"}>{s.is_settlement ? "🤝" : "🧾"}</IconBadge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {s.is_settlement
                          ? `${nameOf(s.paid_by)} paid ${nameOf(s.shares[0]?.user_id ?? "")} back`
                          : s.description || "Expense"}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {formatDate(s.date)}
                        {!s.is_settlement && ` · ${nameOf(s.paid_by)} paid · split ${s.shares.length} ways`}
                      </p>
                    </div>
                    <p className="text-sm font-semibold tabular-nums">{formatMoney(Number(s.total_amount), s.currency)}</p>
                  </li>
                ))}
              </ul>
            )}
            {view.splits.length > RECENT && (
              <p className={`border-t-2 border-dashed border-zinc-200 px-5 py-3 dark:border-white/[0.08] ${ui.hint}`}>
                Showing the latest {RECENT} of {view.splits.length}. Join to see everything.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-4 py-8 md:p-6">
      <Link href="/" className="pixel-focus flex items-center gap-2.5">
        <KoiLogo />
        <span className="font-display text-sm uppercase">Koin</span>
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <JoinContent params={params} />
      </Suspense>
    </main>
  );
}
