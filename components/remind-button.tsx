"use client";

import { useRef, useState } from "react";
import { BellIcon } from "@/components/icons";
import { Emoji } from "@/components/emoji";
import { ui } from "@/components/ui";

/**
 * "Remind" on a Settle up row where someone owes you: a friendly message you can edit,
 * then send with the phone's share sheet, Telegram, or copy for any other app.
 * Nothing is sent by Koin itself.
 */
export function RemindButton({
  name,
  amount,
  groupName,
  groupId,
}: {
  /** Who owes you */
  name: string;
  /** Formatted, e.g. "$10.16" */
  amount: string;
  groupName: string;
  groupId: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const titleId = `remind-${groupId}-${name}`;

  function open() {
    // Built on open so the link uses wherever the app is running (localhost or the real site)
    const url = `${window.location.origin}/groups/${groupId}`;
    setLink(url);
    setText(
      `Hi ${name}! 👋 Friendly reminder: you owe me ${amount} for "${groupName}". ` +
        `When you've paid, you can tap "I paid" here: ${url}`,
    );
    setCopied(false);
    dialog.current?.showModal();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function share() {
    if (navigator.share) await navigator.share({ text }).catch(() => {});
    else await copy();
  }

  return (
    <>
      <button type="button" onClick={open} className={`${ui.btnSecondary} px-3 py-1.5 text-xs`}>
        <BellIcon width={14} height={14} /> Remind
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="pixel-box m-auto w-[min(26rem,calc(100vw-2rem))] p-0 text-foreground backdrop:bg-[#0a1626]/60"
      >
        <div className="space-y-4 p-6">
          <div className="flex items-center gap-3">
            <Emoji emoji="🔔" size={32} />
            <h2 id={titleId} tabIndex={-1} autoFocus className="font-display text-xs leading-relaxed uppercase outline-none">
              Remind {name}
            </h2>
          </div>
          <label className="block space-y-1.5">
            <span className={ui.label}>Message (you can change it)</span>
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setCopied(false);
              }}
              rows={5}
              className={`${ui.input} resize-y leading-relaxed`}
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={share} className={`${ui.btnPrimary} px-4 py-2.5`}>
              Share…
            </button>
            <a
              // Telegram puts the link on its own line, so leave it out of the text there
              href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text.replace(link, "").trim())}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${ui.btnSecondary} pixel-focus px-4 py-2.5`}
            >
              Telegram
            </a>
            <button type="button" onClick={copy} className={`${ui.btnSecondary} px-4 py-2.5`}>
              {copied ? "✓ Copied" : "Copy"}
            </button>
            <button type="button" onClick={() => dialog.current?.close()} className={`${ui.btnSecondary} ml-auto px-4 py-2.5`}>
              Close
            </button>
          </div>
          <p className={ui.hint}>Koin doesn&apos;t send anything itself. You choose the app and send it from your account.</p>
          <span role="status" className="sr-only">
            {copied ? "Message copied" : ""}
          </span>
        </div>
      </dialog>
    </>
  );
}
