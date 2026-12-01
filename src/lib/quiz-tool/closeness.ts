/**
 * Whether a quiz question repeats the 2020 Scrum Guide's wording: it
 * shares a run of 8 words with the Guide (P3.5's closeness check).
 *
 * A drafted question (unchecked: from AI, Amr or the no-AI draft) that does
 * can't be marked as checked until it is reworded, so a quiz never ships
 * the Guide's sentences as its own. A question the person typed gets only
 * a soft note on the page. The check never decides what plays: only
 * `isPlayable` does.
 *
 * `guideWords` is the one normaliser (test/quiz/banks.test.ts uses it too):
 * lower case, a typographic apostrophe made plain, everything but letters,
 * digits, apostrophes and spaces dropped, spaces collapsed. The Guide's
 * text loads on first use (`loadGuideShingles`, a dynamic import), never
 * with the page.
 *
 * Pure apart from that loader: no React, no store.
 */

import type { QuizItem } from "@/lib/stores/workspace-types";

/** How many words in a row count as repeating the Guide. */
export const GUIDE_RUN_WORDS = 8;

const NOT_KEPT = new RegExp("[^\\p{L}\\p{N}'\\s]", "gu");

/** A text's words as the closeness check compares them. */
export function guideWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(NOT_KEPT, "")
    .split(/\s+/)
    .filter(Boolean);
}

/** Every run of `GUIDE_RUN_WORDS` words in a text, each line on its own (a run never spans two). */
export function guideShingles(text: string): Set<string> {
  const out = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const words = guideWords(line);
    for (let i = 0; i + GUIDE_RUN_WORDS <= words.length; i++) {
      out.add(words.slice(i, i + GUIDE_RUN_WORDS).join(" "));
    }
  }
  return out;
}

/** Whether one text holds a run of the Guide's words. */
export function sharesGuideRun(text: string, shingles: ReadonlySet<string>): boolean {
  const words = guideWords(text);
  for (let i = 0; i + GUIDE_RUN_WORDS <= words.length; i++) {
    if (shingles.has(words.slice(i, i + GUIDE_RUN_WORDS).join(" "))) return true;
  }
  return false;
}

/** Whether a question's prompt, an option or its explanation repeats the Guide's wording. */
export function closeToGuide(
  q: Pick<QuizItem, "prompt" | "options"> & { explain?: string },
  shingles: ReadonlySet<string>
): boolean {
  if (shingles.size === 0) return false;
  return [q.prompt, ...q.options, q.explain ?? ""].some((t) => sharesGuideRun(t, shingles));
}

let loading: Promise<ReadonlySet<string>> | null = null;

/** The Guide's runs, loading its text the first time (a failed load can be tried again). */
export function loadGuideShingles(): Promise<ReadonlySet<string>> {
  if (!loading) {
    loading = Promise.all([import("@/lib/scrum-guide/guide-2020"), import("@/lib/scrum-guide/ids")])
      .then(([text, ids]) => guideShingles(ids.guidePlainText(text.GUIDE_2020)))
      .catch((err: unknown) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}
