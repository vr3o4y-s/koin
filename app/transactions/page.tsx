import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { DownloadIcon, XIcon } from "@/components/icons";
import { EditTransaction } from "@/components/edit-transaction";
import { TransactionForm } from "@/components/transaction-form";
import { EmptyState, IconBadge, PageSkeleton, Pill, ui } from "@/components/ui";
import { DEFAULT_KHR_PER_USD, formatMoney, isCurrency, type Currency } from "@/lib/currency";
import Link from "next/link";
import { dayHeading, todayISO } from "@/lib/dates";
import { lastMonths, monthKey, monthLabel } from "@/lib/stats";
import { filteredTransactions } from "@/lib/supabase/transactions";
import { hasTxFilters, readTxFilters, txFilterQuery } from "@/lib/transaction-filters";
import { LOAD_FAILED, userMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/user";
import { deleteTransaction } from "./actions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MobileCollapse } from "@/components/mobile-collapse";

type Row = {
  id: string;
  amount: number;
  currency: string;
  amount_usd: number;
  note: string | null;
  date: string;
  source: string;
  receipt_url: string | null;
  category_id: string | null;
  categories: { name: string; icon: string | null } | null;
};

/** Edit + delete buttons on each row (two 28px icon buttons and a gap): a fixed width keeps amounts in one column */
const ROW_ACTIONS = "flex w-[68px] shrink-0 justify-end gap-3";

type Search = Promise<Record<string, string | string[] | undefined>>;

async function TransactionsContent({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const add = params.add;
  const filters = readTxFilters(params);
  const filtering = hasTxFilters(filters);
  const supabase = await createClient();
  const userId = await getUserId(supabase);

  const [profileRes, categoriesRes, transactionsRes] = await Promise.all([
    supabase.from("profiles").select("default_currency, khr_per_usd").eq("id", userId ?? "").maybeSingle(),
    supabase.from("categories").select("id, name, icon").order("name"),
    filteredTransactions(
      supabase,
      "id, amount, currency, amount_usd, note, date, source, receipt_url, category_id, categories(name, icon)",
      filters,
    )
      .limit(100)
      .overrideTypes<Row[], { merge: false }>(),
  ]);

  const error = profileRes.error ?? categoriesRes.error ?? transactionsRes.error;
  if (error) return <p className={ui.error}>{userMessage(error, LOAD_FAILED)}</p>;

  const defaultCurrency: Currency = isCurrency(profileRes.data?.default_currency)
    ? profileRes.data.default_currency
    : "USD";
  const khrPerUsd = Number(profileRes.data?.khr_per_usd) || DEFAULT_KHR_PER_USD;
  const rows = transactionsRes.data ?? [];
  // Private bucket: show receipts through short-lived signed URLs
  const receiptPaths = rows.map((r) => r.receipt_url).filter((p): p is string => !!p);
  const signed = receiptPaths.length
    ? (await supabase.storage.from("receipts").createSignedUrls(receiptPaths, 60 * 60)).data ?? []
    : [];
  const receiptUrl = new Map<string, string>(
    signed.flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as [string, string]] : []))
  );

  const totalUsd = rows.reduce((sum, r) => sum + Number(r.amount_usd), 0);
  const today = todayISO();
  // Bank-app style: one block per day, with that day's total
  const days: { date: string; items: Row[]; totalUsd: number }[] = [];
  for (const r of rows) {
    const last = days.at(-1);
    if (last?.date === r.date) {
      last.items.push(r);
      last.totalUsd += Number(r.amount_usd);
    } else {
      days.push({ date: r.date, items: [r], totalUsd: Number(r.amount_usd) });
    }
  }

  return (
    <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-[360px_1fr]">
      <div className="lg:sticky lg:top-10">
        {/* Phones: form folds away so the history is visible. ?add=1 (dashboard buttons) opens it. */}
        <MobileCollapse label="+ Add expense" defaultOpen={add === "1"}>
          <TransactionForm
            categories={categoriesRes.data ?? []}
            defaultCurrency={defaultCurrency}
            khrPerUsd={khrPerUsd}
            today={today}
          />
        </MobileCollapse>
      </div>

      <section className={`${ui.surface} overflow-hidden`}>
        <div className="space-y-3 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xs leading-relaxed uppercase">History</h2>
            <div className="flex items-center gap-3">
              <p className="text-xs text-zinc-500">
                {filtering ? "Found" : "Total"}{" "}
                <span className="font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                  {formatMoney(totalUsd, "USD")}
                </span>
                {rows.length === 100 && " · latest 100"}
              </p>
              {/* Plain link: the browser downloads the file */}
              <a href={`/transactions/export${txFilterQuery(filters)}`} className={`${ui.btnSecondary} pixel-focus`}>
                <DownloadIcon width={14} height={14} /> Export CSV
              </a>
            </div>
          </div>
          {/* GET form: filters live in the URL, so they work without JavaScript and can be bookmarked */}
          <form role="search" aria-label="Filter transactions" className="flex flex-wrap gap-2">
            <input
              type="search"
              name="q"
              defaultValue={filters.q}
              placeholder="Search notes…"
              aria-label="Search notes"
              className={`${ui.inputBase} min-w-40 flex-1 px-3 py-2 text-sm`}
            />
            <select name="month" defaultValue={filters.month} aria-label="Month" className={`${ui.inputBase} px-3 py-2 text-sm`}>
              <option value="">All time</option>
              {lastMonths(monthKey(today), 12)
                .reverse()
                .map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m, "long")}
                  </option>
                ))}
            </select>
            <select name="cat" defaultValue={filters.cat} aria-label="Category" className={`${ui.inputBase} px-3 py-2 text-sm`}>
              <option value="">All categories</option>
              <option value="none">No category</option>
              {(categoriesRes.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon ? `${c.icon} ` : ""}
                  {c.name}
                </option>
              ))}
            </select>
            <button className={`${ui.btnPrimary} px-4 py-2 text-sm`}>Filter</button>
            {filtering && (
              <Link href="/transactions" className={`${ui.link} self-center text-sm`}>
                Clear
              </Link>
            )}
          </form>
        </div>

        {rows.length === 0 && filtering ? (
          <div className="px-5 pb-5">
            <EmptyState icon="🔍" title="Nothing matches">
              Try other words, another month, or{" "}
              <Link href="/transactions" className={ui.link}>
                clear the filters
              </Link>
              .
            </EmptyState>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState icon="💸" title="No transactions yet">
              Add your first expense, or scan a receipt to fill it in for you.
            </EmptyState>
          </div>
        ) : (
          days.map((d) => (
            <div key={d.date}>
              <div className="flex items-center gap-3 bg-[var(--card-2)] px-5 py-1.5 text-xs font-semibold tracking-wide text-zinc-600 uppercase dark:text-zinc-400">
                <span className="flex-1">{dayHeading(d.date, today)}</span>
                <span className="tabular-nums">{formatMoney(d.totalUsd, "USD")}</span>
                {/* Same width as each row's buttons, so the day total lines up with the amounts */}
                <span aria-hidden className={ROW_ACTIONS} />
              </div>
              <ul className={ui.divide}>
                {d.items.map((t) => {
                  const currency: Currency = isCurrency(t.currency) ? t.currency : "USD";
                  const receipt = t.receipt_url ? receiptUrl.get(t.receipt_url) : undefined;
                  return (
                    <li key={t.id} className="group flex items-center gap-3 px-5 py-3">
                      <IconBadge>{t.categories?.icon ?? "💸"}</IconBadge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.note || t.categories?.name || "Expense"}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                          {t.categories && t.note && <span>{t.categories.name}</span>}
                          {t.source === "subscription" && <Pill tone="violet">🔁 Subscription</Pill>}
                          {t.source === "split" && <Pill tone="sky">👥 Your share</Pill>}
                          {receipt && (
                            <a href={receipt} target="_blank" rel="noopener noreferrer" className="hover:opacity-80">
                              <Pill tone="amber">🧾 Receipt</Pill>
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums">{formatMoney(Number(t.amount), currency)}</p>
                        {currency !== "USD" && (
                          <p className="text-xs text-zinc-500 tabular-nums">
                            {formatMoney(Number(t.amount_usd), "USD")}
                          </p>
                        )}
                      </div>
                      {/* A group bill share is changed in its group, so it has no buttons here */}
                      <div className={`${ROW_ACTIONS} md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100`}>
                        {t.source !== "split" && (
                          <>
                            <EditTransaction
                              transaction={{
                                id: t.id,
                                amount: Number(t.amount),
                                currency,
                                date: t.date,
                                note: t.note,
                                category_id: t.category_id,
                              }}
                              categories={categoriesRes.data ?? []}
                              today={today}
                              className="pixel-focus p-1.5 text-zinc-400 transition hover:bg-[var(--card-2)] hover:text-foreground"
                            />
                            <form action={deleteTransaction}>
                              <input type="hidden" name="id" value={t.id} />
                              <ConfirmSubmit
                                message={`Delete "${t.note || t.categories?.name || "this expense"}"?`}
                                ariaLabel="Delete transaction"
                                className={ui.iconBtn}
                              >
                                <XIcon width={16} height={16} />
                              </ConfirmSubmit>
                            </form>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

export default function TransactionsPage({ searchParams }: { searchParams: Search }) {
  return (
    <AppShell active="transactions" title="Transactions" description="Everything you spent, in dollars and riel.">
      <Suspense fallback={<PageSkeleton />}>
        <TransactionsContent searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
