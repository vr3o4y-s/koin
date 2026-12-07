"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Submit button for a plain server-action form that asks "are you sure?" first. */
export function ConfirmSubmit({
  message,
  className,
  ariaLabel,
  children,
}: {
  message: string;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      aria-label={ariaLabel}
      disabled={pending}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
      className={className}
    >
      {children}
    </button>
  );
}
