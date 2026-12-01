/**
 * The ROTI round at the end of a training session, run on Quick Vote's room
 * (people join through /join and see Quick Vote there) or counted on one
 * screen, through the vote kit. Built as PI Planning's confidence round is:
 * Quick Vote's own ROTI format, checked as Quick Vote checks its drafts.
 *
 * The questionnaire id names the plan the round was opened on (the format's
 * id plus ":tp-<planId>"), so Save round writes to that plan even when the
 * page shows another by then. Only the five counts are kept.
 *
 * Loaded by the page's ROTI panel only (next/dynamic).
 */

import { draftFromPreset, validateRoundDraft } from "@/lib/quick-vote/draft";
import { presetById } from "@/lib/quick-vote/presets";
import { roundFor } from "@/lib/quick-vote/sheets";
import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import { ROTI_POINTS } from "./model";

/** The question the room answers. */
export const ROTI_QUESTION = "How much was this session worth the time you gave it?";

/** Marks the plan in a round's questionnaire id: "qv:roti:tp-tplan_ab12cd34". */
const PLAN_MARK = ":tp-";

/**
 * The round for plan `planId`: Quick Vote's ROTI format (points 0 to 4) with
 * the session's question, its questionnaire id naming the plan. Null when
 * the format is missing, or the id can't carry the plan (over 64
 * characters): then no round runs, so no count can land on the wrong plan.
 */
export function rotiRound(planId: string): { questionnaire: Questionnaire; minN: number } | null {
  const preset = presetById("roti");
  if (!preset || !planId) return null;
  const v = validateRoundDraft({ ...draftFromPreset(preset), question: ROTI_QUESTION });
  const round = v.ok ? roundFor(v.values) : null;
  if (round?.kind !== "scale") return null;
  const id = `${round.questionnaire.id}${PLAN_MARK}${planId}`;
  if (!ID_RE.test(id)) return null;
  return { questionnaire: { ...round.questionnaire, id }, minN: round.minN };
}

/** The plan a saved round's questionnaire id names, or null when it names none. */
export function planFromRoundId(id: string): string | null {
  const at = id.indexOf(PLAN_MARK);
  return at < 0 ? null : id.slice(at + PLAN_MARK.length) || null;
}

/** The round's five counts (0 first), or null when the kit held them back or nobody answered. */
export function rotiCountsFrom(result: {
  questions: readonly { distribution: readonly number[] | null }[];
}): number[] | null {
  const dist = result.questions[0]?.distribution;
  if (!dist || dist.length !== ROTI_POINTS) return null;
  if (dist.some((c) => !Number.isInteger(c) || c < 0)) return null;
  if (dist.reduce((a, c) => a + c, 0) === 0) return null;
  return [...dist];
}
