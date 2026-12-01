/**
 * The Management Kit's rounds on its own vote room (scale rounds, no new
 * room kind). A delegation round asks a batch of a board's decision areas
 * at once: the areas are the questions (the situation as each one's hint),
 * the seven levels the scale, and the room shows only totals per area, from
 * the round's minN. "Enter counts" takes counted fingers instead, with the
 * same totals and the same save.
 *
 * Every state the host sends carries the whole questionnaire, and a state
 * over the room's message size never goes out, so the questionnaire is
 * fitted first: hints go from the last area back, then areas from the end,
 * and the page says how many wait for the next round.
 *
 * Saving keeps totals only: each area's last round (counts per level, how
 * many answered, when, and whether in the room or entered by hand). An area
 * fewer people answered keeps the round it had; one no longer on the board
 * is counted, so the page can say so. Nothing per person is ever
 * stored. Pure; the page and its tests load it (it reads the vote kit's
 * protocol, never the room itself).
 */

import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { VOTE_LIMITS, type Questionnaire } from "@/lib/realtime/vote-room/protocol";
import type { DelegationBoard, DelegationRound } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { DELEGATION_LEVELS } from "./decks";

/** Areas one round asks by default: a phone form of 20 stays short enough. */
export const LIVE_BATCH_DEFAULT = 20;
/** The most a round can carry. */
export const LIVE_BATCH_MAX = VOTE_LIMITS.maxQuestions;

/**
 * The questionnaire's JSON may take this much of a state: the rest is the
 * keys, up to 64 acks or 32 revealed results, the other fields and the
 * signature.
 */
export const DELEGATION_SHEET_CHARS = VOTE_LIMITS.maxPayloadChars - 4_000;

/** The round's title on every phone (at most 120). */
export const DELEGATION_ROUND_TITLE = "Who decides? 1 is the leader alone, 7 the team alone";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const cut = (s: string, max: number) => {
  const t = oneLine(s);
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
};

/**
 * The round's default batch: the areas with no agreed level first, then the
 * rest, in the board's order, 20 at most.
 */
export function defaultBatch(b: DelegationBoard, max = LIVE_BATCH_DEFAULT): string[] {
  const open = b.areas.filter((a) => a.level === undefined);
  const agreed = b.areas.filter((a) => a.level !== undefined);
  return [...open, ...agreed].slice(0, Math.min(max, LIVE_BATCH_MAX)).map((a) => a.id);
}

export interface DelegationSheet {
  /** Null when no asked area is on the board. */
  questionnaire: Questionnaire | null;
  /** Area ids asked for that didn't fit this round, in the board's order. */
  left: string[];
}

/**
 * The questionnaire for the areas `ids` names (in the board's order, 32 at
 * most), fitted to one message: `optional` lets people skip an area they
 * don't know (the default). Hints go first, from the last area back, then
 * areas from the end, until its JSON is at most `DELEGATION_SHEET_CHARS`.
 */
export function delegationQuestionnaire(
  b: DelegationBoard,
  ids: readonly string[],
  { optional = true }: { optional?: boolean } = {}
): DelegationSheet {
  const wanted = new Set(ids);
  const asked = b.areas.filter((a) => wanted.has(a.id));
  const left = asked.slice(LIVE_BATCH_MAX).map((a) => a.id);
  const questions = asked.slice(0, LIVE_BATCH_MAX).map((a) => {
    const hint = a.situation ? cut(a.situation, VOTE_LIMITS.maxHintChars) : "";
    return {
      id: a.id,
      text: cut(a.text, VOTE_LIMITS.maxQuestionChars),
      ...(hint ? { hint } : {}),
      ...(optional ? { optional: true } : {}),
    };
  });
  if (questions.length === 0) return { questionnaire: null, left };
  const q: Questionnaire = {
    id: `dlg:${b.id}`.slice(0, VOTE_LIMITS.maxIdChars),
    title: DELEGATION_ROUND_TITLE,
    scale: {
      id: "levels",
      points: DELEGATION_LEVELS.map((l) => ({ value: l.value, label: l.label })),
    },
    questions,
  };
  const size = () => JSON.stringify(q).length;
  for (let i = q.questions.length - 1; i >= 0 && size() > DELEGATION_SHEET_CHARS; i--) {
    if (q.questions[i].hint === undefined) continue;
    const { hint: _hint, ...rest } = q.questions[i];
    void _hint;
    q.questions[i] = rest;
  }
  const dropped: string[] = [];
  while (q.questions.length > 1 && size() > DELEGATION_SHEET_CHARS) {
    dropped.unshift(q.questions.pop()!.id);
  }
  return { questionnaire: q, left: [...dropped, ...left] };
}

export interface DelegationApplied {
  board: DelegationBoard;
  /** Areas whose last round is now this one. */
  applied: number;
  /** Areas fewer than minN answered: they keep the round they had. */
  withheld: number;
  /** Areas enough people answered that aren't on the board any more: their totals go nowhere. */
  gone: number;
}

/**
 * How many areas the round has totals for that aren't on the board any
 * more (deleted from outside the page while the room was open: one of
 * Amr's verbs, or another tab's change syncing in).
 */
export function goneAreas(b: DelegationBoard, result: VoteRoundResult): number {
  const here = new Set(b.areas.map((a) => a.id));
  return result.questions.filter((q) => q.distribution && !here.has(q.id)).length;
}

/**
 * A revealed or counted round written to the board: each area it asked
 * that enough people answered gets the round as its last one (seven counts,
 * how many answered, when, and "room" or "facilitator"). Null when nothing
 * can be written: every question was withheld, the result is another
 * board's, or its scale isn't the seven levels.
 */
export function applyDelegationResult(
  b: DelegationBoard,
  result: VoteRoundResult,
  now: string
): DelegationApplied | null {
  if (result.questionnaireId !== `dlg:${b.id}`.slice(0, VOTE_LIMITS.maxIdChars)) return null;
  const values = result.scale.points.map((p) => p.value);
  if (values.length !== 7 || values.some((v, i) => v !== i + 1)) return null;
  const rounds = new Map<string, DelegationRound>();
  let withheld = 0;
  for (const q of result.questions) {
    if (!q.distribution || q.distribution.length !== 7) {
      withheld++;
      continue;
    }
    rounds.set(q.id, {
      at: result.closedAt,
      source: result.source === "live" ? "room" : "facilitator",
      responses: q.responses,
      counts: q.distribution.map((n) => Math.max(0, Math.floor(n))),
    });
  }
  let applied = 0;
  const areas = b.areas.map((a) => {
    const r = rounds.get(a.id);
    if (!r) return a;
    applied++;
    return { ...a, lastRound: r };
  });
  if (applied === 0) return null;
  return {
    board: { ...b, areas, updatedAt: now },
    applied,
    withheld,
    gone: goneAreas(b, result),
  };
}
