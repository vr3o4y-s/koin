// Building CSV files. Plain TypeScript (no React).

/**
 * One CSV cell: quoted when needed. Text starting with = + - @ (or tab/CR) gets a leading
 * apostrophe so spreadsheet apps don't run it as a formula (CSV injection).
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text, with a BOM so Excel opens it as UTF-8 (riel sign, Khmer text). */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
