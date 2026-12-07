import { Emoji } from "@/components/emoji";
import { formatMoney } from "@/lib/currency";
import { budgetStatus } from "@/lib/budgets";
import { asEmoji } from "@/lib/emoji";

export type BudgetRow = { id: string; name: string; icon: string | null; budgetUsd: number; spentUsd: number };

// Calm blue while fine; koi orange when close; crimson when over
const BAR = { ok: "var(--color-emerald-500)", near: "var(--color-amber-500)", over: "var(--color-rose-600)" } as const;

/**
 * Spent vs budget per category, this month. The state is always written out
 * ("$40 left", "Close to limit", "Over by $12"), never shown by color alone.
 */
export function BudgetList({ rows }: { rows: BudgetRow[] }) {
  return (
    <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
      {rows.map((r) => {
        const s = budgetStatus(r.spentUsd, r.budgetUsd);
        const note =
          s.state === "over"
            ? `Over by ${formatMoney(-s.leftUsd, "USD")}`
            : s.state === "near"
              ? `Close to limit · ${formatMoney(s.leftUsd, "USD")} left`
              : `${formatMoney(s.leftUsd, "USD")} left`;
        return (
          <li key={r.id} className="flex items-center gap-3">
            <span aria-hidden className="pixel-tile flex size-8 shrink-0 items-center justify-center bg-zinc-100 dark:bg-white/[0.08]">
              <Emoji emoji={asEmoji(r.icon) ?? "📦"} size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{r.name}</span>
                <span className="shrink-0 tabular-nums">
                  <span className="font-semibold">{formatMoney(r.spentUsd, "USD")}</span>
                  <span className="text-xs text-zinc-500"> / {formatMoney(r.budgetUsd, "USD")}</span>
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${r.name} budget used`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(Math.round(s.pct * 100), 100)}
                className="h-3"
                style={{ background: "var(--chart-track)" }}
              >
                <div className="h-full" style={{ width: `${Math.min(s.pct * 100, 100)}%`, background: BAR[s.state] }} />
              </div>
              <p
                className={`mt-1 text-xs ${
                  s.state === "over"
                    ? "font-semibold text-rose-600 dark:text-rose-400"
                    : s.state === "near"
                      ? "font-medium text-amber-700 dark:text-amber-400"
                      : "text-zinc-500"
                }`}
              >
                {s.state !== "ok" && "⚠ "}
                {note}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
