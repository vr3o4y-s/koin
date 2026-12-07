"use client";

import { useActionState, useState } from "react";
import {
  addCategory,
  saveCategory,
  updateProfile,
  type ActionState,
} from "@/app/settings/actions";
import { CurrencyToggle } from "@/components/currency-toggle";
import { Emoji } from "@/components/emoji";
import { Avatar, ui } from "@/components/ui";
import { AVATAR_EMOJI } from "@/lib/avatars";
import type { Currency } from "@/lib/currency";

const field = `${ui.inputBase} px-3.5 py-2.5 text-sm`;
const primary = ui.btnPrimary;
/** The buttons at the end of each category row; the "new category" row uses the same width so the fields line up */
const ROW_BUTTONS = "flex w-36 shrink-0 gap-2";

function Status({ state }: { state: ActionState }) {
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

export function ProfileForm(props: {
  userId: string;
  name: string;
  avatarEmoji: string | null;
  defaultCurrency: Currency;
  khrPerUsd: number;
}) {
  const [state, action, pending] = useActionState(updateProfile, {});
  const [avatar, setAvatar] = useState(props.avatarEmoji ?? "");
  const [name, setName] = useState(props.name);
  const choice = (selected: boolean) =>
    `pixel-tile flex size-10 cursor-pointer items-center justify-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashed has-[:focus-visible]:outline-[var(--focus)] ${
      selected ? "bg-amber-200 dark:bg-amber-500/40" : "bg-[var(--card-2)] hover:bg-[var(--field)]"
    }`;
  return (
    <form action={action} className="space-y-4">
      <fieldset className="space-y-2">
        <legend className={`${ui.label} mb-2`}>Avatar</legend>
        <div className="flex items-center gap-3">
          <Avatar id={props.userId} name={name || "You"} emoji={avatar || null} size="lg" />
          <p className="text-xs text-zinc-500">How friends see you in groups. Pick one, or keep your initials.</p>
        </div>
        <div role="radiogroup" aria-label="Avatar" className="flex flex-wrap gap-2">
          <label className={`${choice(avatar === "")} text-xs font-bold`}>
            <input type="radio" name="avatar_emoji" value="" checked={avatar === ""} onChange={() => setAvatar("")} className="sr-only" />
            Aa
          </label>
          {AVATAR_EMOJI.map((e) => (
            <label key={e} className={choice(avatar === e)}>
              <input type="radio" name="avatar_emoji" value={e} checked={avatar === e} onChange={() => setAvatar(e)} className="sr-only" />
              <Emoji emoji={e} size={24} label={e} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block space-y-1.5">
          <span className={ui.label}>Name</span>
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${field} w-full`} />
        </label>
        <div className="space-y-1.5">
          <span className={ui.label}>Default currency</span>
          <CurrencyToggle name="default_currency" label="Default currency" defaultValue={props.defaultCurrency} />
        </div>
        <label className="block space-y-1.5">
          <span className={ui.label}>Riel per 1 USD</span>
          <input
            name="khr_per_usd"
            inputMode="numeric"
            defaultValue={props.khrPerUsd}
            required
            className={`${field} w-full`}
          />
        </label>
      </div>
      <p className="text-xs text-zinc-500">
        The rate is used for new transactions. Ones you already saved keep the USD value they were saved with.
      </p>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={primary}>
          {pending ? "Saving…" : "Save"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

type Category = { id: string; name: string; icon: string | null; monthly_budget_usd?: number | null };

function CategoryRow({ category }: { category: Category }) {
  const [state, action, pending] = useActionState(saveCategory, {});
  return (
    <li className="py-2">
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={category.id} />
        <input
          name="icon"
          defaultValue={category.icon ?? ""}
          aria-label="Icon"
          className={`${field} w-14 text-center`}
        />
        <input
          name="name"
          defaultValue={category.name}
          aria-label="Name"
          required
          maxLength={40}
          className={`${field} min-w-0 flex-1`}
        />
        <label className="relative">
          <span className="sr-only">Monthly budget in USD (optional)</span>
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-zinc-400">$</span>
          <input
            name="budget"
            inputMode="decimal"
            defaultValue={category.monthly_budget_usd ? String(category.monthly_budget_usd) : ""}
            placeholder="Budget"
            className={`${field} w-28 pl-6`}
          />
        </label>
        <div className={ROW_BUTTONS}>
          <button name="intent" value="save" disabled={pending} className={`${ui.btnSecondary} flex-1 py-2.5`}>
            Save
          </button>
          <button
            name="intent"
            value="delete"
            disabled={pending}
            onClick={(e) => {
              if (!confirm(`Delete "${category.name}"? Its transactions are kept without a category.`)) {
                e.preventDefault();
              }
            }}
            className={`${ui.btnDanger} flex-1 py-2.5`}
          >
            Delete
          </button>
        </div>
      </form>
      <Status state={state} />
    </li>
  );
}

export function CategoryManager({ categories }: { categories: Category[] }) {
  const [state, action, pending] = useActionState(addCategory, {});
  return (
    <div className="space-y-4">
      <ul className={ui.divide}>
        {categories.map((c) => (
          <CategoryRow key={`${c.id}:${c.name}:${c.icon}:${c.monthly_budget_usd ?? ""}`} category={c} />
        ))}
      </ul>
      <form key={state.key ?? 0} action={action} className="flex flex-wrap items-center gap-2">
        <input name="icon" placeholder="🏠" aria-label="New category icon" className={`${field} w-14 text-center`} />
        <input
          name="name"
          placeholder="New category"
          aria-label="New category name"
          required
          maxLength={40}
          className={`${field} min-w-0 flex-1`}
        />
        <label className="relative">
          <span className="sr-only">Monthly budget in USD (optional)</span>
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-zinc-400">$</span>
          <input
            name="budget"
            inputMode="decimal"
            placeholder="Budget"
            className={`${field} w-28 pl-6`}
          />
        </label>
        <div className={ROW_BUTTONS}>
          <button disabled={pending} className={`${primary} w-full`}>
            Add
          </button>
        </div>
      </form>
      {state.error && <Status state={state} />}
    </div>
  );
}
