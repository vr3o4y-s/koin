import type { ReactNode } from "react";
import { EmojiText, Emoji } from "@/components/emoji";
import { asEmoji } from "@/lib/emoji";

// Shared look (pixel theme; see globals.css). Class strings are split so callers can
// add width/padding/size without conflicts.
const inputBase =
  "pixel-input text-foreground placeholder:text-zinc-400 disabled:opacity-60";

const surface = "pixel-box";

const btn = "pixel-btn inline-flex items-center justify-center gap-2 font-semibold disabled:pointer-events-none disabled:opacity-60";

export const ui = {
  surface,
  card: `${surface} p-5`,
  inputBase,
  input: `${inputBase} w-full px-3 py-2.5 text-sm`,
  label: "block text-xs font-semibold tracking-wide text-zinc-600 uppercase dark:text-zinc-400",
  hint: "text-xs text-zinc-500",
  btnPrimary: `${btn} px-4 py-2.5 text-sm`,
  btnSecondary: `${btn} pixel-btn-soft px-3 py-1.5 text-xs`,
  btnDanger: `${btn} pixel-btn-soft px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300`,
  iconBtn: "pixel-focus p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40",
  link: "pixel-focus text-sm font-semibold text-emerald-700 underline decoration-2 underline-offset-4 decoration-emerald-700/30 hover:decoration-emerald-700 dark:text-emerald-400 dark:decoration-emerald-400/30 dark:hover:decoration-emerald-400",
  error: "pixel-tile bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  success: "text-sm font-semibold text-emerald-700 dark:text-emerald-400",
  divide: "divide-y-2 divide-dashed divide-zinc-200 dark:divide-white/[0.08]",
};

export function Card({
  title,
  hint,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${ui.card} ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-xs leading-relaxed uppercase">{title}</h2>}
            {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  neutral: "bg-zinc-100 text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-200",
  emerald: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  rose: "bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  sky: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300",
  violet: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300",
};
export type Tone = keyof typeof TONES;

/** Pixel-round tile behind an emoji or icon. */
export function IconBadge({ children, tone = "neutral", size = "md" }: { children: ReactNode; tone?: Tone; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-8 text-base" : "size-10 text-lg";
  const emoji = asEmoji(children);
  return (
    <span aria-hidden className={`pixel-round flex shrink-0 items-center justify-center ${box} ${TONES[tone]}`}>
      {emoji ? <Emoji emoji={emoji} size={size === "sm" ? 20 : 24} /> : children}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`pixel-tile inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONES[tone]}`}>
      {typeof children === "string" ? <EmojiText text={children} size={14} /> : children}
    </span>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  const emoji = asEmoji(icon);
  return (
    <div className="border-2 border-dashed border-zinc-300 px-6 py-10 text-center dark:border-white/15">
      <div className="pixel-round mx-auto mb-3 flex size-14 items-center justify-center bg-zinc-100 text-2xl dark:bg-white/[0.08]">
        {emoji ? <Emoji emoji={emoji} size={36} /> : icon}
      </div>
      <p className="font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-xs text-sm text-zinc-500">{children}</p>}
    </div>
  );
}

export function StatTile({ label, value, hint, icon, tone = "neutral" }: { label: string; value: ReactNode; hint?: ReactNode; icon: ReactNode; tone?: Tone }) {
  return (
    <div className={`${ui.card} flex items-start gap-4`}>
      <IconBadge tone={tone}>{icon}</IconBadge>
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">{label}</p>
        <p className="mt-0.5 truncate text-2xl font-bold tabular-nums">{value}</p>
        {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      </div>
    </div>
  );
}

const AVATAR_COLORS = [
  "bg-emerald-600",
  "bg-teal-500",
  "bg-sky-600",
  "bg-violet-600",
  "bg-amber-600",
  "bg-rose-500",
  "bg-indigo-600",
  "bg-orange-600",
];

/** Initials in a coloured pixel circle. Colour follows the id, so a person keeps theirs everywhere. */
export function Avatar({
  id,
  name,
  emoji,
  size = "md",
}: {
  id: string;
  name: string;
  /** Their chosen avatar emoji; shown instead of initials */
  emoji?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const pic = asEmoji(emoji);
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const initials =
    name
      .replace(/[^\p{L}\p{N}\s]/gu, "") // "dee (2)" -> "dee 2" -> "D2"
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  const box = size === "sm" ? "size-7 text-[11px]" : size === "lg" ? "size-12 text-base" : "size-9 text-xs";
  return (
    <span
      aria-hidden
      // Emoji sit on a light tile so they keep their own colors; initials get a colored one
      className={`pixel-round flex shrink-0 items-center justify-center font-bold ${box} ${
        pic ? "bg-[var(--card-2)]" : `text-white ${AVATAR_COLORS[h % AVATAR_COLORS.length]}`
      }`}
    >
      {pic ? <Emoji emoji={pic} size={size === "sm" ? 20 : size === "lg" ? 36 : 24} /> : initials}
    </span>
  );
}

export function PageSkeleton() {
  const block = "pixel-box pixel-loading opacity-70";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <p className="font-display text-xs text-zinc-500">
        Loading<span className="animate-pulse">…</span>
      </p>
      <div className={`h-44 ${block}`} />
      <div className="grid gap-6 md:grid-cols-2">
        <div className={`h-64 ${block}`} />
        <div className={`h-64 ${block}`} />
      </div>
    </div>
  );
}
