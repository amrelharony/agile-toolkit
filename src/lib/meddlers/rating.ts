/**
 * Rating the Team Structure Game's structures against a challenge: by hand
 * on one screen, or on Quick Vote's room (borrowed: phones join through
 * /join and see Quick Vote). One round asks about one challenge, with one
 * question per structure ("How well does <structure> cope?") on our own
 * 1–5 scale. The round's questionnaire id names the challenge
 * ("meddlers:challenge-3"), and its question ids are the structures' ids.
 *
 * Pure: types only from the vote kit, so the page loads the kit itself
 * only when the round opens.
 */

import type { Questionnaire, VoteScale } from "@/lib/realtime/vote-room/protocol";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { MeddlersGame } from "@/lib/stores/workspace-types";

/** The questionnaire id's prefix: "meddlers:<challengeId>". */
export const ROUND_PREFIX = "meddlers:";

/** How well a structure copes with a challenge, 1 to 5, in our own words. */
export const COPE_STEPS = [
  { value: 1, name: "Badly" },
  { value: 2, name: "Not well" },
  { value: 3, name: "Just about" },
  { value: 4, name: "Well" },
  { value: 5, name: "Very well" },
] as const;

export const COPE_SCALE: VoteScale = {
  id: "meddlers-cope",
  points: COPE_STEPS.map((s) => ({ value: s.value, label: s.name })),
};

/** The question a structure is asked under. */
export const copeQuestion = (structure: string) => `How well does ${structure} cope?`;

/** The round for one challenge, one question per structure; null when there's nothing to ask. */
export function ratingQuestionnaire(game: MeddlersGame, challengeId: string): Questionnaire | null {
  const challenge = game.challenges.find((c) => c.id === challengeId);
  if (!challenge || game.structures.length === 0) return null;
  const title =
    challenge.text.length > 120 ? `${challenge.text.slice(0, 119).trimEnd()}…` : challenge.text;
  return {
    id: `${ROUND_PREFIX}${challenge.id}`,
    title,
    scale: COPE_SCALE,
    questions: game.structures.map((s) => ({ id: s.id, text: copeQuestion(s.name) })),
  };
}

/** The challenge a round's questionnaire id names, or null. */
export function challengeFromRoundId(id: string): string | null {
  return id.startsWith(ROUND_PREFIX) ? id.slice(ROUND_PREFIX.length) || null : null;
}

/**
 * Each structure's mean score from a round's totals, one decimal, with how
 * many answered: only questions whose totals show (a withheld one isn't
 * saved) and whose structure is among `structureIds`.
 */
export function scoresFromResult(
  result: VoteRoundResult,
  structureIds: readonly string[]
): { structureId: string; score: number; answers: number }[] {
  const out: { structureId: string; score: number; answers: number }[] = [];
  for (const q of result.questions) {
    if (!q.distribution || !structureIds.includes(q.id)) continue;
    let sum = 0;
    let n = 0;
    q.distribution.forEach((count, i) => {
      const value = result.scale.points[i]?.value;
      if (typeof value !== "number" || count <= 0) return;
      sum += value * count;
      n += count;
    });
    if (n === 0) continue;
    const score = Math.min(5, Math.max(1, Math.round((sum / n) * 10) / 10));
    out.push({ structureId: q.id, score, answers: n });
  }
  return out;
}
