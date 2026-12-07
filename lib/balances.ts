// The current user's position across groups. Plain TypeScript (no React).

import { formatMoney, type Currency } from "./currency";
import { netBalances, settlementPlan, type SplitWithShares } from "./settle";

/** My net per currency: positive = others owe me, negative = I owe. Zero entries dropped. */
export function myNet(splits: SplitWithShares[], me: string): { currency: Currency; amount: number }[] {
  return [...netBalances(splits)]
    .map(([currency, nets]) => ({ currency, amount: nets.get(me) ?? 0 }))
    .filter((x) => Math.abs(x.amount) > 0.005);
}

export function describeNet(nets: { currency: Currency; amount: number }[]): string {
  if (nets.length === 0) return "All settled up";
  return nets
    .map((n) => (n.amount > 0 ? `you're owed ${formatMoney(n.amount, n.currency)}` : `you owe ${formatMoney(-n.amount, n.currency)}`))
    .join(" · ");
}

export type Debt = {
  groupId: string;
  groupName: string;
  /** The other person */
  other: string;
  /** "owe": I pay them. "owed": they pay me. */
  direction: "owe" | "owed";
  amount: number;
  currency: Currency;
};

/**
 * Who I pay and who pays me, group by group, using each group's own fewest-payments plan
 * (the same rows its Settle up card shows). Biggest amounts first, what I owe before what I'm owed.
 */
export function myDebts(
  groups: { id: string; name: string; splits: SplitWithShares[] }[],
  me: string,
): Debt[] {
  const debts: Debt[] = [];
  for (const g of groups) {
    for (const p of settlementPlan(g.splits)) {
      if (p.from === me) debts.push({ groupId: g.id, groupName: g.name, other: p.to, direction: "owe", amount: p.amount, currency: p.currency });
      else if (p.to === me) debts.push({ groupId: g.id, groupName: g.name, other: p.from, direction: "owed", amount: p.amount, currency: p.currency });
    }
  }
  return debts.sort((a, b) => (a.direction === b.direction ? b.amount - a.amount : a.direction === "owe" ? -1 : 1));
}
