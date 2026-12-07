import { formatMoney } from "@/lib/currency";
import type { CategoryTotal } from "@/lib/stats";
import { Emoji } from "@/components/emoji";
import { asEmoji } from "@/lib/emoji";

// Horizontal bars: one series (USD spent), so one color and no legend.
// Every bar carries its name and value as text, so nothing depends on hover.
export function CategoryBars({ data }: { data: CategoryTotal[] }) {
  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-zinc-500">No spending this month yet.</p>;
  }
  const max = Math.max(...data.map((d) => d.total));

  return (
    <ul className="space-y-4">
      {data.map((d) => {
        const pct = Math.round(d.share * 100);
        return (
          <li
            key={d.id ?? "none"}
            tabIndex={0}
            title={`${d.name}: ${formatMoney(d.total, "USD")} (${pct}% of this month)`}
            className="group flex items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <span aria-hidden className="pixel-tile flex size-8 shrink-0 items-center justify-center bg-zinc-100 text-base dark:bg-white/[0.08]">
              <Emoji emoji={asEmoji(d.icon) ?? "📦"} size={20} />
            </span>
            <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium">{d.name}</span>
              <span className="shrink-0 tabular-nums">
                <span className="font-medium">{formatMoney(d.total, "USD")}</span>
                <span className="ml-2 text-xs text-zinc-500">{pct}%</span>
              </span>
            </div>
            <div className="h-3" style={{ background: "var(--chart-track)" }}>
              <div
                className="h-full transition-[filter] group-hover:brightness-110"
                style={{ width: `${max > 0 ? Math.max((d.total / max) * 100, 1) : 0}%`, background: "var(--series-1)" }}
              />
            </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
