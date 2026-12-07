"use client";

import { useActionState } from "react";
import { saveSubscription, type SubFormState } from "@/app/subscriptions/actions";
import { CurrencyToggle } from "@/components/currency-toggle";
import { ui } from "@/components/ui";
import type { Currency } from "@/lib/currency";
import type { Subscription } from "@/lib/subscriptions";

type Category = { id: string; name: string; icon: string | null };

type Props = {
  categories: Category[];
  defaultCurrency: Currency;
  today: string;
  subscription?: Subscription & { category_id: string | null };
};

const field = ui.input;

export function SubscriptionForm({ categories, defaultCurrency, today, subscription: s }: Props) {
  const [state, action, pending] = useActionState<SubFormState, FormData>(saveSubscription, {});
  const editing = !!s;

  return (
    <form key={editing ? undefined : (state.key ?? 0)} action={action} className="space-y-4">
      {s && <input type="hidden" name="id" value={s.id} />}

      <label className="block space-y-1.5">
        <span className={ui.label}>Name</span>
        <input name="name" required maxLength={60} placeholder="Netflix" defaultValue={s?.name} className={field} />
      </label>

      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <label className="block space-y-1.5">
          <span className={ui.label}>Amount</span>
          <input name="amount" inputMode="decimal" required placeholder="9.99" defaultValue={s?.amount} className={field} />
        </label>
        <CurrencyToggle defaultValue={s?.currency ?? defaultCurrency} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className={ui.label}>Billed</span>
          <select name="billing_cycle" defaultValue={s?.billing_cycle ?? "monthly"} className={field}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className={ui.label}>Next payment</span>
          <input
            name="next_billing_date"
            type="date"
            required
            min={today}
            defaultValue={s?.next_billing_date}
            className={field}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className={ui.label}>Category</span>
          <select name="category_id" defaultValue={s?.category_id ?? ""} className={field}>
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
          <span className={ui.label}>Remind me</span>
          <select name="remind_days_before" defaultValue={String(s?.remind_days_before ?? 3)} className={field}>
            {[0, 1, 3, 7, 14].map((d) => (
              <option key={d} value={d}>
                {d === 0 ? "On the day" : `${d} day${d > 1 ? "s" : ""} before`}
              </option>
            ))}
          </select>
        </label>
      </div>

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

      <button
        disabled={pending}
        className={`${ui.btnPrimary} w-full`}
      >
        {pending ? "Saving…" : editing ? "Save changes" : "Add subscription"}
      </button>
    </form>
  );
}
