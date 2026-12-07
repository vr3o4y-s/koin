"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { recordPayment } from "@/app/groups/actions";
import { EmojiText, Emoji } from "@/components/emoji";
import { ui } from "@/components/ui";
import { compressImage } from "@/lib/browser/image";
import { PAY_METHODS, type PayMethod } from "@/lib/payments";

type Props = {
  groupId: string;
  from: string;
  to: string;
  currency: string;
  /** Already formatted, e.g. "$10.16" */
  amount: string;
  /** "payer": I'm paying them back. "payee": they paid me, I'm confirming. */
  mode: "payer" | "payee";
  /** The other person's name */
  other: string;
};

/**
 * "I paid" / "Got it" button and the small window it opens: the amount, how it was paid,
 * and an optional screenshot as proof.
 */
export function PayDialog({ groupId, from, to, currency, amount, mode, other }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState(recordPayment, {});
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [proof, setProof] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const payer = mode === "payer";

  // Saved: close the window (the row then disappears from Settle up)
  useEffect(() => {
    if (state.ok) dialog.current?.close();
  }, [state]);

  // Free the preview image when it changes or the window goes away
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function pickPhoto(file: File | undefined) {
    setPhotoError(null);
    if (!file) return;
    try {
      const small = await compressImage(file, 1400, 0.8);
      setProof(small);
      setPreview(URL.createObjectURL(small));
    } catch {
      setPhotoError("Couldn't read that image. Try a screenshot (JPG or PNG).");
    }
  }

  function removePhoto() {
    setProof(null);
    setPreview(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  // Send the shrunk photo instead of the original
  function submit(fd: FormData) {
    fd.delete("proof_picker");
    if (proof) fd.set("proof", proof);
    formAction(fd);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={payer ? `${ui.btnPrimary} px-3 py-1.5 text-xs` : `${ui.btnSecondary} px-3 py-1.5 text-xs`}
      >
        {payer ? "I paid" : "Got it"}
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={`pay-title-${from}-${to}-${currency}`}
        className="pixel-box m-auto w-[min(26rem,calc(100vw-2rem))] p-0 text-foreground backdrop:bg-[#0a1626]/60"
      >
        <form action={submit} className="space-y-5 p-6">
          <input type="hidden" name="group_id" value={groupId} />
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="to" value={to} />
          <input type="hidden" name="currency" value={currency} />

          <div className="text-center">
            <Emoji emoji={payer ? "💸" : "🤝"} size={40} />
            {/* Opening focuses the title, not the first option, so nothing looks pre-selected */}
            <h2
              id={`pay-title-${from}-${to}-${currency}`}
              tabIndex={-1}
              autoFocus
              className="mt-3 font-display text-xs leading-relaxed uppercase outline-none"
            >
              {payer ? `Pay ${other}` : `Did ${other} pay you?`}
            </h2>
            <p className="mt-2 text-4xl font-bold tabular-nums">{amount}</p>
            <p className="mt-2 text-sm text-zinc-500">
              {payer
                ? "Pay them however you like, then mark it here so everyone's balance updates."
                : "Confirm once the money is in your hand or your account."}
            </p>
          </div>

          <fieldset className="space-y-1.5">
            <legend className={`${ui.label} mb-1.5`}>
              How {payer ? "did you pay" : "did they pay"}? <span className="font-normal normal-case">(optional)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PAY_METHODS) as PayMethod[]).map((m) => (
                <label
                  key={m}
                  className={`pixel-tile cursor-pointer px-3 py-1.5 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashed has-[:focus-visible]:outline-[var(--focus)] ${
                    method === m ? "bg-emerald-600 text-white" : "bg-[var(--card-2)] hover:bg-[var(--field)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="method"
                    value={m}
                    checked={method === m}
                    // Clicking the chosen one again clears it (it's optional)
                    onClick={() => method === m && setMethod(null)}
                    onChange={() => setMethod(m)}
                    className="sr-only"
                  />
                  {PAY_METHODS[m]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <span className={ui.label}>
              Proof <span className="font-normal normal-case">(optional)</span>
            </span>
            {preview ? (
              <div className="pixel-tile flex items-center gap-3 bg-[var(--card-2)] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, nothing to optimize */}
                <img src={preview} alt="Proof preview" className="size-16 object-cover" />
                <span className="min-w-0 flex-1 text-sm text-zinc-500">Screenshot added</span>
                <button type="button" onClick={removePhoto} className={ui.btnSecondary}>
                  Remove
                </button>
              </div>
            ) : (
              <label className="pixel-input flex cursor-pointer items-center gap-3 px-3 py-3 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-dashed has-[:focus-visible]:outline-[var(--focus)]">
                <Emoji emoji="📷" size={24} />
                <span className="flex-1">
                  <span className="block font-semibold">Add a photo or screenshot</span>
                  <span className="block text-xs text-zinc-500">e.g. the bank transfer confirmation</span>
                </span>
                <input
                  ref={fileInput}
                  type="file"
                  name="proof_picker"
                  accept="image/*"
                  onChange={(e) => pickPhoto(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            )}
            {photoError && <p className={ui.error}>{photoError}</p>}
          </div>

          {state.error && (
            <p role="alert" className={ui.error}>
              {state.error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => dialog.current?.close()} className={ui.btnSecondary} disabled={pending}>
              Cancel
            </button>
            <button className={`${ui.btnPrimary} px-5 py-2.5`} disabled={pending}>
              {pending ? "Saving…" : <EmojiText text={payer ? "✅ Mark as paid" : "✅ Yes, I got it"} size={18} />}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
