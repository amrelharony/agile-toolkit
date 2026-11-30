/**
 * Names out of a note before the rewrite goes to the AI, and back in after:
 * a thin caller of the base's shared swapper (lib/conversation/names).
 *
 *   - The For text, as typed, matched in any case, with each of its words
 *     of 2 letters or more ("Priya Sharma", "Priya", "Sharma").
 *   - Each team member's name as the team list spells it (case-sensitive,
 *     so "may" isn't taken for "May"), with its words.
 *   - Each distinct matched text gets "[name 1]", "[name 2]", … in order of
 *     first appearance across the parts; the map keeps the exact text.
 *
 * A returned part that holds a "[name n]" the map doesn't know is dropped
 * by the page (`unknownPlaceholder`). Pure and server-safe.
 */

import { NAME_LABELS, restoreNames, swapNames, type NameCandidate } from "@/lib/conversation/names";

export interface MaskedParts {
  parts: { id: string; text: string }[];
  /** "[name n]" → the text it replaced. */
  names: Record<string, string>;
}

/**
 * `parts` with every For word and team member's name swapped for
 * "[name n]". `roster` is the team list's names without example members
 * (the page adds the For member's own name).
 */
export function maskNames(
  parts: readonly { id: string; text: string }[],
  opts: { forName?: string | null; roster: readonly string[] }
): MaskedParts {
  const candidates: NameCandidate[] = [];
  const forName = (opts.forName ?? "").trim();
  if (forName) candidates.push({ name: forName, caseSensitive: false });
  for (const name of opts.roster) {
    if (typeof name === "string" && name.trim()) candidates.push({ name, caseSensitive: true });
  }
  const { texts, map } = swapNames(
    parts.map((p) => p.text),
    candidates,
    { label: NAME_LABELS.bracket }
  );
  return { parts: parts.map((p, i) => ({ id: p.id, text: texts[i] })), names: map };
}

/** `text` with each "[name n]" in `names` put back. */
export function unmaskNames(text: string, names: Readonly<Record<string, string>>): string {
  return restoreNames(text, names);
}

const PLACEHOLDER = /\[name \d+\]/g;

/** Whether `text` holds a "[name n]" that `names` doesn't know (the page drops such a part). */
export function unknownPlaceholder(text: string, names: Readonly<Record<string, string>>): boolean {
  return (text.match(PLACEHOLDER) ?? []).some((p) => !Object.hasOwn(names, p));
}
