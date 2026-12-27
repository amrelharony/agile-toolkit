/**
 * A guide that arrives in a share link, and what it would cost to load it.
 *
 * Loading one used to write straight over the saved guide: every meaning and
 * team example on every scale became the sender's, with no question and no
 * Undo. The page now asks first when the visitor has words of their own.
 */

import { scales } from "@/lib/constants/scales";
import { defaultDescription, entryKey, readEntry } from "./entries";
import { isExampleNote } from "./example";

/** What a share link holds. Reference stories are never in it. */
export interface SharedGuide {
  selectedScale?: string;
  descriptions?: Record<string, string>;
  examples: Record<string, string>;
}

/**
 * Whether loading `shared` would lose something the visitor wrote, on any
 * scale: a meaning that isn't the built-in one, or a team example that isn't
 * the page's own example data. Words the link already holds aren't lost.
 */
export function replacesOwnWords(
  saved: { descriptions?: Record<string, string>; examples?: Record<string, string> },
  shared: SharedGuide
): boolean {
  return scales.some((scale) =>
    scale.values.some((v) => {
      const builtIn = defaultDescription(v);
      const meaning = readEntry(saved.descriptions ?? {}, scale.name, v, builtIn).trim();
      if (
        shared.descriptions &&
        meaning &&
        meaning !== builtIn &&
        meaning !== readEntry(shared.descriptions, scale.name, v, builtIn).trim()
      ) {
        return true;
      }
      const example = readEntry(saved.examples ?? {}, scale.name, v).trim();
      return (
        example !== "" &&
        !isExampleNote(entryKey(scale.name, v), example) &&
        example !== readEntry(shared.examples, scale.name, v).trim()
      );
    })
  );
}
