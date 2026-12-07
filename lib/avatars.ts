// Emoji people can pick as their avatar (Settings → Profile). Plain TypeScript.
export const AVATAR_EMOJI = [
  "🐟", "🐸", "🐢", "🦆", "🐱", "🐶", "🐼", "🦊",
  "🐰", "🐻", "🐨", "🐯", "🦁", "🐵", "🐧", "🦉",
  "🐙", "🦀", "🌸", "🌻", "🍀", "⭐", "🔥", "🍜",
] as const;

export function isAvatarEmoji(v: unknown): v is (typeof AVATAR_EMOJI)[number] {
  return typeof v === "string" && (AVATAR_EMOJI as readonly string[]).includes(v);
}
