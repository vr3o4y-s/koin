import type { NextRequest } from "next/server";
import { toCsv } from "@/lib/csv";
import { userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { filteredTransactions } from "@/lib/supabase/transactions";
import { getUserId } from "@/lib/supabase/user";
import { readTxFilters } from "@/lib/transaction-filters";

type Row = {
  date: string;
  note: string | null;
  amount: number;
  currency: string;
  amount_usd: number;
  source: string;
  categories: { name: string } | null;
};

const SOURCE: Record<string, string> = {
  manual: "Added by hand",
  receipt: "Scanned receipt",
  subscription: "Subscription",
  split: "Share of a group bill",
};

/** Download your transactions (with the list's current filters) as a CSV file for Excel / Google Sheets. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return new Response("Log in first.", { status: 401 });

  const filters = readTxFilters(Object.fromEntries(request.nextUrl.searchParams));
  const { data, error } = await filteredTransactions(
    supabase,
    "date, note, amount, currency, amount_usd, source, categories(name)",
    filters,
  )
    .limit(10000)
    .overrideTypes<Row[], { merge: false }>();
  if (error) return new Response(userMessage(error, "Export failed. Please try again."), { status: 500 });

  const csv = toCsv([
    ["Date", "Description", "Category", "Amount", "Currency", "Amount (USD)", "Type"],
    ...(data ?? []).map((r) => [
      r.date,
      r.note ?? "",
      r.categories?.name ?? "",
      Number(r.amount),
      r.currency,
      Number(r.amount_usd),
      SOURCE[r.source] ?? r.source,
    ]),
  ]);
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="koin-transactions-${stamp}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
