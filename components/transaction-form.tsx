"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addTransaction, type TransactionFormState } from "@/app/transactions/actions";
import { CurrencyToggle } from "@/components/currency-toggle";
import { CameraIcon } from "@/components/icons";
import { ui } from "@/components/ui";
import { compressImage } from "@/lib/browser/image";
import { readReceiptText } from "@/lib/browser/ocr";
import { formatMoney, parseAmount, toUsd, type Currency } from "@/lib/currency";
import { guessCategory, parseReceipt } from "@/lib/receipt";

type Category = { id: string; name: string; icon: string | null };

type Props = {
  categories: Category[];
  defaultCurrency: Currency;
  khrPerUsd: number;
  today: string;
};

type ScanState =
  | { status: "idle" }
  | { status: "working"; step: string; pct?: number }
  | { status: "done"; found: string[] }
  | { status: "error"; message: string };

export function TransactionForm(props: Props) {
  const [state, formAction, pending] = useActionState<TransactionFormState, FormData>(addTransaction, {});
  // Remount the inputs after each successful save so they reset
  return <Fields key={state.key ?? 0} {...props} state={state} formAction={formAction} pending={pending} />;
}

function Fields({
  categories,
  defaultCurrency,
  khrPerUsd,
  today,
  state,
  formAction,
  pending,
}: Props & { state: TransactionFormState; formAction: (fd: FormData) => void; pending: boolean }) {
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [amountText, setAmountText] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanState>({ status: "idle" });
  const fileInput = useRef<HTMLInputElement>(null);

  // Free the preview image when it changes or the form resets
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const amount = parseAmount(amountText, currency);
  const usdHint =
    amount !== null && currency === "KHR" ? `≈ ${formatMoney(toUsd(amount, currency, khrPerUsd), "USD")}` : null;

  async function onPickReceipt(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setScan({ status: "error", message: "Choose a photo (JPG, PNG or WebP)." });
      return;
    }
    try {
      setScan({ status: "working", step: "Preparing photo…" });
      const small = await compressImage(file);
      setReceipt(small);
      setPreview(URL.createObjectURL(small));

      setScan({ status: "working", step: "Reading receipt…", pct: 0 });
      const text = await readReceiptText(small, (pct) => setScan({ status: "working", step: "Reading receipt…", pct }));

      const guess = parseReceipt(text, today, defaultCurrency);
      const found: string[] = [];
      if (guess.currency) setCurrency(guess.currency);
      if (guess.total !== null) {
        setAmountText(String(guess.total));
        found.push("total");
      }
      if (guess.date) {
        setDate(guess.date);
        found.push("date");
      }
      if (guess.merchant) {
        setNote(guess.merchant);
        found.push("shop name");
      }
      const cat = guessCategory(text, categories);
      if (cat) {
        setCategoryId(cat);
        found.push("category");
      }
      setScan({ status: "done", found });
    } catch (e) {
      setScan({ status: "error", message: e instanceof Error ? e.message : "Could not read the receipt." });
    }
  }

  function removeReceipt() {
    setReceipt(null);
    setPreview(null);
    setScan({ status: "idle" });
    if (fileInput.current) fileInput.current.value = "";
  }

  // Send the shrunk photo instead of the original file
  function submit(fd: FormData) {
    fd.delete("receipt_picker");
    if (receipt) fd.set("receipt", receipt);
    formAction(fd);
  }

  const scanning = scan.status === "working";

  return (
    <form action={submit} className={`${ui.card} space-y-4`}>
      <h2 className="font-display text-xs leading-relaxed uppercase">Add expense</h2>

      {preview ? (
        <div className="flex items-start gap-3 border-2 border-dashed border-zinc-300 bg-[var(--card-2)] p-3 dark:border-white/15">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img src={preview} alt="Receipt preview" className="pixel-tile h-20 w-16 object-cover" />
          <div className="min-w-0 flex-1 text-sm">
            {scan.status === "working" && (
              <div role="status">
                <p className="font-medium">
                  {scan.step}
                  {scan.pct !== undefined && <span className="text-zinc-500 tabular-nums"> {scan.pct}%</span>}
                </p>
                <div className="pixel-tile mt-3 h-3 overflow-hidden bg-zinc-200 dark:bg-white/10">
                  <div
                    className={`h-full bg-amber-500 transition-[width] duration-300 ease-out ${scan.pct === undefined ? "w-1/3 animate-pulse" : ""}`}
                    style={scan.pct !== undefined ? { width: `${Math.max(scan.pct, 4)}%` } : undefined}
                  />
                </div>
              </div>
            )}
            {scan.status === "done" && (
              <p role="status" className={scan.found.length ? ui.success : "text-zinc-600 dark:text-zinc-400"}>
                {scan.found.length
                  ? `✓ Filled in: ${scan.found.join(", ")}. Check before saving.`
                  : "Couldn't read the details. Fill them in; the photo is still attached."}
              </p>
            )}
            {scan.status === "error" && (
              <p role="alert" className="text-rose-700 dark:text-rose-400">
                {scan.message}
              </p>
            )}
            <button
              type="button"
              onClick={removeReceipt}
              disabled={scanning}
              className="mt-2 text-xs font-medium text-zinc-500 hover:text-zinc-800 hover:underline disabled:opacity-50 dark:hover:text-zinc-200"
            >
              Remove photo
            </button>
          </div>
        </div>
      ) : (
        <label id="scan" className="flex scroll-mt-24 cursor-pointer items-center gap-3 border-2 border-dashed border-emerald-600/50 bg-emerald-50 p-3 hover:border-emerald-600 hover:bg-emerald-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-dashed has-[:focus-visible]:outline-[var(--focus)] dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20">
          <span className="pixel-tile flex size-10 shrink-0 items-center justify-center bg-emerald-600 text-white">
            <CameraIcon />
          </span>
          <span>
            <span className="block text-sm font-semibold text-emerald-800 dark:text-emerald-300">Scan a receipt</span>
            <span className="block text-xs text-emerald-700/70 dark:text-emerald-300/60">
              Fills in the total, date and shop for you
            </span>
          </span>
          <input
            ref={fileInput}
            name="receipt_picker"
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={scanning}
            onChange={(e) => onPickReceipt(e.target.files?.[0])}
          />
        </label>
      )}
      {scan.status === "error" && !preview && (
        <p role="alert" className={ui.error}>
          {scan.message}
        </p>
      )}

      <CurrencyToggle value={currency} onChange={setCurrency} />

      <label className="block space-y-1.5">
        <span className={ui.label}>Amount</span>
        <div className="relative">
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-xl font-medium text-zinc-400"
          >
            {currency === "KHR" ? "៛" : "$"}
          </span>
          <input
            name="amount"
            inputMode="decimal"
            required
            placeholder={currency === "KHR" ? "40,000" : "12.50"}
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            className={`${ui.inputBase} w-full py-3 pr-3.5 pl-9 text-2xl font-semibold tabular-nums`}
          />
        </div>
        <p className="h-4 text-xs text-zinc-500">
          {usdHint ?? (currency === "KHR" ? `Rate: 1 USD = ${khrPerUsd.toLocaleString("en-US")} ៛` : "")}
        </p>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className={ui.label}>Category</span>
          <select name="category_id" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={ui.input}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon ? `${c.icon} ` : ""}
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className={ui.label}>Date</span>
          <input
            name="date"
            type="date"
            required
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className={ui.input}
          />
        </label>
      </div>

      <label className="block space-y-1.5">
        <span className={ui.label}>Note</span>
        <input
          name="note"
          maxLength={200}
          placeholder="Coffee, groceries…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={ui.input}
        />
      </label>

      {state.error && (
        <p role="alert" className={ui.error}>
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className={ui.success}>
          ✓ Saved
        </p>
      )}

      <button type="submit" disabled={pending || scanning} className={`${ui.btnPrimary} w-full`}>
        {pending ? "Saving…" : scanning ? "Reading receipt…" : receipt ? "Add expense with receipt" : "Add expense"}
      </button>
    </form>
  );
}
