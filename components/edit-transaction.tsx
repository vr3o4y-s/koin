"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { updateTransaction } from "@/app/transactions/actions";
import { CurrencyToggle } from "@/components/currency-toggle";
import { PencilIcon } from "@/components/icons";
import { ui } from "@/components/ui";
import type { Currency } from "@/lib/currency";

type Category = { id: string; name: string; icon: string | null };

export type EditableTransaction = {
  id: string;
  amount: number;
  currency: Currency;
  date: string;
  note: string | null;
  category_id: string | null;
};

/** Pencil button on a transaction row, opening a small window to change it. */
export function EditTransaction({
  transaction: t,
  categories,
  today,
  className,
}: {
  transaction: EditableTransaction;
  categories: Category[];
  today: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(updateTransaction, {});
  const [currency, setCurrency] = useState<Currency>(t.currency);
  const titleId = `edit-${t.id}`;

  useEffect(() => {
    if (state.ok) dialog.current?.close();
  }, [state]);

  return (
    <>
      <button
        type="button"
        aria-label="Edit transaction"
        onClick={() => dialog.current?.showModal()}
        className={className}
      >
        <PencilIcon width={16} height={16} />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="pixel-box m-auto w-[min(24rem,calc(100vw-2rem))] p-0 text-foreground backdrop:bg-[#0a1626]/60"
      >
        <form action={formAction} className="space-y-4 p-6">
          <input type="hidden" name="id" value={t.id} />
          <h2 id={titleId} tabIndex={-1} autoFocus className="font-display text-xs leading-relaxed uppercase outline-none">
            Edit expense
          </h2>

          <CurrencyToggle value={currency} onChange={setCurrency} />
          <label className="block space-y-1.5">
            <span className={ui.label}>Amount</span>
            <input
              name="amount"
              inputMode="decimal"
              required
              defaultValue={String(t.amount)}
              className={`${ui.input} text-lg font-semibold tabular-nums`}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className={ui.label}>Category</span>
              <select name="category_id" defaultValue={t.category_id ?? ""} className={ui.input}>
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
              <input name="date" type="date" required defaultValue={t.date} max={today} className={ui.input} />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className={ui.label}>Note</span>
            <input name="note" maxLength={200} defaultValue={t.note ?? ""} className={ui.input} />
          </label>

          {state.error && (
            <p role="alert" className={ui.error}>
              {state.error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className={ui.btnSecondary} disabled={pending}>
              Cancel
            </button>
            <button className={`${ui.btnPrimary} px-5 py-2.5`} disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
