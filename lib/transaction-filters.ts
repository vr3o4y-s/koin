// Search and filters for the transactions list (and its CSV export). Plain TypeScript.

export type TxFilters = {
  /** Text to find in the note */
  q: string;
  /** "YYYY-MM", or "" for all time */
  month: string;
  /** Category id, "none" for uncategorized, or "" for all */
  cat: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Read filters from the URL, dropping anything malformed. */
export function readTxFilters(params: Record<string, string | string[] | undefined>): TxFilters {
  const one = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const q = one("q").trim().slice(0, 60);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(one("month")) ? one("month") : "";
  const cat = one("cat") === "none" || UUID.test(one("cat")) ? one("cat") : "";
  return { q, month, cat };
}

export const hasTxFilters = (f: TxFilters) => Boolean(f.q || f.month || f.cat);

/** The same filters as a query string ("" when none), e.g. for the export link. */
export function txFilterQuery(f: TxFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.month) p.set("month", f.month);
  if (f.cat) p.set("cat", f.cat);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** First day of the month and of the month after: [from, to) */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return [`${month}-01`, `${next}-01`];
}

/** Escape % and _ so a search for "50%" matches literally in ILIKE. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
}
