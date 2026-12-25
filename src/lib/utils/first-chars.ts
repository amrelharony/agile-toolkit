import { readerChars } from "@/lib/actions/confirm-words";

/**
 * The first `count` characters of a name, as an avatar shows them. Counted as
 * a reader sees them: `name[0]` and `slice(0, 1)` keep half of an emoji, which
 * draws as "�", and cut a flag or a letter from its accent.
 *
 * Pure; server-safe.
 */
export function firstChars(name: string, count: number = 1): string {
  return readerChars(name.trimStart()).slice(0, count).join("");
}
