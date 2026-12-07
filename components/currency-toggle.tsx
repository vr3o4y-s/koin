"use client";

import { useState } from "react";
import { CURRENCIES, type Currency } from "@/lib/currency";

const LABEL: Record<Currency, string> = { USD: "$ USD", KHR: "៛ KHR" };

/** Segmented USD / KHR switch. Works controlled (value + onChange) or uncontrolled (defaultValue). */
export function CurrencyToggle({
  name = "currency",
  value,
  defaultValue = "USD",
  onChange,
  label = "Currency",
}: {
  name?: string;
  value?: Currency;
  defaultValue?: Currency;
  onChange?: (c: Currency) => void;
  label?: string;
}) {
  const [inner, setInner] = useState<Currency>(defaultValue);
  const current = value ?? inner;

  return (
    <div role="radiogroup" aria-label={label} className="pixel-input grid grid-cols-2 gap-1 p-1">
      {CURRENCIES.map((c) => (
        <label
          key={c}
          className={`cursor-pointer px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500 ${
            current === c
              ? "pixel-tile bg-emerald-600 text-white"
              : "text-zinc-500 hover:bg-[var(--card-2)] hover:text-foreground"
          }`}
        >
          <input
            type="radio"
            name={name}
            value={c}
            checked={current === c}
            onChange={() => {
              setInner(c);
              onChange?.(c);
            }}
            className="sr-only"
          />
          {LABEL[c]}
        </label>
      ))}
    </div>
  );
}
