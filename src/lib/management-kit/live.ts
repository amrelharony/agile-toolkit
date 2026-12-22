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
 * stored.
 *
 * The motivators and the values run rank rounds on the same room: everyone
 * puts the cards in order, and the host keeps Borda points per card only.
 * A motivator round becomes the team's view; then, in the same room, a
 * scale round asks how a change moves each card (less, no change, more).
 * A values round gives the shortlist its points. Pure; the page and its
 * tests load it (it reads the vote kit's protocol, never the room itself).
 */

import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { VOTE_LIMITS, type Questionnaire } from "@/lib/realtime/vote-room/protocol";
import type { RankRoundResult, RankSheet } from "@/lib/realtime/vote-room/rank";
import {
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_IDS,
  type DelegationBoard,
  type DelegationRound,
  type MotivatorId,
  type MotivatorSort,
  type TeamValueSet,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { DELEGATION_LEVELS, MOTIVATORS, motivatorDef } from "./decks";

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
    // The round it replaces is kept as the round before, so a split vote
    // agreed on stays on record when the next round comes in.
    const before = a.lastRound && a.lastRound.at !== r.at ? a.lastRound : a.previousRound;
    return { ...a, lastRound: r, ...(before ? { previousRound: before } : {}) };
  });
  if (applied === 0) return null;
  return {
    board: { ...b, areas, updatedAt: now },
    applied,
    withheld,
    gone: goneAreas(b, result),
  };
}

/* ── Motivators: the team's order, then how a change moves it ─────── */

/** The motivator rank round's sheet id (one sheet: the ten cards). */
export const MOTIVATOR_SHEET_ID = "motivators";
/** The change round's questionnaire id. */
export const MOTIVATOR_CHANGE_ID = "motivators-change";
/** The rank round's question on every phone. */
export const MOTIVATOR_ROUND_TITLE =
  "What matters most to you at work? Put the most important first.";

/** Everyone puts the ten motivators in order, most important first; each card's meaning as its hint. */
export function motivatorRankSheet(): RankSheet {
  return {
    id: MOTIVATOR_SHEET_ID,
    title: MOTIVATOR_ROUND_TITLE,
    options: MOTIVATORS.map((m) => ({
      id: m.id,
      text: cut(m.title, VOTE_LIMITS.maxOptionChars),
      hint: cut(m.text, VOTE_LIMITS.maxHintChars),
    })),
  };
}

/** The change round's three answers: less of it, no change, more of it. */
export const MOTIVATOR_CHANGE_POINTS = [
  { value: -1, label: "Less of it" },
  { value: 0, label: "No change" },
  { value: 1, label: "More of it" },
] as const;

/**
 * The change round: the ten cards as questions on three points, titled with
 * the change (cut to the room's 120). Null without a change.
 */
export function motivatorChangeQuestionnaire(change: string): Questionnaire | null {
  const title = cut(change, VOTE_LIMITS.maxTitleChars);
  if (!title) return null;
  return {
    id: MOTIVATOR_CHANGE_ID,
    title,
    scale: { id: "shift", points: MOTIVATOR_CHANGE_POINTS.map((p) => ({ ...p })) },
    questions: MOTIVATORS.map((m) => ({
      id: m.id,
      text: cut(m.title, VOTE_LIMITS.maxQuestionChars),
      hint: cut(m.text, VOTE_LIMITS.maxHintChars),
    })),
  };
}

/** Motivator ids by points, most first; a tie keeps the deck's order. */
function byPoints(points: readonly number[]): MotivatorId[] {
  return MOTIVATOR_IDS.map((id, i) => ({ id, i, p: points[i] ?? 0 }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.id);
}

/**
 * A revealed motivator round as the team's view: Borda points per card (in
 * MOTIVATOR_IDS order), how many put them in order, and the order they
 * give. Null when the result isn't the ten cards' round.
 */
export function teamSortFromRank(
  result: RankRoundResult,
  id: string,
  now: string,
  day: string
): MotivatorSort | null {
  if (result.sheetId !== MOTIVATOR_SHEET_ID || result.ballots < 1) return null;
  const byId = new Map(result.options.map((o) => [o.id, o.points]));
  if (!MOTIVATOR_IDS.every((m) => byId.has(m))) return null;
  const points = MOTIVATOR_IDS.map((m) => Math.max(0, Math.floor(byId.get(m) ?? 0)));
  return {
    id,
    kind: "team",
    date: day,
    order: byPoints(points),
    points,
    ballots: result.ballots,
    source: result.source === "live" ? "room" : "facilitator",
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * A revealed or counted change round written to a team view: each card
 * enough people answered gets its less, same and more counts; the change
 * and how many answered go with them (`change`: the full text, the round's
 * title being cut). Null when every card was withheld or the result isn't
 * a change round.
 */
export function applyChangeResult(
  sort: MotivatorSort,
  result: VoteRoundResult,
  change: string,
  now: string
): { sort: MotivatorSort; withheld: number } | null {
  if (result.questionnaireId !== MOTIVATOR_CHANGE_ID) return null;
  const values = result.scale.points.map((p) => p.value);
  if (values.length !== 3 || values[0] !== -1 || values[1] !== 0 || values[2] !== 1) return null;
  const changeCounts: Partial<Record<MotivatorId, [number, number, number]>> = {};
  let withheld = 0;
  for (const q of result.questions) {
    if (!(MOTIVATOR_IDS as readonly string[]).includes(q.id)) continue;
    if (!q.distribution || q.distribution.length !== 3) {
      withheld++;
      continue;
    }
    const [less, same, more] = q.distribution.map((n) => Math.max(0, Math.floor(n)));
    changeCounts[q.id as MotivatorId] = [less, same, more];
  }
  if (Object.keys(changeCounts).length === 0) return null;
  const text = cutText(change.replace(/\s+/g, " ").trim(), MANAGEMENT_KIT_MAX.change).trim();
  return {
    sort: {
      ...sort,
      ...(text ? { change: text } : {}),
      changeCounts,
      changeBallots: result.ballots,
      updatedAt: now,
    },
    withheld,
  };
}

/** A card's change counts as words: "1 less, 2 the same, 2 more". */
export function changeCountsText(counts: readonly [number, number, number]): string {
  return `${counts[0]} less, ${counts[1]} the same, ${counts[2]} more`;
}

/** A motivator's title for a result (the round's option text is cut). */
export const motivatorTitle = (id: string) =>
  (MOTIVATOR_IDS as readonly string[]).includes(id) ? motivatorDef(id as MotivatorId).title : id;

/* ── Values: the shortlist in order ───────────────────────────────── */

/** The values round's sheet id for a set: "tvs:<id>". */
export const valuesSheetId = (setId: string) => `tvs:${setId}`.slice(0, VOTE_LIMITS.maxIdChars);

/** The values round's question on every phone. */
export const VALUES_ROUND_TITLE = "Which values should we work by? Put the most important first.";

/**
 * Everyone puts the set's shortlist in order (2 to 10 values), each one's
 * meaning as its hint. Null with fewer than 2 values. `names`: each value's
 * name and meaning (the deck's or the team's own).
 */
export function valuesRankSheet(
  set: Pick<TeamValueSet, "id" | "shortlist">,
  describe: (id: string) => { name: string; meaning: string }
): RankSheet | null {
  const ids = set.shortlist.slice(0, VOTE_LIMITS.maxRankOptions);
  if (ids.length < VOTE_LIMITS.minRankOptions) return null;
  return {
    id: valuesSheetId(set.id),
    title: VALUES_ROUND_TITLE,
    options: ids.map((id) => {
      const d = describe(id);
      const hint = cut(d.meaning, VOTE_LIMITS.maxHintChars);
      return { id, text: cut(d.name || id, VOTE_LIMITS.maxOptionChars), ...(hint ? { hint } : {}) };
    }),
  };
}

/**
 * A revealed values round written to its set: Borda points per value on the
 * shortlist and how many put them in order (counts from hands or sorts are
 * dropped: the room's points replace them). Null when the result is another
 * set's, or when the set's shortlist isn't the one the round asked (Amr or a
 * sync changed it while the room was open): a value nobody ranked would
 * otherwise read as voted last.
 */
export function applyValuesRank(
  set: TeamValueSet,
  result: RankRoundResult,
  now: string
): TeamValueSet | null {
  if (result.sheetId !== valuesSheetId(set.id) || result.ballots < 1) return null;
  const asked = new Set(result.options.map((o) => o.id));
  if (asked.size !== set.shortlist.length || !set.shortlist.every((id) => asked.has(id))) {
    return null;
  }
  const byId = new Map(result.options.map((o) => [o.id, o.points]));
  const points: Record<string, number> = {};
  for (const id of set.shortlist) {
    const p = byId.get(id);
    if (p !== undefined) points[id] = Math.max(0, Math.floor(p));
  }
  if (Object.keys(points).length === 0) return null;
  const { counts: _c, ...rest } = set;
  void _c;
  return {
    ...rest,
    points,
    ballots: result.ballots,
    source: result.source === "live" ? "room" : "facilitator",
    updatedAt: now,
  };
}
