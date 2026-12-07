// Monthly category budgets. Plain TypeScript (no React).

export type BudgetState = "ok" | "near" | "over";

/** How a category is doing against its monthly budget. "near" from 80% used. */
export function budgetStatus(spentUsd: number, budgetUsd: number): { pct: number; state: BudgetState; leftUsd: number } {
  const pct = budgetUsd > 0 ? spentUsd / budgetUsd : 0;
  const state: BudgetState = pct > 1 ? "over" : pct >= 0.8 ? "near" : "ok";
  return { pct, state, leftUsd: Math.round((budgetUsd - spentUsd) * 100) / 100 };
}

/** Budget typed in Settings: "" = no budget; otherwise a USD amount above 0. undefined = invalid. */
export function parseBudget(text: string): number | null | undefined {
  const t = text.replace(/[$,\s]/g, "");
  if (t === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined;
  const n = Number(t);
  return n > 0 && n < 10_000_000 ? n : undefined;
}
