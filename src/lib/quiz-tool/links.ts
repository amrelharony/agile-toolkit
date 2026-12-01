/**
 * Where a built-in question points: "Read it in the Scrum Guide" (its part
 * of the Guide, `/scrum-guide#sg-<part>`) or "Read about <pattern>"
 * (`/scrum-guide?pattern=<id>`). The practice run and Amr's get_questions
 * read it; the page loads it only with the practice run.
 *
 * Pure and server-safe: the Guide's and the patterns' id modules are small
 * and import nothing.
 */

import { guideHref, guideSection, isGuideSectionId } from "@/lib/scrum-guide/ids";
import { SCRUM_PATTERNS_INDEX, isPatternId } from "@/lib/scrum-patterns/ids";
import type { BuiltInQuestion } from "@/lib/quiz/banks";

/** A pattern's page in Scrum Guide & Patterns. */
export function patternHref(id: string): string {
  return `/scrum-guide?pattern=${encodeURIComponent(id)}`;
}

/** A pattern's name, or "" for an id that isn't one. */
export function patternName(id: string): string {
  return SCRUM_PATTERNS_INDEX.find((p) => p.id === id)?.name ?? "";
}

/** The link under a built-in question's feedback: its label and where it goes, or null. */
export function builtInLink(
  q: Pick<BuiltInQuestion, "guideRef" | "patternId">
): { label: string; href: string; part?: string } | null {
  if (q.guideRef && isGuideSectionId(q.guideRef)) {
    return {
      label: "Read it in the Scrum Guide",
      href: guideHref(q.guideRef),
      part: guideSection(q.guideRef)?.title,
    };
  }
  if (q.patternId && isPatternId(q.patternId)) {
    const name = patternName(q.patternId);
    return { label: `Read about ${name || "this pattern"}`, href: patternHref(q.patternId) };
  }
  return null;
}
