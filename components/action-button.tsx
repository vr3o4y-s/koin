"use client";

import { useActionState, type ReactNode } from "react";

type State = { error?: string; ok?: boolean };

type Props = {
  action: (prev: State, formData: FormData) => Promise<State>;
  fields: Record<string, string>;
  label: ReactNode;
  ariaLabel?: string;
  pendingLabel?: string;
  confirmText?: string;
  className?: string;
};

/** A one-button form for a Server Action, showing its error next to it. */
export function ActionButton({ action, fields, label, ariaLabel, pendingLabel, confirmText, className }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button
        disabled={pending}
        aria-label={ariaLabel}
        onClick={(e) => {
          if (confirmText && !confirm(confirmText)) e.preventDefault();
        }}
        className={className}
      >
        {pending ? (pendingLabel ?? "…") : label}
      </button>
      {state.error && (
        <span role="alert" className="max-w-56 text-right text-xs text-rose-700 dark:text-rose-400">
          {state.error}
        </span>
      )}
    </form>
  );
}
