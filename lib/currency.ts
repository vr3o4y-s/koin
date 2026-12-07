// USD/KHR helpers. Plain TypeScript (no React) so the mobile app can reuse it.

export const CURRENCIES = ["USD", "KHR"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Used when a profile has no rate yet. Riel per 1 US dollar. */
export const DEFAULT_KHR_PER_USD = 4000;

export function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);
}

/** Riel has no cents in practice; dollars have 2 decimals. */
export function decimalsFor(currency: Currency): number {
  return currency === "KHR" ? 0 : 2;
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Convert an amount to USD, rounded to cents. */
export function toUsd(amount: number, currency: Currency, khrPerUsd: number): number {
  if (currency === "USD") return roundTo(amount, 2);
  if (!(khrPerUsd > 0)) throw new Error("Exchange rate must be greater than 0");
  return roundTo(amount / khrPerUsd, 2);
}

/** Convert a USD amount to the given currency. */
export function fromUsd(amountUsd: number, currency: Currency, khrPerUsd: number): number {
  return currency === "USD" ? roundTo(amountUsd, 2) : roundTo(amountUsd * khrPerUsd, 0);
}

/**
 * Parse user input like "12.50", "1,000" or "40 000" into a positive amount.
 * Returns null if it isn't a valid amount for the currency.
 */
export function parseAmount(input: string, currency: Currency): number | null {
  const cleaned = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  const decimals = cleaned.split(".")[1]?.length ?? 0;
  if (decimals > decimalsFor(currency)) return null;
  return value;
}

export function formatMoney(amount: number, currency: Currency): string {
  if (currency === "KHR") {
    return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount)} ៛`;
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}
