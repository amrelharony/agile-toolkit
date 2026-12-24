/**
 * Levels of conflict, as Team Assessments reads a coach's own views of a
 * situation (the tools plan's P3.1b): the level a view reaches (its
 * signals on average, or for levels 4 and 5 one sign that someone is to be
 * removed or harmed, seen often), the coach's question for that level
 * (shown only in the "For you" box), and how the situation moved since the
 * coach last looked at it ("Calming", "Escalating" or "Steady"). Two views are of the same situation when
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

/**
 * The signals about removing or harming someone, by level. Seen often, one
 * of them reaches its level alone: what people want tells the top levels
 * apart, not how many signs there are, and waiting for a second, milder
 * sign would tell a coach to leave a person at risk where they are. The
 * other signals of levels 4 and 5 ("The sides no longer talk") don't, so
 * silence alone never sends a coach to HR.
 */
const ALARM_SIGNALS: Readonly<Record<string, readonly string[]>> = {
  l4: ["l4-1"],
  l5: ["l5-1", "l5-3"],
};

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
  /** The one signal, seen often, that reaches the level when its signals on average don't. */
  signal?: string;
}

const EPS = 1e-9;

/** The score a level's signals reach it at: the check's own `at`, "Now and then". */
const reachAt = (inst: AssessmentInstrument) =>
  inst.scoring.kind === "ladder" ? inst.scoring.at : 2;

/** The text of a level's alarm signal seen at `from` or more, or null. */
function alarmSeen(
  inst: AssessmentInstrument,
  score: RoundScore,
  levelId: string,
  from: number
): string | null {
  const id = (ALARM_SIGNALS[levelId] ?? []).find((s) => {
    const seen = score.items.find((i) => i.id === s)?.mean ?? null;
    return seen !== null && seen >= from - EPS;
  });
  return inst.items.find((i) => i.id === id)?.text ?? null;
}

/**
 * The highest level, in order, whose signals score at the check's `at`
 * ("Now and then", 2) or more, or that has an alarm signal seen often;
 * null when no level does.
 */
export function conflictLevel(inst: AssessmentInstrument, score: RoundScore): ConflictLevel | null {
  const at = reachAt(inst);
  for (let i = score.dimensions.length - 1; i >= 0; i--) {
    const d = score.dimensions[i];
    if (d.score === null) continue;
    const level = { n: i + 1, id: d.id, label: d.label, name: levelName(d.label) };
    if (d.score >= at - EPS) return level;
    const signal = alarmSeen(inst, score, d.id, score.range.max);
    if (signal) return { ...level, signal };
  }
  return null;
}

/** A signal's text inside a sentence: "someone may leave, or be harmed, because of it." */
export const inSentence = (signal: string) => signal.charAt(0).toLowerCase() + signal.slice(1);

/**
 * An alarm signal seen now and then above the level a view reaches, said
 * beside it without changing it: "Watch this level 5 signal, seen now and
 * then: someone may leave, …". Null when there is none.
 */
export function conflictWarning(inst: AssessmentInstrument, score: RoundScore): string | null {
  const reached = conflictLevel(inst, score)?.n ?? 0;
  for (let i = score.dimensions.length - 1; i >= reached; i--) {
    const signal = alarmSeen(inst, score, score.dimensions[i].id, reachAt(inst));
    if (signal) return `Watch this level ${i + 1} signal, seen now and then: ${inSentence(signal)}`;
  }
  return null;
}

/**
 * The score as a view shows it: a level that one alarm signal reaches
 * reads "Present", with that level's own move, where its average alone
 * would read "Not clear".
 */
export function conflictScore(inst: AssessmentInstrument, score: RoundScore): RoundScore {
  const level = conflictLevel(inst, score);
  return {
    ...score,
    leading: level ? [level.id] : score.leading,
    dimensions: score.dimensions.map((d) => {
      if (d.score === null || d.score >= reachAt(inst) - EPS) return d;
      if (!alarmSeen(inst, score, d.id, score.range.max)) return d;
      const bands = inst.dimensions.find((x) => x.id === d.id)?.bands ?? [];
      const present = bands[bands.length - 1];
      return present ? { ...d, band: { ...present, meaning: "One signal shows often." } } : d;
    }),
  };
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
