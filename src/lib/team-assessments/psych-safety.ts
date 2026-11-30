/**
 * Psych Safety's team score beside a Team dynamics round (the tools plan's
 * P3.1b): the newest real Psych Safety round dated on the round's day or
 * up to 92 days before it, whose team score shows. Both scores are on 1 to
 * 5, so nothing is converted. Display only: it stays out of the check's
 * overall, verdict, compare, trend, AI input and next steps.
 *
 * Pure. Psych Safety's own module (19.6 KB) is passed in, so the page
 * imports it only when a Team dynamics round shows (a dynamic import), and
 * this module stays light.
 */

import { scoreText } from "@/lib/assessments/format";
import {
  PSYCH_SAFETY_ID,
  type PsychSafetyLog,
  type PsychSafetyRound,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { dayText, shiftDay } from "./day";

/** How far before a round a Psych Safety round still counts as near it. */
export const PSYCH_SAFETY_WITHIN_DAYS = 92;

/** What the row reads of Psych Safety's module. */
export interface PsychSafetyReader {
  roundsOf: (log: PsychSafetyLog | undefined | null) => PsychSafetyRound[];
  roundResult: (r: PsychSafetyRound | null | undefined) => { teamScore: number | null } | null;
}

/** The Psych Safety round shown beside a round. */
export interface PsychSafetyNear {
  roundId: string;
  /** Its team score, 1 to 5. */
  score: number;
  name: string;
  date: string;
}

/** Said when no Psych Safety round is near the round's day. */
export const PSYCH_SAFETY_MISSING = "No Psych Safety round near this date.";

/**
 * The newest real Psych Safety round (`isExampleId` left out) dated on
 * `date` or up to 92 days before it whose team score shows, or null.
 */
export function psychSafetyNear(
  logs: readonly PsychSafetyLog[] | null | undefined,
  date: string,
  ps: PsychSafetyReader
): PsychSafetyNear | null {
  const log = (Array.isArray(logs) ? logs : []).find(
    (l) => typeof l === "object" && l !== null && l.id === PSYCH_SAFETY_ID
  );
  if (!log || !date) return null;
  const since = shiftDay(date, -PSYCH_SAFETY_WITHIN_DAYS);
  const near = ps
    .roundsOf(log)
    .filter((r) => !isExampleId(r.id) && r.date >= since && r.date <= date);
  for (let i = near.length - 1; i >= 0; i--) {
    const score = ps.roundResult(near[i])?.teamScore ?? null;
    if (score !== null) {
      return { roundId: near[i].id, score, name: near[i].name, date: near[i].date };
    }
  }
  return null;
}

/** "Psychological safety, from Psych Safety: 3.8 of 5 (Q3 round, 3 Nov 2026)". */
export function psychSafetyLine(near: PsychSafetyNear): string {
  return `Psychological safety, from Psych Safety: ${scoreText(near.score)} of 5 (${near.name}, ${dayText(near.date)})`;
}
