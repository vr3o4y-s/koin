"use client";

import { useEffect, useRef } from "react";
import { splitLeadingEmoji } from "@/lib/emoji";

/**
 * Draws any emoji as pixel art: the system's colour emoji is painted onto a tiny canvas
 * (about two art pixels per three screen pixels), its soft edges are snapped fully on or off,
 * and the canvas is shown scaled up without smoothing. Works for every emoji, including the
 * category icons people pick.
 */
export function Emoji({
  emoji,
  size = 24,
  label,
}: {
  emoji: string;
  /** Shown size in CSS pixels */
  size?: number;
  /** Accessible name; leave out when the emoji is decorative */
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Art pixels across: chunky, but enough detail to tell a coffee from a bowl of noodles
  const res = Math.min(24, Math.max(12, Math.round(size * 0.67)));

  useEffect(() => {
    const ctx = ref.current?.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, res, res);
    ctx.font = `${Math.round(res * 0.92)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, res / 2, res / 2 + res * 0.06);
    // Hard pixel edges: each pixel is either fully drawn or empty
    const img = ctx.getImageData(0, 0, res, res);
    const d = img.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
    ctx.putImageData(img, 0, 0);
  }, [emoji, res]);

  return (
    <canvas
      ref={ref}
      width={res}
      height={res}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="emoji inline-block shrink-0 align-[-0.2em]"
      style={{ width: size, height: size, imageRendering: "pixelated" }}
    />
  );
}

/** Text that may start with an emoji ("👀 View only"): the emoji becomes pixel art, the words stay text. */
export function EmojiText({ text, size = 16 }: { text: string; size?: number }) {
  const m = splitLeadingEmoji(text);
  if (!m) return <>{text}</>;
  return (
    <>
      <Emoji emoji={m.emoji} size={size} />
      {m.rest}
    </>
  );
}
