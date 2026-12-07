// Splitting an amount between people. Plain TypeScript (no React).

import { decimalsFor, formatMoney, roundTo, type Currency } from "./currency";

/**
 * Split `total` equally between `userIds`, in the currency's smallest unit
 * (cents for USD; 100 riel for KHR when the total is a multiple of 100). Leftover units go to the first people,
 * so the shares always add up exactly to the total.
 */
export function equalShares(total: number, userIds: string[], currency: Currency): { userId: string; amount: number }[] {
  if (userIds.length === 0) return [];
  // Riel: split in 100s when the total allows it, otherwise in single riel
  const unit = currency === "KHR" ? (total % 100 === 0 ? 100 : 1) : 10 ** -decimalsFor(currency);
  const units = Math.round(total / unit);
  const base = Math.floor(units / userIds.length);
  const extra = units - base * userIds.length;
  const decimals = decimalsFor(currency);
  return userIds.map((userId, i) => ({
    userId,
    amount: Number(((base + (i < extra ? 1 : 0)) * unit).toFixed(decimals)),
  }));
}

/** How a bill is divided: equally, by exact amounts, by percentages, or by shares (2 shares = twice as much). */
export type SplitMode = "equal" | "exact" | "percent" | "shares";
export const SPLIT_MODES: SplitMode[] = ["equal", "exact", "percent", "shares"];
export const isSplitMode = (v: unknown): v is SplitMode => SPLIT_MODES.includes(v as SplitMode);

export type ShareResult =
  | { ok: true; shares: { userId: string; amount: number }[] }
  | { ok: false; error: string; shares: { userId: string; amount: number }[] };

/** Smallest unit to split in: cents for USD; 100 riel when the total allows it, otherwise 1 riel. */
function unitFor(total: number, currency: Currency): number {
  return currency === "KHR" ? (total % 100 === 0 ? 100 : 1) : 10 ** -decimalsFor(currency);
}

/**
 * Split `total` in proportion to `weights`, in whole units, so the parts add up exactly.
 * Largest remainder method: everyone gets the rounded-down part, the leftover units go to
 * the biggest fractions (earlier people win ties).
 */
export function weightedShares(
  total: number,
  weights: { userId: string; weight: number }[],
  currency: Currency,
): { userId: string; amount: number }[] {
  const people = weights.filter((w) => w.weight > 0);
  const sum = people.reduce((s, w) => s + w.weight, 0);
  if (people.length === 0 || !(sum > 0)) return [];
  const unit = unitFor(total, currency);
  const units = Math.round(total / unit);
  const raw = people.map((w) => (units * w.weight) / sum);
  const base = raw.map(Math.floor);
  let left = units - base.reduce((s, b) => s + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - base[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    base[i] += 1;
    left -= 1;
  }
  const decimals = decimalsFor(currency);
  return people.map((w, i) => ({ userId: w.userId, amount: Number((base[i] * unit).toFixed(decimals)) }));
}

/**
 * Work out everyone's share for a split mode. `values` are what was typed per person:
 * amounts (exact), percentages (percent) or share counts (shares); ignored for equal.
 * People with 0 / empty are left out of the bill.
 */
export function computeShares(
  total: number,
  currency: Currency,
  mode: SplitMode,
  people: string[],
  values: Map<string, number>,
): ShareResult {
  if (people.length === 0) return { ok: false, error: "Choose who shares this expense.", shares: [] };
  if (mode === "equal") return { ok: true, shares: equalShares(total, people, currency) };

  const typed = people.map((userId) => ({ userId, value: values.get(userId) ?? 0 }));
  if (typed.some((t) => !Number.isFinite(t.value) || t.value < 0)) {
    return { ok: false, error: "Use numbers of 0 or more.", shares: [] };
  }
  const used = typed.filter((t) => t.value > 0);
  if (used.length === 0) return { ok: false, error: "Fill in at least one person's part.", shares: [] };
  const sum = used.reduce((s, t) => s + t.value, 0);

  if (mode === "exact") {
    const decimals = decimalsFor(currency);
    const shares = used.map((t) => ({ userId: t.userId, amount: roundTo(t.value, decimals) }));
    if (shares.some((s, i) => Math.abs(s.amount - used[i].value) > 1e-9)) {
      return { ok: false, error: currency === "KHR" ? "Use whole riel." : "Use at most 2 decimals.", shares };
    }
    const diff = roundTo(total - shares.reduce((s, x) => s + x.amount, 0), decimals);
    if (diff !== 0) {
      const amt = formatMoney(Math.abs(diff), currency);
      return { ok: false, error: diff > 0 ? `${amt} still to assign.` : `${amt} too much.`, shares };
    }
    return { ok: true, shares };
  }

  const shares = weightedShares(total, used.map((t) => ({ userId: t.userId, weight: t.value })), currency);
  if (mode === "percent" && Math.abs(sum - 100) > 0.001) {
    const off = roundTo(100 - sum, 2);
    return { ok: false, error: off > 0 ? `${off}% still to assign.` : `${-off}% too much.`, shares };
  }
  return { ok: true, shares };
}
