import type { SupabaseClient } from "@supabase/supabase-js";
import { likePattern, monthRange, type TxFilters } from "@/lib/transaction-filters";

/** Your transactions (RLS) with the list's search and filters applied, newest first. */
export function filteredTransactions(supabase: SupabaseClient, select: string, f: TxFilters) {
  let query = supabase.from("transactions").select(select);
  if (f.q) query = query.ilike("note", likePattern(f.q));
  if (f.month) {
    const [from, to] = monthRange(f.month);
    query = query.gte("date", from).lt("date", to);
  }
  if (f.cat === "none") query = query.is("category_id", null);
  else if (f.cat) query = query.eq("category_id", f.cat);
  return query.order("date", { ascending: false });
}
