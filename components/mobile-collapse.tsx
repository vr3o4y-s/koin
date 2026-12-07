"use client";

import { useId, useState, type ReactNode } from "react";
import { ui } from "@/components/ui";

/**
 * On phones, a long form hides behind a button so the list below it stays in view.
 * On large screens the content is always shown and the button is hidden.
 */
export function MobileCollapse({
  label,
  defaultOpen = false,
  children,
}: {
  label: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`${open ? ui.btnSecondary : ui.btnPrimary} w-full py-3 text-sm lg:hidden`}
      >
        {open ? "Hide form" : label}
      </button>
      <div id={id} className={open ? "mt-4 lg:mt-0" : "hidden lg:block"}>
        {children}
      </div>
    </>
  );
}
