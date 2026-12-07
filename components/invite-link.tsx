"use client";

import { useState } from "react";
import { resetInviteLink } from "@/app/groups/actions";
import { ActionButton } from "@/components/action-button";
import { ui } from "@/components/ui";
import { EmojiText } from "@/components/emoji";

type Role = "editor" | "viewer";
type Link = { url: string; expires: string };

const ROLE_TEXT: Record<Role, { tab: string; hint: string }> = {
  editor: { tab: "✏️ Can edit", hint: "People who join with this link can add and delete shared expenses." },
  viewer: {
    tab: "👀 Can view",
    hint: "People who join with this link can see everything and record their own payments, but can't add expenses.",
  },
};

/** The group's invite links (one per access level) with Copy / Share, and a reset for when one leaked. */
export function InviteLink({ groupId, links }: { groupId: string; links: Record<Role, Link> }) {
  const [role, setRole] = useState<Role>("editor");
  const [copied, setCopied] = useState(false);
  const { url, expires } = links[role];

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function share() {
    if (navigator.share) {
      await navigator.share({ title: "Join my group on Koin", url }).catch(() => {});
    } else {
      await copy();
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className={ui.label}>Invite link: people who join</span>
        <div role="radiogroup" aria-label="Access for people who join" className="pixel-input grid grid-cols-2 gap-1 p-1">
          {(["editor", "viewer"] as const).map((r) => (
            <label
              key={r}
              className={`cursor-pointer px-3 py-1.5 text-center text-sm font-semibold whitespace-nowrap has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-dashed has-[:focus-visible]:outline-[var(--focus)] ${
                role === r ? "pixel-tile bg-emerald-600 text-white" : "text-zinc-500 hover:bg-[var(--card-2)] hover:text-foreground"
              }`}
            >
              <input
                type="radio"
                name="invite_role"
                value={r}
                checked={role === r}
                onChange={() => {
                  setRole(r);
                  setCopied(false);
                }}
                className="sr-only"
              />
              <EmojiText text={ROLE_TEXT[r].tab} size={16} />
            </label>
          ))}
        </div>
      </div>
      <input
        readOnly
        aria-label={`Invite link (${role === "editor" ? "can edit" : "can view"})`}
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className={`${ui.input} font-mono text-xs`}
      />
      <div className="flex flex-wrap items-start gap-3">
        <button type="button" onClick={copy} className={`${ui.btnPrimary} px-3 py-1.5 text-xs`}>
          {copied ? "✓ Copied" : "Copy link"}
        </button>
        <button type="button" onClick={share} className={ui.btnSecondary}>
          Share…
        </button>
        <ActionButton
          key={role}
          action={resetInviteLink}
          fields={{ group_id: groupId, role }}
          label="Reset link"
          pendingLabel="Resetting…"
          confirmText={`Make a new "${role === "editor" ? "can edit" : "can view"}" link? The current one will stop working.`}
          className={ui.btnDanger}
        />
      </div>
      <p className={ui.hint}>
        {ROLE_TEXT[role].hint} Anyone with the link can look at the group; to join they log in or make a free account. Expires {expires}. Reset it if it ends up somewhere it
        shouldn&apos;t.
      </p>
      <span role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
    </div>
  );
}
