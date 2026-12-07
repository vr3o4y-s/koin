// Display names for people. Plain TypeScript (no React).

/**
 * Give people with the same name a number, in the order given: "dee", "dee (2)".
 * `ids` sets the order (e.g. join order); missing names become "Member".
 */
export function distinctNames(ids: string[], names: Map<string, string | null | undefined>): Map<string, string> {
  const out = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const id of ids) {
    const base = names.get(id)?.trim() || "Member";
    const key = base.toLowerCase();
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    out.set(id, n > 1 ? `${base} (${n})` : base);
  }
  return out;
}
