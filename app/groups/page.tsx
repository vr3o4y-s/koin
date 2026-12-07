import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { CreateGroupForm } from "@/components/group-forms";
import { ArrowRightIcon } from "@/components/icons";
import { Avatar, Card, EmptyState, PageSkeleton, Pill, ui } from "@/components/ui";
import { describeNet, myNet } from "@/lib/balances";
import { normalizeSplits, SPLIT_SELECT } from "@/lib/supabase/groups";
import { LOAD_FAILED, userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";

async function GroupsList() {
  const supabase = await createClient();
  const me = (await getUserId(supabase)) ?? "";
  // completed_at comes from supabase/15_complete_groups.sql; load without it until that's run (42703)
  const query = (withDone: boolean) =>
    supabase
      .from("groups")
      .select(`${withDone ? "completed_at, " : ""}id, name, created_by, group_members(user_id, role), splits(${SPLIT_SELECT})`)
      .order("name")
      .overrideTypes<GroupRow[], { merge: false }>();
  let res = await query(true);
  if (res.error?.code === "42703") res = await query(false);
  const { data: groups, error } = res;
  if (error) return <p className={ui.error}>{userMessage(error, LOAD_FAILED)}</p>;

  if (!groups?.length) {
    return (
      <EmptyState icon="👥" title="No groups yet">
        Create one for your roommates or a trip, then add people by email.
      </EmptyState>
    );
  }

  // Open groups first; finished ones go in their own section underneath
  const open = groups.filter((g) => !g.completed_at);
  const finished = groups.filter((g) => g.completed_at);
  return (
    <div className="space-y-6">
      {open.length > 0 && <GroupGrid groups={open} me={me} />}
      {finished.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-xs leading-relaxed text-zinc-500 uppercase">Done</h2>
          <GroupGrid groups={finished} me={me} />
        </section>
      )}
    </div>
  );
}

type GroupRow = {
  id: string;
  name: string;
  created_by: string;
  completed_at?: string | null;
  group_members: { user_id: string; role: string | null }[] | null;
  splits: Parameters<typeof normalizeSplits>[0];
};

function GroupGrid({ groups, me }: { groups: GroupRow[]; me: string }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {groups.map((g) => {
        const nets = myNet(normalizeSplits(g.splits), me);
        const owes = nets.some((n) => n.amount < 0);
        const count = g.group_members?.length ?? 0;
        const viewOnly = g.created_by !== me && g.group_members?.find((m) => m.user_id === me)?.role === "viewer";
        const done = Boolean(g.completed_at);
        return (
          <li key={g.id}>
            <Link
              href={`/groups/${g.id}`}
              className={`${ui.card} pixel-focus group flex items-center gap-4 hover:bg-[var(--card-2)]`}
            >
              <Avatar id={g.id} name={g.name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-semibold">
                  {g.name}
                  {done && <Pill tone="emerald">✅ Done</Pill>}
                  {viewOnly && <Pill tone="sky">👀 View only</Pill>}
                </p>
                <p className="text-xs text-zinc-500">
                  {count} member{count === 1 ? "" : "s"}
                </p>
                <p
                  className={`mt-1.5 text-sm font-medium ${
                    nets.length === 0
                      ? "text-zinc-500"
                      : owes
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {describeNet(nets)}
                </p>
              </div>
              <ArrowRightIcon className="text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-500" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function NewGroup() {
  return (
    <Card title="New group" hint="Then share its invite link: friends can look, then join with an account.">
      <CreateGroupForm />
    </Card>
  );
}

export default function GroupsPage() {
  return (
    <AppShell active="groups" title="Groups" description="Split bills with friends and see who owes whom.">
      <div className="space-y-4 md:space-y-6">
        <Suspense fallback={<PageSkeleton />}>
          <NewGroup />
          <div className="mt-4 md:mt-6">
            <GroupsList />
          </div>
        </Suspense>
      </div>
    </AppShell>
  );
}
