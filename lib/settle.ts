// Group balances + "settle up with the fewest payments". Plain TypeScript (no React).

import { decimalsFor, type Currency } from "./currency";

export type SplitWithShares = {
  paid_by: string;
  currency: Currency;
  shares: { user_id: string; share_amount: number | string; is_settled: boolean }[];
};

export type Payment = { from: string; to: string; amount: number; currency: Currency };

const EPSILON = 0.005;

function round(value: number, currency: Currency) {
  const f = 10 ** decimalsFor(currency);
  return Math.round(value * f) / f;
}

/**
 * Net balance per currency per user: positive = is owed money, negative = owes.
 * Only unsettled shares of other people count (your own share is your own spending).
 */
export function netBalances(splits: SplitWithShares[]): Map<Currency, Map<string, number>> {
  const result = new Map<Currency, Map<string, number>>();
  for (const s of splits) {
    const nets = result.get(s.currency) ?? new Map<string, number>();
    result.set(s.currency, nets);
    for (const sh of s.shares) {
      if (sh.is_settled || sh.user_id === s.paid_by) continue;
      const amount = Number(sh.share_amount) || 0;
      nets.set(s.paid_by, (nets.get(s.paid_by) ?? 0) + amount);
      nets.set(sh.user_id, (nets.get(sh.user_id) ?? 0) - amount);
    }
  }
  for (const [currency, nets] of result) {
    for (const [user, v] of nets) nets.set(user, round(v, currency));
  }
  return result;
}

/**
 * Greedy settle-up: repeatedly match the biggest debtor with the biggest creditor
 * and settle the smaller of the two amounts. Gives at most (people - 1) payments.
 */
export function settleUp(nets: Map<string, number>, currency: Currency): Payment[] {
  const creditors = [...nets].filter(([, v]) => v > EPSILON).map(([id, v]) => ({ id, v }));
  const debtors = [...nets].filter(([, v]) => v < -EPSILON).map(([id, v]) => ({ id, v: -v }));
  const payments: Payment[] = [];

  while (creditors.length && debtors.length) {
    creditors.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
    debtors.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
    const c = creditors[0];
    const d = debtors[0];
    const amount = round(Math.min(c.v, d.v), currency);
    if (amount > 0) payments.push({ from: d.id, to: c.id, amount, currency });
    c.v = round(c.v - amount, currency);
    d.v = round(d.v - amount, currency);
    if (c.v <= EPSILON) creditors.shift();
    if (d.v <= EPSILON) debtors.shift();
  }
  return payments;
}

/** Settle-up plans for every currency used in the group. */
export function settlementPlan(splits: SplitWithShares[]): Payment[] {
  return [...netBalances(splits)].flatMap(([currency, nets]) => settleUp(nets, currency));
}
