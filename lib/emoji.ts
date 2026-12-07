// Finding emoji in text, so the UI can draw them as pixel art. Plain TypeScript (usable on server and client).

// One emoji: a pictograph with optional variation selector / skin tone, possibly joined with ZWJ (👨‍👩‍👧)
const ONE = String.raw`\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*`;
const LEADING = new RegExp(`^(${ONE})\\s*`, "u");
const ONLY = new RegExp(`^\\s*(${ONE})\\s*$`, "u");

/** "👀 View only" → { emoji: "👀", rest: "View only" }; null if the text doesn't start with an emoji. */
export function splitLeadingEmoji(text: string): { emoji: string; rest: string } | null {
  const m = LEADING.exec(text);
  return m ? { emoji: m[1], rest: text.slice(m[0].length) } : null;
}

/** The emoji if `value` is just one emoji (like a category icon), otherwise null. */
export function asEmoji(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return ONLY.exec(value)?.[1] ?? null;
}
