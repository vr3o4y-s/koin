import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { BudgetList, type BudgetRow } from "@/components/charts/budget-list";
import { CategoryBars } from "@/components/charts/category-bars";
import { MonthlyTrendChart } from "@/components/charts/monthly-trend-chart";
import { LivePond } from "@/components/live-pond";
import { ArrowRightIcon, CameraIcon, PlusIcon, UsersIcon } from "@/components/icons";
import { Avatar, Card, IconBadge, PageSkeleton, ui } from "@/components/ui";
import { DEFAULT_KHR_PER_USD, formatMoney, isCurrency } from "@/lib/currency";
import { dayHeading, greeting, todayISO } from "@/lib/dates";
import {
  lastMonths,
  monthKey,
  monthLabel,
  monthToDateComparison,
  totalsByCategory,
  totalsByMonth,
  type SpendRow,
} from "@/lib/stats";
import { costTotals, upcoming, relativeDays, type Subscription } from "@/lib/subscriptions";
import { myDebts, myNet } from "@/lib/balances";
import { distinctNames } from "@/lib/names";
import { loadProfiles, normalizeSplits, SPLIT_SELECT } from "@/lib/supabase/groups";
import { LOAD_FAILED, userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getSessionInfo } from "@/lib/supabase/user";

type GroupRow = {
  id: string;
  name: string;
  group_members: { user_id: string }[] | null;
  splits: Parameters<typeof normalizeSplits>[0];
};

type Row = SpendRow & {
  id: string;
  amount: number;
  currency: string;
  note: string | null;
};

function Delta({ change, lastMonthSoFar }: { change: number | null; lastMonthSoFar: number }) {
  if (change === null) return <p className="mt-2 text-sm text-[var(--dialog-muted)]">Nothing last month to compare with yet</p>;
  const pct = Math.round(Math.abs(change) * 100);
  const up = change > 0;
  // Arrow + words, never color alone
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--dialog-muted)]">
      <span className={`px-2 py-0.5 font-bold text-[#10283d] ${up ? "bg-[#ffb48a]" : "bg-[#9fe58a]"}`}>
        {up ? "▲" : "▼"} {pct}% {up ? "more" : "less"}
      </span>
      than the same days last month ({formatMoney(lastMonthSoFar, "USD")})
    </p>
  );
}

async function Dashboard() {
  const supabase = await createClient();
  const { userId } = await getSessionInfo(supabase);
  const today = todayISO();
  const months = lastMonths(monthKey(today), 6);

  const [{ data: profile }, txRes, subsRes, groupsRes, budgetsRes] = await Promise.all([
    supabase.from("profiles").select("name, khr_per_usd").eq("id", userId ?? "").maybeSingle(),
    supabase
      .from("transactions")
      .select("id, amount, currency, amount_usd, note, date, category_id, categories(name, icon)")
      .gte("date", `${months[0]}-01`)
      .lte("date", today)
      .order("date", { ascending: false })
      .overrideTypes<Row[], { merge: false }>(),
    supabase
      .from("subscriptions")
      .select("id, name, amount, currency, billing_cycle, next_billing_date, remind_days_before, is_active, billing_day")
      .eq("is_active", true)
      .overrideTypes<Subscription[], { merge: false }>(),
    supabase
      .from("groups")
      .select(`id, name, group_members(user_id), splits(${SPLIT_SELECT})`)
      .overrideTypes<GroupRow[], { merge: false }>(),
    // Budgets come from 17_budgets_avatars_live.sql; until it's run this errors and there are simply no budgets
    supabase.from("categories").select("id, name, icon, monthly_budget_usd").not("monthly_budget_usd", "is", null),
  ]);

  if (txRes.error) return <p className={ui.error}>{userMessage(txRes.error, LOAD_FAILED)}</p>;
  const rows = txRes.data ?? [];

  const { thisMonth, lastMonthSoFar, change } = monthToDateComparison(rows, today);
  const currentMonth = monthKey(today);
  const monthRows = rows.filter((r) => monthKey(r.date) === currentMonth);
  const byCategory = totalsByCategory(monthRows);
  const trend = totalsByMonth(rows, months).map((m) => ({
    ...m,
    label: monthLabel(m.key),
    longLabel: monthLabel(m.key, "long"),
  }));
  const recent = rows.slice(0, 6);
  const spentBy = new Map(byCategory.map((c) => [c.id, c.total]));
  const budgets: BudgetRow[] = (budgetsRes.error ? [] : (budgetsRes.data ?? []))
    .map((c) => ({
      id: c.id as string,
      name: c.name as string,
      icon: (c.icon as string | null) ?? null,
      budgetUsd: Number(c.monthly_budget_usd),
      spentUsd: spentBy.get(c.id as string) ?? 0,
    }))
    // Most used first, so the ones that need attention are on top
    .sort((a, b) => b.spentUsd / b.budgetUsd - a.spentUsd / a.budgetUsd);
  const subs = (subsRes.data ?? []).filter((s) => isCurrency(s.currency));
  const soon = upcoming(subs, today, 30).slice(0, 5);
  const groups = (groupsRes.data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    memberIds: (g.group_members ?? []).map((m) => m.user_id),
    splits: normalizeSplits(g.splits),
  }));
  const groupNets = myNet(groups.flatMap((g) => g.splits), userId ?? "");
  // Who exactly: one line per person per group, with names like the group page shows them
  const debts = myDebts(groups, userId ?? "");
  const people = await loadProfiles(supabase, [...new Set(debts.map((d) => d.other))]);
  const profileName = new Map(people.map((p) => [p.id, p.name]));
  const emojiOf = new Map(people.map((p) => [p.id, p.avatar_emoji ?? null]));
  const nameIn = new Map(groups.map((g) => [g.id, distinctNames(g.memberIds, profileName)]));
  const nameOf = (groupId: string, uid: string) => nameIn.get(groupId)?.get(uid) ?? "Former member";
  const owed = groupNets.filter((n) => n.amount > 0);
  const owe = groupNets.filter((n) => n.amount < 0);
  const subTotals = costTotals(subs, Number(profile?.khr_per_usd) || DEFAULT_KHR_PER_USD);
  const firstName = profile?.name?.trim().split(/\s+/)[0];

  return (
    <div className="space-y-4 md:space-y-6">
      <div>
        <p className="text-sm text-zinc-500">{monthLabel(currentMonth, "long")}</p>
        <h1 className="mt-2 font-display text-lg leading-relaxed uppercase md:text-2xl">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>
      </div>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-3">
        {/* The live pond with an RPG-style dialog box on top */}
        <section className="pixel-box pixel-scene flex min-h-80 flex-col justify-end p-5 pt-28 md:p-7 md:pt-36 lg:col-span-2">
          <LivePond seed={1} />
          <div className="pixel-dialog p-5 md:max-w-xl">
            <p className="font-display text-[10px] tracking-wider text-[var(--dialog-accent)] uppercase">Spent this month</p>
            <p className="mt-3 text-5xl font-bold tabular-nums md:text-6xl">{formatMoney(thisMonth, "USD")}</p>
            <Delta change={change} lastMonthSoFar={lastMonthSoFar} />
            <p className="mt-1 text-sm text-[var(--dialog-muted)]">
              {monthRows.length} transaction{monthRows.length === 1 ? "" : "s"}
              {byCategory[0] && ` · most on ${byCategory[0].name}`}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/transactions?add=1" className={`${ui.btnPrimary} pixel-focus`}>
                <PlusIcon /> Add expense
              </Link>
              <Link href="/transactions?add=1#scan" className={`${ui.btnPrimary} pixel-btn-light pixel-focus`}>
                <CameraIcon /> Scan receipt
              </Link>
              <Link href="/groups" className={`${ui.btnPrimary} pixel-btn-light pixel-focus`}>
                <UsersIcon /> Split a bill
              </Link>
            </div>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-1">
          <Card
            title="Groups"
            action={
              <Link href="/groups" className={ui.link}>
                Settle up
              </Link>
            }
          >
            {groupNets.length === 0 ? (
              <div className="flex items-center gap-3">
                <IconBadge tone="emerald">✓</IconBadge>
                <p className="text-sm text-zinc-500">You&apos;re all settled up</p>
              </div>
            ) : (
              <dl className="space-y-3">
                {owed.map((n) => (
                  <div key={"owed" + n.currency}>
                    <dt className="text-xs font-medium text-zinc-500">You are owed</dt>
                    <dd className="text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatMoney(n.amount, n.currency)}
                    </dd>
                  </div>
                ))}
                {owe.map((n) => (
                  <div key={"owe" + n.currency}>
                    <dt className="text-xs font-medium text-zinc-500">You owe</dt>
                    <dd className="text-xl font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(-n.amount, n.currency)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {debts.length > 0 && (
              <ul className="mt-4 space-y-1 border-t-2 border-dashed border-zinc-200 pt-3 dark:border-white/[0.08]">
                {debts.slice(0, 4).map((d) => {
                  const name = nameOf(d.groupId, d.other);
                  return (
                    <li key={`${d.groupId}-${d.other}-${d.currency}-${d.direction}`}>
                      <Link
                        href={`/groups/${d.groupId}`}
                        className="pixel-focus -mx-2 flex items-center gap-2.5 px-2 py-1.5 hover:bg-[var(--card-2)]"
                      >
                        <Avatar id={d.other} name={name} emoji={emojiOf.get(d.other)} size="sm" />
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate">
                            {d.direction === "owe" ? (
                              <>
                                You owe <strong>{name}</strong>
                              </>
                            ) : (
                              <>
                                <strong>{name}</strong> owes you
                              </>
                            )}
                          </span>
                          <span className="block truncate text-xs text-zinc-500">
                            {groups.find((g) => g.id === d.groupId)?.name}
                          </span>
                        </span>
                        <span
                          className={`text-sm font-semibold tabular-nums ${
                            d.direction === "owe" ? "text-rose-600 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {formatMoney(d.amount, d.currency)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
                {debts.length > 4 && (
                  <li className="pt-1 text-xs text-zinc-500">
                    +{debts.length - 4} more in{" "}
                    <Link href="/groups" className={ui.link}>
                      Groups
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </Card>

          <Card
            title="Subscriptions"
            action={
              <Link href="/subscriptions" className={ui.link}>
                Manage
              </Link>
            }
          >
            <p className="text-xl font-semibold tabular-nums">
              {formatMoney(subTotals.monthlyUsd, "USD")}
              <span className="text-sm font-normal text-zinc-500"> / month</span>
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {subTotals.activeCount} active
              {soon[0] && ` · next: ${soon[0].name} ${relativeDays(soon[0].daysLeft)}`}
            </p>
          </Card>
        </div>
      </div>

      {budgets.length > 0 && (
        <Card
          title="Budgets"
          hint="This month, in USD"
          action={
            <Link href="/settings#categories" className={ui.link}>
              Edit
            </Link>
          }
        >
          <BudgetList rows={budgets} />
        </Card>
      )}

      <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
        <Card title="Spending by category" hint="This month, in USD">
          <CategoryBars data={byCategory} />
          {budgets.length === 0 && (
            <p className={`mt-4 ${ui.hint}`}>
              Tip: set a monthly budget for a category in{" "}
              <Link href="/settings#categories" className={ui.link}>
                Settings
              </Link>{" "}
              and it shows up here with a progress bar.
            </p>
          )}
        </Card>
        <Card title="Monthly spending" hint="Last 6 months, in USD">
          <MonthlyTrendChart data={trend} />
        </Card>
      </div>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
        <Card
          title="Recent transactions"
          action={
            <Link href="/transactions" className={`${ui.link} inline-flex items-center gap-1`}>
              See all <ArrowRightIcon width={16} height={16} />
            </Link>
          }
        >
          {recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">
              Nothing yet.{" "}
              <Link href="/transactions?add=1" className={ui.link}>
                Add your first expense
              </Link>
            </p>
          ) : (
            <ul className={`-my-2 ${ui.divide}`}>
              {recent.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <IconBadge>{t.categories?.icon ?? "💸"}</IconBadge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.note || t.categories?.name || "Expense"}</p>
                    <p className="text-xs text-zinc-500">
                      {dayHeading(t.date, today)}
                      {t.categories && t.note ? ` · ${t.categories.name}` : ""}
                    </p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatMoney(Number(t.amount), isCurrency(t.currency) ? t.currency : "USD")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Coming up" hint="Subscriptions renewing in the next 30 days">
          {soon.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">Nothing renews in the next 30 days.</p>
          ) : (
            <ul className={`-my-2 ${ui.divide}`}>
              {soon.map((s) => {
                const remind = s.daysLeft <= s.remind_days_before;
                return (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <IconBadge tone={remind ? "amber" : "violet"}>{remind ? "🔔" : "🔁"}</IconBadge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{s.name}</p>
                      <p className={`text-xs ${remind ? "font-medium text-amber-700 dark:text-amber-400" : "text-zinc-500"}`}>
                        Renews {relativeDays(s.daysLeft)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold tabular-nums">{formatMoney(Number(s.amount), s.currency)}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <AppShell active="home">
      <Suspense fallback={<PageSkeleton />}>
        <Dashboard />
      </Suspense>
    </AppShell>
  );
}
