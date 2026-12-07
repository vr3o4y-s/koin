import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { ActionButton } from "@/components/action-button";
import { AppShell } from "@/components/app-shell";
import { AddMemberForm, SharedExpenseForm } from "@/components/group-forms";
import { InviteLink } from "@/components/invite-link";
import { GroupLive } from "@/components/group-live";
import { PayDialog } from "@/components/pay-dialog";
import { RemindButton } from "@/components/remind-button";
import { EmojiText } from "@/components/emoji";
import { ArrowLeftIcon, ArrowRightIcon, XIcon } from "@/components/icons";
import { Avatar, Card, EmptyState, IconBadge, PageSkeleton, Pill, ui } from "@/components/ui";
import { formatMoney, isCurrency, type Currency } from "@/lib/currency";
import { formatDate, todayISO } from "@/lib/dates";
import { isPayMethod, PAY_METHODS, PROOF_BUCKET } from "@/lib/payments";
import { netBalances, settlementPlan } from "@/lib/settle";
import { loadGroup } from "@/lib/supabase/groups";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";
import { deleteGroup, deleteSplit, removeMember, setGroupCompleted, setMemberRole } from "../actions";

async function GroupContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const me = (await getUserId(supabase)) ?? "";
  const [group, { data: profile }] = await Promise.all([
    loadGroup(supabase, id),
    supabase.from("profiles").select("default_currency").eq("id", me).maybeSingle(),
  ]);

  if (!group) {
    return (
      <EmptyState icon="🔍" title="Group not found">
        It doesn&apos;t exist or you&apos;re not a member.{" "}
        <Link href="/groups" className={ui.link}>
          Back to groups
        </Link>
      </EmptyState>
    );
  }

  const isCreator = group.created_by === me;
  const canEdit = group.members.find((m) => m.id === me)?.role === "editor";
  const creatorName = group.members.find((m) => m.id === group.created_by)?.name ?? "the creator";
  const realName = (uid: string) => group.members.find((m) => m.id === uid)?.name ?? "Former member";
  // "You" at the start of a sentence, "you" inside one
  const nameOf = (uid: string) => (uid === me ? "You" : realName(uid));
  const nameMid = (uid: string) => (uid === me ? "you" : realName(uid));
  const emojiOf = (uid: string) => group.members.find((m) => m.id === uid)?.emoji ?? null;
  const plan = settlementPlan(group.splits);
  const done = group.completed_at !== null; // marked done: read-only until the creator reopens it
  const hasExpenses = group.splits.some((s) => !s.is_settlement);
  const manage = isCreator && !done;
  const balances = [...netBalances(group.splits)].flatMap(([currency, nets]) =>
    [...nets].filter(([, v]) => Math.abs(v) > 0.005).map(([uid, v]) => ({ uid, v, currency }))
  );
  const defaultCurrency: Currency = isCurrency(profile?.default_currency) ? profile.default_currency : "USD";

  // Proof photos are private: show them through short-lived signed links. The creator also gets
  // the shareable links, one per access level (made on first view, valid 7 days). Both at once.
  type InviteRow = { token: string; expires_at: string };
  const proofPaths = group.splits.flatMap((s) => (s.proof_path ? [s.proof_path] : []));
  const [signed, inviteRes] = await Promise.all([
    proofPaths.length ? supabase.storage.from(PROOF_BUCKET).createSignedUrls(proofPaths, 60 * 60) : null,
    manage
      ? Promise.all([
          supabase.rpc("get_group_invite", { gid: group.id, invite_role: "editor" }),
          supabase.rpc("get_group_invite", { gid: group.id, invite_role: "viewer" }),
          headers(),
        ])
      : null,
  ]);
  const proofUrls = new Map(
    (signed?.data ?? []).flatMap((u) => (u.path && u.signedUrl ? [[u.path, u.signedUrl] as const] : [])),
  );

  let invites: { editor: { url: string; expires: string }; viewer: { url: string; expires: string } } | null = null;
  if (inviteRes) {
    const [edit, view, h] = inviteRes;
    const editRow = (edit.data as InviteRow[] | null)?.[0];
    const viewRow = (view.data as InviteRow[] | null)?.[0];
    if (editRow && viewRow) {
      const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
      const link = (r: InviteRow) => ({
        url: `${proto}://${host}/join/${r.token}`,
        expires: `on ${formatDate(r.expires_at.slice(0, 10))}`,
      });
      invites = { editor: link(editRow), viewer: link(viewRow) };
    }
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link
            href="/groups"
            className="inline-flex items-center gap-1 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <ArrowLeftIcon width={16} height={16} /> All groups
          </Link>
          <GroupLive groupId={group.id} />
        </div>
        <div className="flex items-center gap-4">
          <Avatar id={group.id} name={group.name} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg leading-relaxed uppercase md:text-2xl">{group.name}</h1>
            {(done || !canEdit) && (
              <p className="mt-1 flex gap-2">
                {done && <Pill tone="emerald">✅ Done</Pill>}
                {!canEdit && <Pill tone="sky">👀 View only</Pill>}
              </p>
            )}
            <div className="mt-2 flex gap-2">
              {group.members.map((m) => (
                <span key={m.id} title={m.id === me ? "You" : m.name} className="ring-2 ring-[var(--card)]">
                  <Avatar id={m.id} name={m.name} emoji={m.emoji} size="sm" />
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {done && (
        <div className="pixel-box flex flex-wrap items-center gap-4 bg-emerald-50 p-4 dark:bg-emerald-500/10">
          <IconBadge tone="emerald">✅</IconBadge>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">This group is done</p>
            <p className="text-sm text-zinc-500">
              Everyone settled up and {isCreator ? "you" : creatorName} marked it done on{" "}
              {formatDate((group.completed_at ?? "").slice(0, 10))}. It&apos;s read-only now, kept for your records.
            </p>
          </div>
          {isCreator && (
            <ActionButton
              action={setGroupCompleted}
              fields={{ group_id: group.id, done: "false" }}
              label="Reopen group"
              pendingLabel="Reopening…"
              confirmText="Reopen this group so people can add expenses again?"
              className={ui.btnSecondary}
            />
          )}
        </div>
      )}

      <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-2">
        <Card title="Settle up" hint="The fewest payments that clear every balance">
          {plan.length === 0 ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <IconBadge tone="emerald">✓</IconBadge>
                <p className="text-sm text-zinc-500">Everyone is settled up</p>
              </div>
              {!done && hasExpenses && (
                <div className="border-t-2 border-dashed border-zinc-200 pt-4 dark:border-white/[0.08]">
                  {isCreator ? (
                    <>
                      <p className="mb-3 text-sm text-zinc-500">
                        All paid back? Mark the group as done to close it. It stays here, read-only, and you can reopen
                        it any time.
                      </p>
                      <ActionButton
                        action={setGroupCompleted}
                        fields={{ group_id: group.id, done: "true" }}
                        label={<EmojiText text="✅ Mark as done" size={18} />}
                        pendingLabel="Saving…"
                        confirmText="Mark this group as done? Nobody can add expenses until you reopen it."
                        className={`${ui.btnPrimary} px-4 py-2.5`}
                      />
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500">All paid back. {creatorName} can now mark the group as done.</p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <ul className="space-y-3">
              {plan.map((p) => (
                <li
                  key={`${p.from}-${p.to}-${p.currency}`}
                  className={`pixel-tile flex flex-wrap items-center gap-3 p-3 ${
                    p.from === me ? "bg-rose-50/70 dark:bg-rose-500/10" : p.to === me ? "bg-emerald-50/70 dark:bg-emerald-500/10" : "bg-zinc-50 dark:bg-white/[0.03]"
                  }`}
                >
                  <Avatar id={p.from} name={realName(p.from)} emoji={emojiOf(p.from)} size="sm" />
                  <ArrowRightIcon width={16} height={16} className="shrink-0 text-zinc-400" />
                  <Avatar id={p.to} name={realName(p.to)} emoji={emojiOf(p.to)} size="sm" />
                  {/* A minimum width, so on phones the buttons wrap onto their own line instead of squeezing the names */}
                  <p className="min-w-36 flex-1 text-sm">
                    <span className="font-medium">{nameOf(p.from)}</span> {p.from === me ? "pay" : "pays"}{" "}
                    <span className="font-medium">{nameMid(p.to)}</span>
                    <span className="block font-semibold tabular-nums">{formatMoney(p.amount, p.currency)}</span>
                  </p>
                  {/* Buttons wrap under the names on narrow phones */}
                  {!done && (p.from === me || p.to === me) && (
                    <div className="ml-auto flex gap-2">
                      {p.to === me && (
                        <RemindButton
                          name={nameOf(p.from)}
                          amount={formatMoney(p.amount, p.currency)}
                          groupName={group.name}
                          groupId={group.id}
                        />
                      )}
                      <PayDialog
                        groupId={group.id}
                        from={p.from}
                        to={p.to}
                        currency={p.currency}
                        amount={formatMoney(p.amount, p.currency)}
                        mode={p.from === me ? "payer" : "payee"}
                        other={nameOf(p.from === me ? p.to : p.from)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {plan.length > 0 && (
            <p className={`mt-4 ${ui.hint}`}>
              Paid someone back? Tap <strong>I paid</strong>. Got paid? Tap <strong>Got it</strong> (you can add how it
              was paid and a screenshot as proof). Waiting on someone? <strong>Remind</strong> sends them a friendly
              message.
              {isCreator && " Once everyone has paid, you can mark the group as done."}
            </p>
          )}

          {balances.length > 0 && (
            <details className="group mt-4 text-sm">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                <span className="transition group-open:rotate-90">›</span> Balances
              </summary>
              <ul className="mt-2 space-y-1.5">
                {balances.map((b) => (
                  <li key={`${b.uid}-${b.currency}`} className="flex items-center gap-2">
                    <Avatar id={b.uid} name={realName(b.uid)} emoji={emojiOf(b.uid)} size="sm" />
                    <span className="flex-1">{nameOf(b.uid)}</span>
                    <span
                      className={`font-medium tabular-nums ${b.v > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
                    >
                      {b.uid === me ? (b.v > 0 ? "get back " : "owe ") : b.v > 0 ? "gets back " : "owes "}
                      {formatMoney(Math.abs(b.v), b.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>

        <div className="space-y-4 md:space-y-6">
          <Card title="Members" hint={`${group.members.length} in this group`}>
            <ul className={`-my-2 ${ui.divide}`}>
              {group.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
                  <Avatar id={m.id} name={m.name} emoji={m.emoji} />
                  <span className="flex min-w-36 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                    {m.id === me ? "You" : m.name}
                    {m.id === group.created_by ? (
                      <Pill tone="emerald">Creator</Pill>
                    ) : m.role === "editor" ? (
                      <Pill tone="violet">✏️ Can edit</Pill>
                    ) : (
                      <Pill tone="sky">👀 Can view</Pill>
                    )}
                  </span>
                  {/* The buttons stay together and wrap as one row on phones */}
                  {((manage && m.id !== me) || (!isCreator && m.id === me)) && (
                    <div className="ml-auto flex gap-2">
                      {manage && m.id !== me && (
                        <ActionButton
                          action={setMemberRole}
                          fields={{ group_id: group.id, member_id: m.id, role: m.role === "editor" ? "viewer" : "editor" }}
                          label={m.role === "editor" ? "Make view-only" : "Allow editing"}
                          pendingLabel="Saving…"
                          className={ui.btnSecondary}
                        />
                      )}
                      {manage && m.id !== me && (
                        <ActionButton
                          action={removeMember}
                          fields={{ group_id: group.id, member_id: m.id }}
                          label="Remove"
                          confirmText={`Remove ${m.name} from the group?`}
                          className={ui.btnDanger}
                        />
                      )}
                      {!isCreator && m.id === me && (
                        <ActionButton
                          action={removeMember}
                          fields={{ group_id: group.id, member_id: me }}
                          label="Leave group"
                          confirmText="Leave this group?"
                          className={ui.btnDanger}
                        />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          {manage && (
            <Card title="Invite people" hint="Send a link: friends can look first, then join with an account">
              <div className="space-y-5">
                {invites && <InviteLink groupId={group.id} links={invites} />}
                <div className="border-t-2 border-dashed border-zinc-200 pt-4 dark:border-white/[0.08]">
                  <AddMemberForm groupId={group.id} />
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-[360px_1fr]">
        <Card
          title={done ? "Group done" : canEdit ? "Add shared expense" : "Your access"}
          hint={!done && canEdit ? "You paid; choose how to split it" : undefined}
        >
          {done ? (
            <div className="flex items-start gap-3">
              <IconBadge tone="emerald">🏁</IconBadge>
              <p className="text-sm text-zinc-500">
                No new expenses in a finished group.{" "}
                {isCreator ? "Reopen it above if something was missed." : `Ask ${creatorName} to reopen it if something was missed.`}
              </p>
            </div>
          ) : !canEdit ? (
            <div className="flex items-start gap-3">
              <IconBadge tone="sky">👀</IconBadge>
              <p className="text-sm text-zinc-500">
                You have view-only access. You can see every expense and record your own payments under Settle up.
                Ask {creatorName} if you need to add expenses.
              </p>
            </div>
          ) : group.members.length < 2 ? (
            <div className="flex items-start gap-3">
              <IconBadge tone="amber">👋</IconBadge>
              <p className="text-sm text-zinc-500">
                A bill needs at least two people. {isCreator
                  ? "Send a friend the link in Invite people (they can look first, then sign up to join), or add them by email. Then you can add expenses here."
                  : "Wait for someone else to join, then you can add expenses here."}
              </p>
            </div>
          ) : (
            <SharedExpenseForm
              groupId={group.id}
              members={group.members}
              me={me}
              defaultCurrency={defaultCurrency}
              today={todayISO()}
            />
          )}
        </Card>

        <section className={`${ui.surface} overflow-hidden`}>
          <h2 className="px-5 py-4 font-display text-xs leading-relaxed uppercase">Activity</h2>
          {group.splits.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState icon="🧾" title="No shared expenses yet">
                Add the first bill and everyone&apos;s share is worked out for you.
              </EmptyState>
            </div>
          ) : (
            <ul className={`border-t-2 border-dashed border-zinc-200 dark:border-white/[0.08] ${ui.divide}`}>
              {group.splits.map((s) => {
                const myShare = s.shares.find((sh) => sh.user_id === me);
                const payee = s.shares[0]?.user_id ?? "";
                // Expenses: only the payer deletes. Payments: either person (or whoever recorded it) can undo.
                const canDelete = s.is_settlement ? [s.paid_by, payee, s.recorded_by].includes(me) : s.paid_by === me;
                const proofUrl = s.proof_path ? proofUrls.get(s.proof_path) : undefined;
                const recordedBy =
                  s.is_settlement && s.recorded_by && s.recorded_by === payee ? `confirmed by ${nameMid(payee)}` : null;
                return (
                  <li key={s.id} className="group flex items-center gap-3 px-5 py-3">
                    <IconBadge tone={s.is_settlement ? "emerald" : "neutral"}>{s.is_settlement ? "🤝" : "🧾"}</IconBadge>
                    <div className="min-w-0 flex-1">
                      {s.is_settlement ? (
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                          <span className="truncate">
                            {nameOf(s.paid_by)} paid {nameMid(payee)} back
                          </span>
                          {isPayMethod(s.pay_method) && <Pill tone="emerald">{PAY_METHODS[s.pay_method]}</Pill>}
                          {proofUrl && (
                            <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="pixel-focus">
                              <Pill tone="amber">📷 Proof</Pill>
                            </a>
                          )}
                        </p>
                      ) : (
                        <p className="truncate text-sm font-medium">{s.description || "Expense"}</p>
                      )}
                      <p className="text-xs text-zinc-500">
                        {formatDate(s.date)}
                        {!s.is_settlement && ` · ${nameOf(s.paid_by)} paid · split ${s.shares.length} ways`}
                        {recordedBy && ` · ${recordedBy}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums">
                        {formatMoney(Number(s.total_amount), s.currency)}
                      </p>
                      {!s.is_settlement && myShare && (
                        <p className="text-xs text-zinc-500 tabular-nums">
                          your share {formatMoney(Number(myShare.share_amount), s.currency)}
                        </p>
                      )}
                    </div>
                    {/* Same slot on every row, with or without the button, so the amounts line up */}
                    <div className="flex w-7 shrink-0 justify-end">
                      {canDelete && !done && (
                        <ActionButton
                          action={deleteSplit}
                          fields={{ split_id: s.id }}
                          label={<XIcon width={16} height={16} />}
                          ariaLabel={s.is_settlement ? "Undo this payment" : "Delete for everyone"}
                          confirmText={
                            s.is_settlement
                              ? "Undo this payment? The amount will show as owed again."
                              : "Delete this for everyone in the group?"
                          }
                          className={`${ui.iconBtn} md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100`}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {isCreator && (
        <section className={`${ui.card} flex flex-wrap items-center justify-between gap-4`}>
          <div className="min-w-0">
            <h2 className="font-display text-xs leading-relaxed uppercase">Delete group</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Removes the group, its expenses and payments for everyone, including the shares in their spending. This
              can&apos;t be undone.
            </p>
          </div>
          <ActionButton
            action={deleteGroup}
            fields={{ group_id: group.id }}
            label="Delete group"
            pendingLabel="Deleting…"
            confirmText={
              plan.length > 0
                ? `Delete "${group.name}"? Some people still owe money, and that record will be gone too. This can't be undone.`
                : `Delete "${group.name}" for everyone? This can't be undone.`
            }
            className={ui.btnDanger}
          />
        </section>
      )}
    </div>
  );
}

export default function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <AppShell active="groups">
      <Suspense fallback={<PageSkeleton />}>
        <GroupContent params={params} />
      </Suspense>
    </AppShell>
  );
}
