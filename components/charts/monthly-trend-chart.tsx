"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/currency";

export type MonthPoint = { key: string; label: string; longLabel: string; total: number };

function compactUsd(v: number) {
  if (v >= 10_000) return `$${Math.round(v / 1000)}K`;
  return `$${v.toLocaleString("en-US")}`;
}

/** Round axis steps (1, 2, 2.5, 5 × 10ⁿ) with about four gridlines above zero */
function niceScale(max: number): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 100, ticks: [0, 25, 50, 75, 100] };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { top, ticks };
}

/**
 * Spending per month as pixel bars. Hand-built (no chart library): six bars don't need one,
 * and this keeps ~100 KB of JavaScript off the Overview page.
 */
export function MonthlyTrendChart({ data }: { data: MonthPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const { top, ticks } = niceScale(Math.max(0, ...data.map((d) => d.total)));
  const pct = (v: number) => `${(v / top) * 100}%`;

  return (
    <div>
      <div className="flex h-56 flex-col pt-2" role="img" aria-label="Spending per month, last 6 months">
        <div aria-hidden className="flex min-h-0 flex-1 gap-2">
          {/* Y axis labels, on the same height as the plot */}
          <div className="relative w-12 shrink-0 text-right text-xs text-[var(--chart-text-2)] tabular-nums">
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: pct(t) }}>
                {compactUsd(t)}
              </span>
            ))}
          </div>
          {/* Plot: gridlines, then one column per month (the whole column is the hover target) */}
          <div className="relative min-w-0 flex-1 border-b-2 border-[var(--chart-axis)]">
            {ticks.slice(1).map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-[var(--chart-grid)]" style={{ bottom: pct(t) }} />
            ))}
            <div className="absolute inset-0 flex">
              {data.map((d, i) => (
                <div
                  key={d.key}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  className="relative flex flex-1 items-end justify-center"
                  style={{ background: hover === i ? "var(--chart-hover)" : undefined }}
                >
                  <div
                    className="w-full max-w-6 bg-[var(--series-1)]"
                    style={{ height: d.total > 0 ? `max(2px, ${pct(d.total)})` : 0 }}
                  />
                  {hover === i && (
                    <div
                      className="pixel-box pixel-sm pointer-events-none absolute z-10 px-3 py-2 text-sm whitespace-nowrap"
                      style={{ bottom: `calc(${pct(d.total)} + 10px)` }}
                    >
                      <p className="font-semibold tabular-nums">{formatMoney(d.total, "USD")}</p>
                      <p className="text-xs text-zinc-500">{d.longLabel}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        {/* X axis labels */}
        <div aria-hidden className="flex gap-2 pt-2 text-[13px] text-[var(--chart-text-2)]">
          <span className="w-12 shrink-0" />
          <div className="flex flex-1">
            {data.map((d) => (
              <span key={d.key} className="flex-1 text-center">
                {d.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">Show as table</summary>
        <table className="mt-2 w-full text-left">
          <thead className="text-zinc-500">
            <tr>
              <th className="py-1 font-normal">Month</th>
              <th className="py-1 text-right font-normal">Spent (USD)</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {data.map((d) => (
              <tr key={d.key} className="border-t border-zinc-100 dark:border-white/[0.06]">
                <td className="py-1">{d.longLabel}</td>
                <td className="py-1 text-right">{formatMoney(d.total, "USD")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
