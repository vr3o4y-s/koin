// Turn OCR text from a receipt into form values. Plain TypeScript (no React).
// Heuristic: OCR text is messy, so every field is a best guess the user can correct.

import type { Currency } from "./currency";

export type ReceiptGuess = {
  total: number | null;
  currency: Currency | null;
  date: string | null; // YYYY-MM-DD
  merchant: string | null;
};

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** "1,234.50" -> 1234.5, "51,000" -> 51000, "12,50" -> 12.5, "12.50" -> 12.5 */
export function parseNumber(raw: string): number | null {
  let s = raw.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  if (/,\d{2}$/.test(s) && !s.includes(".")) s = s.replace(/,(\d{2})$/, ".$1"); // decimal comma
  s = s.replace(/,/g, "");
  if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\.(?=.*\.)/g, ""); // 1.234.50
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function currencyIn(text: string): Currency | null {
  if (/៛|\bKHR\b|\briels?\b/i.test(text)) return "KHR";
  if (/\$|\bUSD\b|\bUS\s?D\b/i.test(text)) return "USD";
  return null;
}

const NUMBER = /\d{1,3}(?:[,\s]\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;

function numbersIn(line: string): number[] {
  return (line.match(NUMBER) ?? []).map(parseNumber).filter((n): n is number => n !== null && n > 0);
}

// Most specific first; subtotal / tax / change / cash lines are never the total
const TOTAL_PATTERNS: [RegExp, number][] = [
  [/grand\s*total|total\s*due|amount\s*due|balance\s*due|total\s*amount|net\s*total|សរុប/i, 3],
  [/\btotal\b/i, 2],
  [/\bamount\b|\bpay(able)?\b/i, 1],
];
const NOT_TOTAL = /sub\s*-?\s*total|\btax\b|\bvat\b|change|cash|tendered|discount|\bqty\b|total\s*items?|no\.?\s*of\s*items|\btip\b|rounding/i;

function totalsFromLines(lines: string[]) {
  const found: { amount: number; currency: Currency | null; score: number; index: number }[] = [];
  lines.forEach((line, index) => {
    if (NOT_TOTAL.test(line)) return;
    const score = TOTAL_PATTERNS.find(([re]) => re.test(line))?.[1];
    if (!score) return;
    // The amount may be on the same line or, on narrow receipts, the next one
    let nums = numbersIn(line.replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ""));
    let currencyLine = line;
    if (nums.length === 0 && lines[index + 1]) {
      nums = numbersIn(lines[index + 1]);
      currencyLine = `${line} ${lines[index + 1]}`;
    }
    if (nums.length === 0) return;
    found.push({ amount: nums[nums.length - 1], currency: currencyIn(currencyLine), score, index });
  });
  return found;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(iso) ? iso : null;
}

/** Finds a date. Numeric dates are read day-first (dd/mm/yyyy), as in Cambodia. */
export function findDate(text: string, today: string): string | null {
  const candidates: string[] = [];
  for (const m of text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const d = validDate(+m[1], +m[2], +m[3]);
    if (d) candidates.push(d);
  }
  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/g)) {
    const d = validDate(+m[3], +m[2], +m[1]) ?? validDate(+m[3], +m[1], +m[2]);
    if (d) candidates.push(d);
  }
  for (const m of text.matchAll(/\b(\d{1,2})[\s\-/.]*([A-Za-z]{3,4})[a-z]*\.?,?[\s\-/.]*(\d{2,4})\b/g)) {
    const mon = MONTHS[m[2].toLowerCase()];
    const d = mon ? validDate(+m[3], mon, +m[1]) : null;
    if (d) candidates.push(d);
  }
  for (const m of text.matchAll(/\b([A-Za-z]{3,4})[a-z]*\.?\s*(\d{1,2}),?\s*(\d{4})\b/g)) {
    const mon = MONTHS[m[1].toLowerCase()];
    const d = mon ? validDate(+m[3], mon, +m[2]) : null;
    if (d) candidates.push(d);
  }
  // Ignore future dates and anything older than a year (probably misread)
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return candidates.find((d) => d <= today && d >= yearAgo) ?? null;
}

const NOT_MERCHANT = /receipt|invoice|tel|phone|www\.|http|@|vat|tin|date|time|cashier|table|order|welcome|^\W*$/i;

function findMerchant(lines: string[]): string | null {
  for (const line of lines.slice(0, 6)) {
    const clean = line.replace(/[^\p{L}\p{N}&'.\- ]/gu, "").trim();
    if (clean.replace(/[^\p{L}]/gu, "").length >= 3 && !NOT_MERCHANT.test(clean)) {
      return clean.slice(0, 60);
    }
  }
  return null;
}

export function parseReceipt(text: string, today: string, preferred: Currency = "USD"): ReceiptGuess {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const totals = totalsFromLines(lines);
  const docCurrency = currencyIn(text);
  // Best score wins; on ties prefer the user's currency, then the later line (totals sit at the bottom)
  totals.sort(
    (a, b) =>
      b.score - a.score ||
      Number((b.currency ?? docCurrency) === preferred) - Number((a.currency ?? docCurrency) === preferred) ||
      b.index - a.index
  );

  let total: number | null = totals[0]?.amount ?? null;
  let currency: Currency | null = totals[0] ? (totals[0].currency ?? docCurrency) : null;

  if (total === null) {
    // Fallback: biggest amount that looks like money
    const all = lines.flatMap((l) => (NOT_TOTAL.test(l) ? [] : numbersIn(l)));
    const plausible = all.filter((n) => n < 10_000_000);
    if (plausible.length) {
      total = Math.max(...plausible);
      currency = docCurrency;
    }
  }

  // Riel has no decimals; very large "dollar" amounts are probably riel
  if (currency === null && total !== null && total >= 1000 && Number.isInteger(total)) currency = "KHR";
  if (currency === "KHR" && total !== null) total = Math.round(total);
  if (currency !== "KHR" && total !== null) total = Math.round(total * 100) / 100;

  return { total, currency, date: findDate(text, today), merchant: findMerchant(lines) };
}

const CATEGORY_HINTS: [RegExp, string[]][] = [
  [/caf[eé]|coffee|restaurant|food|kitchen|bakery|tea|bbq|noodle|pizza|burger|kfc|bar\b|drink|amazon/i, ["food", "drink"]],
  [/mart|supermarket|lucky|aeon|store|shop|mall|boutique/i, ["shopping", "food"]],
  [/grab|passapp|taxi|tuk|fuel|petrol|gas station|tela|caltex|total energies|ptt|parking/i, ["transport"]],
  [/pharma|clinic|hospital|dental|medic/i, ["health"]],
  [/edc|electric|water supply|internet|metfone|smart axiata|cellcard|ezecom|bill/i, ["bills"]],
  [/cinema|movie|legend|major|game|ticket/i, ["entertainment"]],
  [/book|school|university|course|tuition/i, ["education"]],
];

/** Pick one of the user's own categories from receipt text, by name keywords. */
export function guessCategory(text: string, categories: { id: string; name: string }[]): string | null {
  for (const [re, names] of CATEGORY_HINTS) {
    if (!re.test(text)) continue;
    for (const n of names) {
      const hit = categories.find((c) => c.name.toLowerCase().includes(n));
      if (hit) return hit.id;
    }
  }
  return null;
}
