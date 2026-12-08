/**
 * Levels of conflict, as Team Assessments reads a coach's own views of a
 * situation (the tools plan's P3.1b): the level a view reaches, the
 * coach's question for that level (shown only in the "For you" box), and
 * how the situation moved since the coach last looked at it ("Calming",
 * "Escalating" or "Steady"). Two views are of the same situation when
 * their names match once spacing and case are ignored (`situationKey`, the
 * sectioned kit's `lineKey` rule, copied rather than imported: that module
 * is 21 KB).
 *
 * A view is one person's: it is never sent, summed with others, shown
 * while presenting or given to Amr beyond its date and level. Pure: it
 * takes the loaded instrument and scores, and imports none.
 */

import type { RoundScore } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { dayText } from "./day";

/** The coach's question for each level, by level id: for the "For you" box only. */
export const CONFLICT_QUESTIONS: Readonly<Record<string, string>> = Object.freeze({
  l1: "What do they agree the problem is?",
  l2: "What is each person afraid of losing?",
  l3: "What does each side need to hear before it can step back?",
  l4: "What do both sides still agree on?",
  l5: "Who needs to be kept safe, and who can help today?",
});

/** A situation's name as two views of it compare: spacing collapsed, case ignored. */
export function situationKey(name: string): string {
  return name.replace(/\s+/g, " ").trim().toLowerCase();
}

/** "Trying to win", from the level's label "Level 3: Trying to win". */
export function levelName(label: string): string {
  return label.replace(/^Level \d+:\s*/, "");
}

/** The level a view reaches. */
export interface ConflictLevel {
  /** 1 to 5, the level's place on the ladder. */
  n: number;
  /** Its dimension id (l1 … l5). */
  id: string;
  /** Its label, "Level 3: Trying to win". */
  label: string;
  /** Its name, "Trying to win". */
  name: string;
}

/**
 * The highest level, in order, whose signals score at the check's `at`
 * ("Now and then", 2) or more; null when no level does.
 */
export function conflictLevel(inst: AssessmentInstrument, score: RoundScore): ConflictLevel | null {
  const at = inst.scoring.kind === "ladder" ? inst.scoring.at : 2;
  for (let i = score.dimensions.length - 1; i >= 0; i--) {
    const d = score.dimensions[i];
    if (d.score !== null && d.score >= at - 1e-9) {
      return { n: i + 1, id: d.id, label: d.label, name: levelName(d.label) };
    }
  }
  return null;
}

/**
 * The view before `view` (in `views`, oldest first) of the same situation,
 * an example only for an example and a real view only for a real one; or
 * null.
 */
export function previousView(
  view: AssessmentRound,
  views: readonly AssessmentRound[]
): AssessmentRound | null {
  const key = situationKey(view.name);
  const at = views.findIndex((v) => v.id === view.id);
  for (let i = (at < 0 ? views.length : at) - 1; i >= 0; i--) {
    const v = views[i];
    if (v.id === view.id || isExampleId(v.id) !== isExampleId(view.id)) continue;
    if (situationKey(v.name) === key) return v;
  }
  return null;
}

/** "level 3", or "no clear level". */
const levelWord = (n: number | null) => (n === null ? "no clear level" : `level ${n}`);

/**
 * How a situation moved since the view dated `since`: from level `before`
 * to level `now` (null: no level showed clear signals).
 *   - "Calming: from level 3 to 2 since 3 Nov 2026."
 *   - "Escalating: from level 2 to 3 since 3 Nov 2026."
 *   - "Steady at level 2 since 3 Nov 2026."
 */
export function conflictTrendLine(
  now: number | null,
  before: number | null,
  since: string
): string {
  const day = dayText(since);
  if (now === before) {
    return now === null
      ? `Steady with no clear level since ${day}.`
      : `Steady at level ${now} since ${day}.`;
  }
  const word = (now ?? 0) < (before ?? 0) ? "Calming" : "Escalating";
  if (now !== null && before !== null)
    return `${word}: from level ${before} to ${now} since ${day}.`;
  return `${word}: from ${levelWord(before)} to ${levelWord(now)} since ${day}.`;
}
