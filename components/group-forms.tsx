"use client";

import { useActionState, useState } from "react";
import { addMember, addSharedExpense, createGroup, type GroupActionState } from "@/app/groups/actions";
import { CurrencyToggle } from "@/components/currency-toggle";
import { Avatar, ui } from "@/components/ui";
import { decimalsFor, formatMoney, parseAmount, type Currency } from "@/lib/currency";
import { computeShares, equalShares, type SplitMode } from "@/lib/split";

const field = ui.input;
const primary = ui.btnPrimary;

function Status({ state }: { state: GroupActionState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">
        {state.error}
      </p>
    );
  if (state.ok)
    return (
      <p role="status" className={ui.success}>
        ✓ Saved
      </p>
    );
  return null;
}

export function CreateGroupForm() {
  const [state, action, pending] = useActionState(createGroup, {});
  return (
    <form action={action} className="space-y-2">
      <div className="flex gap-2">
        <input name="name" required maxLength={60} placeholder="Roommates, Siem Reap trip…" className={field} />
        <button disabled={pending} className={primary}>
          {pending ? "Creating…" : "Create"}
        </button>
      </div>
      <Status state={state} />
    </form>
  );
}

export function AddMemberForm({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(addMember, {});
  return (
    <form key={state.key ?? 0} action={action} className="space-y-2">
      <input type="hidden" name="group_id" value={groupId} />
      <div className="flex gap-2">
        <input name="email" type="email" required placeholder="friend@email.com" className={field} />
        <button disabled={pending} className={primary}>
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      <p className="text-xs text-zinc-500">Or add someone who already has an account, by their email.</p>
      <Status state={state} />
    </form>
  );
}

type Member = { id: string; name: string; emoji?: string | null };

export function SharedExpenseForm(props: {
  groupId: string;
  members: Member[];
  me: string;
  defaultCurrency: Currency;
  today: string;
}) {
  const [state, action, pending] = useActionState(addSharedExpense, {});
  return <ExpenseFields key={state.key ?? 0} {...props} state={state} action={action} pending={pending} />;
}

const SPLIT_LABEL: [SplitMode, string][] = [
  ["equal", "Equally"],
  ["exact", "Amounts"],
  ["percent", "%"],
  ["shares", "Shares"],
];
const SPLIT_HINT: Record<SplitMode, string> = {
  equal: "Everyone ticked pays the same.",
  exact: "Type what each person owes. It has to add up to the total.",
  percent: "Give each person a percentage. It has to add up to 100%.",
  shares: "2 shares pays twice as much as 1, e.g. someone who ordered more.",
};
const SPLIT_UNIT: Record<Exclude<SplitMode, "equal">, { label: string; suffix: string }> = {
  exact: { label: "amount", suffix: "" },
  percent: { label: "percent", suffix: "%" },
  shares: { label: "shares", suffix: "×" },
};

function ExpenseFields({
  groupId,
  members,
  me,
  defaultCurrency,
  today,
  state,
  action,
  pending,
}: {
  groupId: string;
  members: Member[];
  me: string;
  defaultCurrency: Currency;
  today: string;
  state: GroupActionState;
  action: (fd: FormData) => void;
  pending: boolean;
}) {
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [amountText, setAmountText] = useState("");
  const [selected, setSelected] = useState<string[]>(members.map((m) => m.id));
  const [mode, setMode] = useState<SplitMode>("equal");
  const [parts, setParts] = useState<Record<string, string>>({});

  const amount = parseAmount(amountText, currency);
  const values = new Map(selected.map((id) => [id, Number((parts[id] ?? "").replace(/[,\s%]/g, "")) || 0]));
  const result = amount !== null ? computeShares(amount, currency, mode, selected, values) : null;
  const shareOf = new Map((result?.shares ?? []).map((s) => [s.userId, s.amount]));

  // Switching mode fills in a sensible start (an equal split) so people only adjust what differs
  function chooseMode(m: SplitMode) {
    setMode(m);
    const n = selected.length;
    if (m === "shares") setParts(Object.fromEntries(selected.map((id) => [id, "1"])));
    else if (m === "percent" && n > 0) {
      const each = Math.floor((100 / n) * 100) / 100;
      setParts(Object.fromEntries(selected.map((id, i) => [id, String(i === 0 ? Math.round((100 - each * (n - 1)) * 100) / 100 : each)])));
    } else if (m === "exact" && amount !== null) {
      setParts(
        Object.fromEntries(equalShares(amount, selected, currency).map((x) => [x.userId, x.amount.toFixed(decimalsFor(currency))])),
      );
    } else setParts({});
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="group_id" value={groupId} />
      <label className="block space-y-1.5">
        <span className={ui.label}>What for</span>
        <input name="description" required maxLength={100} placeholder="Dinner, electricity bill…" className={field} />
      </label>
      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <label className="block space-y-1.5">
          <span className={ui.label}>Total you paid</span>
          <input
            name="amount"
            inputMode="decimal"
            required
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            placeholder={currency === "KHR" ? "120,000" : "30.00"}
            className={field}
          />
        </label>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>
      <label className="block space-y-1.5">
        <span className={ui.label}>Date</span>
        <input name="date" type="date" required defaultValue={today} max={today} className={field} />
      </label>

      <fieldset className="space-y-2">
        <legend className={`${ui.label} mb-1.5`}>Split between</legend>
        <input type="hidden" name="split_mode" value={mode} />
        <div role="radiogroup" aria-label="How to split" className="pixel-input grid grid-cols-4 gap-1 p-1">
          {SPLIT_LABEL.map(([m, label]) => (
            <label
              key={m}
              className={`cursor-pointer px-1 py-1.5 text-center text-xs font-semibold whitespace-nowrap has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashed has-[:focus-visible]:outline-[var(--focus)] ${
                mode === m ? "pixel-tile bg-emerald-600 text-white" : "text-zinc-500 hover:bg-[var(--card-2)] hover:text-foreground"
              }`}
            >
              <input type="radio" name="split_mode_picker" value={m} checked={mode === m} onChange={() => chooseMode(m)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
        <p className="text-xs text-zinc-500">{SPLIT_HINT[mode]}</p>

        {members.map((m) => {
          const on = selected.includes(m.id);
          const who = m.id === me ? "You" : m.name;
          return (
            <div
              key={m.id}
              className={`flex items-center gap-2.5 px-2 py-1.5 text-sm ${on ? "bg-emerald-50/60 dark:bg-emerald-500/10" : ""}`}
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="participants"
                  value={m.id}
                  checked={on}
                  onChange={(e) =>
                    setSelected((cur) => (e.target.checked ? [...cur, m.id] : cur.filter((id) => id !== m.id)))
                  }
                  className="size-4 accent-emerald-600"
                />
                <Avatar id={m.id} name={m.name} emoji={m.emoji} size="sm" />
                <span className="truncate">{who}</span>
              </label>
              {mode !== "equal" && on && (
                <span className="relative">
                  <input
                    name={`part_${m.id}`}
                    inputMode="decimal"
                    aria-label={`${who}: ${SPLIT_UNIT[mode].label}`}
                    value={parts[m.id] ?? ""}
                    onChange={(e) => setParts((p) => ({ ...p, [m.id]: e.target.value }))}
                    placeholder="0"
                    className={`${ui.inputBase} w-20 py-1.5 pr-6 pl-2 text-right text-sm tabular-nums`}
                  />
                  <span aria-hidden className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-zinc-400">
                    {mode === "exact" ? (currency === "KHR" ? "៛" : "$") : SPLIT_UNIT[mode].suffix}
                  </span>
                </span>
              )}
              <span className="w-20 shrink-0 text-right font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
                {shareOf.has(m.id) ? formatMoney(shareOf.get(m.id)!, currency) : ""}
              </span>
            </div>
          );
        })}
        {result && mode !== "equal" && (
          <p
            role="status"
            className={`text-sm font-medium ${result.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}
          >
            {result.ok ? "✓ Adds up" : result.error}
          </p>
        )}
      </fieldset>

      <Status state={state} />
      {/* Can't save a split that doesn't add up; the line above says what's off */}
      <button disabled={pending || (result !== null && !result.ok)} className={`${primary} w-full`}>
        {pending ? "Saving…" : "Add shared expense"}
      </button>
    </form>
  );
}
