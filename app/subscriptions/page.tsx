import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { SubscriptionForm } from "@/components/subscription-form";
import { Card, EmptyState, IconBadge, PageSkeleton, Pill, StatTile, ui } from "@/components/ui";
import { DEFAULT_KHR_PER_USD, formatMoney, isCurrency, type Currency } from "@/lib/currency";
import { formatDate, todayISO } from "@/lib/dates";
import {
  costTotals,
  daysUntil,
  dueForReminder,
  monthlyCostUsd,
  relativeDays,
  type Subscription,
} from "@/lib/subscriptions";
import { LOAD_FAILED, userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";
import { deleteSubscription, setActive } from "./actions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MobileCollapse } from "@/components/mobile-collapse";

type Row = Subscription & { category_id: string | null; categories: { name: string; icon: string | null } | null };

async function SubscriptionsContent() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  const today = todayISO();

  const [profileRes, categoriesRes, subsRes] = await Promise.all([
    supabase.from("profiles").select("default_currency, khr_per_usd").eq("id", userId ?? "").maybeSingle(),
    supabase.from("categories").select("id, name, icon").order("name"),
    supabase
      .from("subscriptions")
      .select(
        "id, name, amount, currency, billing_cycle, next_billing_date, remind_days_before, is_active, billing_day, category_id, categories(name, icon)"
      )
      .order("next_billing_date")
      .overrideTypes<Row[], { merge: false }>(),
  ]);
  const error = profileRes.error ?? categoriesRes.error ?? subsRes.error;
  if (error) return <p className={ui.error}>{userMessage(error, LOAD_FAILED)}</p>;

  const rate = Number(profileRes.data?.khr_per_usd) || DEFAULT_KHR_PER_USD;
  const defaultCurrency: Currency = isCurrency(profileRes.data?.default_currency)
    ? profileRes.data.default_currency
    : "USD";
  const subs = (subsRes.data ?? []).map((s) => ({ ...s, currency: isCurrency(s.currency) ? s.currency : "USD" })) as Row[];
  const totals = costTotals(subs, rate);
  const reminders = dueForReminder(subs, today);
  const categories = categoriesRes.data ?? [];

  return (
    <div className="space-y-4 md:space-y-6">
      {reminders.length > 0 && (
        <section role="status" className="pixel-box flex items-start gap-3 bg-amber-50 p-4 dark:bg-amber-500/10">
          <IconBadge tone="amber">🔔</IconBadge>
          <div>
            <p className="font-semibold text-amber-900 dark:text-amber-200">Renewing soon</p>
            <ul className="mt-0.5 space-y-0.5 text-sm text-amber-800 dark:text-amber-300/90">
              {reminders.map((s) => (
                <li key={s.id}>
                  <span className="font-medium">{s.name}</span> renews {relativeDays(s.daysLeft)} ·{" "}
                  {formatMoney(Number(s.amount), s.currency)}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-3 md:gap-6">
        <StatTile label="Per month" value={formatMoney(totals.monthlyUsd, "USD")} icon="📅" tone="violet" />
        <StatTile label="Per year" value={formatMoney(totals.yearlyUsd, "USD")} icon="🗓️" tone="sky" />
        <StatTile label="Active" value={totals.activeCount} hint={`of ${subs.length} total`} icon="🔁" tone="emerald" />
      </div>

      <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-[360px_1fr]">
        <div className="lg:sticky lg:top-10">
          <MobileCollapse label="+ Add subscription" defaultOpen={subs.length === 0}>
            <Card title="Add subscription">
              <SubscriptionForm categories={categories} defaultCurrency={defaultCurrency} today={today} />
            </Card>
          </MobileCollapse>
        </div>

        <section className="space-y-3">
          {subs.length === 0 ? (
            <EmptyState icon="🔁" title="No subscriptions yet">
              Add Netflix, Spotify, your phone plan… We&apos;ll remind you before each renewal.
            </EmptyState>
          ) : (
            <ul className={`${ui.surface} ${ui.divide} overflow-hidden`}>
              {subs.map((s) => {
                const days = daysUntil(s.next_billing_date, today);
                return (
                  <li key={s.id} className="p-4">
                    <div className={`flex items-center gap-3 ${s.is_active ? "" : "opacity-60"}`}>
                      <IconBadge tone={s.is_active ? "violet" : "neutral"}>{s.categories?.icon ?? "🔁"}</IconBadge>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 truncate text-sm font-semibold">
                          {s.name}
                          {!s.is_active && <Pill>Paused</Pill>}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {s.is_active
                            ? `Next ${formatDate(s.next_billing_date)} · ${relativeDays(Math.max(days, 0))}`
                            : "Not being charged"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums">
                          {formatMoney(Number(s.amount), s.currency)}
                          <span className="text-xs font-normal text-zinc-500">
                            {s.billing_cycle === "yearly" ? " /yr" : " /mo"}
                          </span>
                        </p>
                        {(s.currency !== "USD" || s.billing_cycle === "yearly") && (
                          <p className="text-xs text-zinc-500 tabular-nums">
                            ≈ {formatMoney(monthlyCostUsd(s, rate), "USD")} /mo
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-start gap-2 pl-[52px]">
                      <form action={setActive}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="active" value={String(!s.is_active)} />
                        <button className={ui.btnSecondary}>{s.is_active ? "⏸ Pause" : "▶ Resume"}</button>
                      </form>
                      <form action={deleteSubscription}>
                        <input type="hidden" name="id" value={s.id} />
                        <ConfirmSubmit
                          message={`Delete ${s.name}? Its past charges stay in your transactions.`}
                          className={ui.btnDanger}
                        >
                          Delete
                        </ConfirmSubmit>
                      </form>
                      <details className="group w-full">
                        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                          <span className="transition group-open:rotate-90">›</span> Edit
                        </summary>
                        <div className="pixel-tile mt-3 max-w-sm bg-[var(--card-2)] p-4">
                          <SubscriptionForm
                            categories={categories}
                            defaultCurrency={defaultCurrency}
                            today={today}
                            subscription={s}
                          />
                        </div>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="px-1 text-xs text-zinc-500">
            Each renewal is added to your transactions automatically on its billing date. Deleting a subscription keeps
            its past charges.
          </p>
        </section>
      </div>
    </div>
  );
}

export default function SubscriptionsPage() {
  return (
    <AppShell
      active="subscriptions"
      title="Subscriptions"
      description="Know what renews when, before it hits your account."
    >
      <Suspense fallback={<PageSkeleton />}>
        <SubscriptionsContent />
      </Suspense>
    </AppShell>
  );
}
