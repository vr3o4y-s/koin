// Subscription date + cost logic. Plain TypeScript (no React).
// advanceBillingDate mirrors public.advance_billing_date in supabase/10_subscription_billing.sql.

import { toUsd, type Currency } from "./currency";

export const BILLING_CYCLES = ["monthly", "yearly"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export type Subscription = {
  id: string;
  name: string;
  amount: number;
  currency: Currency;
  billing_cycle: BillingCycle;
  next_billing_date: string; // YYYY-MM-DD
  remind_days_before: number;
  is_active: boolean;
  billing_day: number | null;
};

export function isBillingCycle(v: unknown): v is BillingCycle {
  return typeof v === "string" && (BILLING_CYCLES as readonly string[]).includes(v);
}

const pad = (n: number) => String(n).padStart(2, "0");
const daysInMonth = (year: number, month1: number) => new Date(Date.UTC(year, month1, 0)).getUTCDate();

/** Next renewal after `date`, keeping the billing day (31st -> Feb 28 -> Mar 31). */
export function advanceBillingDate(date: string, cycle: BillingCycle, billingDay?: number | null): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = billingDay ?? d;
  let year = y;
  let month = m;
  if (cycle === "yearly") year += 1;
  else if (month === 12) {
    month = 1;
    year += 1;
  } else month += 1;
  return `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}

/** Move a date forward until it is today or later (used when resuming a paused subscription). */
export function rollForward(date: string, cycle: BillingCycle, billingDay: number | null, today: string): string {
  let d = date;
  for (let i = 0; d < today && i < 600; i++) d = advanceBillingDate(d, cycle, billingDay);
  return d;
}

/** Whole days from `today` to `date` (negative if past). */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export function monthlyCostUsd(s: Pick<Subscription, "amount" | "currency" | "billing_cycle">, khrPerUsd: number) {
  const usd = toUsd(Number(s.amount), s.currency, khrPerUsd);
  return s.billing_cycle === "yearly" ? usd / 12 : usd;
}

export function costTotals(subs: Subscription[], khrPerUsd: number) {
  const active = subs.filter((s) => s.is_active);
  const monthly = active.reduce((sum, s) => sum + monthlyCostUsd(s, khrPerUsd), 0);
  return {
    activeCount: active.length,
    monthlyUsd: Math.round(monthly * 100) / 100,
    yearlyUsd: Math.round(monthly * 12 * 100) / 100,
  };
}

/** Active subscriptions inside their own "remind me N days before" window, soonest first. */
export function dueForReminder(subs: Subscription[], today: string) {
  return subs
    .filter((s) => s.is_active)
    .map((s) => ({ ...s, daysLeft: daysUntil(s.next_billing_date, today) }))
    .filter((s) => s.daysLeft >= 0 && s.daysLeft <= s.remind_days_before)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Active subscriptions renewing within `withinDays`, soonest first. */
export function upcoming(subs: Subscription[], today: string, withinDays: number) {
  return subs
    .filter((s) => s.is_active)
    .map((s) => ({ ...s, daysLeft: daysUntil(s.next_billing_date, today) }))
    .filter((s) => s.daysLeft >= 0 && s.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function relativeDays(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}
