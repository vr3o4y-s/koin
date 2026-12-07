// Spending aggregation for the dashboard. Plain TypeScript (no React).

export type SpendRow = {
  amount_usd: number | string;
  date: string; // YYYY-MM-DD
  category_id: string | null;
  categories?: { name: string; icon: string | null } | null;
};

export type CategoryTotal = {
  id: string | null;
  name: string;
  icon: string | null;
  total: number;
  share: number; // 0..1 of the period total
};

/** "2026-12-06" -> "2026-12" */
export function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** Shift a "YYYY-MM" key by n months (n can be negative). */
export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const index = y * 12 + (m - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** The last n month keys ending at `current`, oldest first. */
export function lastMonths(current: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addMonths(current, i - (n - 1)));
}

export function monthLabel(key: string, style: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat("en-US", {
    month: style,
    year: style === "long" ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(new Date(`${key}-01T00:00:00Z`));
}

const toNumber = (v: number | string) => Number(v) || 0;
const cents = (v: number) => Math.round(v * 100) / 100;

export function total(rows: SpendRow[]): number {
  return cents(rows.reduce((sum, r) => sum + toNumber(r.amount_usd), 0));
}

/** USD totals per month for the given keys (months with no spending are 0). */
export function totalsByMonth(rows: SpendRow[], keys: string[]): { key: string; total: number }[] {
  const sums = new Map(keys.map((k) => [k, 0]));
  for (const r of rows) {
    const k = monthKey(r.date);
    if (sums.has(k)) sums.set(k, sums.get(k)! + toNumber(r.amount_usd));
  }
  return keys.map((key) => ({ key, total: cents(sums.get(key)!) }));
}

/** USD totals per category, largest first. Rows without a category become "Uncategorized". */
export function totalsByCategory(rows: SpendRow[]): CategoryTotal[] {
  const groups = new Map<string, CategoryTotal>();
  for (const r of rows) {
    const id = r.category_id;
    const key = id ?? "__none__";
    const g = groups.get(key) ?? {
      id,
      name: r.categories?.name ?? "Uncategorized",
      icon: r.categories?.icon ?? null,
      total: 0,
      share: 0,
    };
    g.total += toNumber(r.amount_usd);
    groups.set(key, g);
  }
  const all = [...groups.values()];
  const sum = all.reduce((s, g) => s + g.total, 0);
  return all
    .map((g) => ({ ...g, total: cents(g.total), share: sum > 0 ? g.total / sum : 0 }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Month-to-date compared with the same days of last month
 * (e.g. Dec 1-6 vs Nov 1-6), so early-month numbers aren't unfairly low.
 */
export function monthToDateComparison(rows: SpendRow[], today: string) {
  const current = monthKey(today);
  const previous = addMonths(current, -1);
  const day = today.slice(8, 10);
  const thisMonth = total(rows.filter((r) => monthKey(r.date) === current));
  const lastMonthSoFar = total(
    rows.filter((r) => monthKey(r.date) === previous && r.date.slice(8, 10) <= day)
  );
  const change = lastMonthSoFar > 0 ? (thisMonth - lastMonthSoFar) / lastMonthSoFar : null;
  return { thisMonth, lastMonthSoFar, change };
}
