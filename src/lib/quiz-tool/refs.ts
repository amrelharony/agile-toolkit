/**
 * The built-in questions behind a quiz's copies: a copy's `ref` is its
 * built-in question's id ("<set>-<nn>"), and each set needed loads once, on
 * first use. Kept apart from links.ts (which names Guide parts and
 * patterns) so the practice picker loads no id lists with the page.
 *
 * Pure and server-safe apart from the sets' dynamic imports.
 */

import {
  isBuiltInSetId,
  loadBuiltInSet,
  type BuiltInQuestion,
  type BuiltInSetId,
} from "@/lib/quiz/banks";

/** The built-in set a copy's `ref` came from ("scrum-guide-03" → "scrum-guide"), or null. */
export function builtInSetOf(ref: string | undefined): BuiltInSetId | null {
  const m = typeof ref === "string" ? /^(.+)-\d{2}$/.exec(ref) : null;
  return m && isBuiltInSetId(m[1]) ? m[1] : null;
}

/**
 * The built-in questions of every set these refs name, by id: each set
 * needed is loaded once. A ref whose set isn't there names nothing.
 */
export async function builtInQuestionsFor(
  refs: readonly (string | undefined)[]
): Promise<Map<string, BuiltInQuestion>> {
  const sets = new Set<BuiltInSetId>();
  for (const ref of refs) {
    const set = builtInSetOf(ref);
    if (set) sets.add(set);
  }
  const out = new Map<string, BuiltInQuestion>();
  const loaded = await Promise.all(Array.from(sets).map((id) => loadBuiltInSet(id)));
  for (const set of loaded) {
    for (const q of set?.questions ?? []) out.set(q.id, q);
  }
  return out;
}
