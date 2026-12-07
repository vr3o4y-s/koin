"use client";

import { useActionState } from "react";
import { setPassword } from "@/app/login/actions";
import { ui } from "@/components/ui";

function Message({ state }: { state: { error?: string; message?: string } }) {
  if (state.error)
    return (
      <p role="alert" className={ui.error}>
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <p role="status" className={ui.success}>
        ✓ {state.message}
      </p>
    );
  return null;
}

/** Change the password. */
export function PasswordForm() {
  const [state, action, pending] = useActionState(setPassword, {});
  return (
    <form key={state.message ? state.key : undefined} action={action} className="space-y-3">
      <label className="block space-y-1.5">
        <span className={ui.label}>New password</span>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={ui.input}
        />
        <span className={ui.hint}>At least 8 characters.</span>
      </label>
      <Message state={state} />
      <button disabled={pending} className={ui.btnPrimary}>
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
