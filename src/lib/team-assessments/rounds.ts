/**
 * Team Assessments' rounds (the tools plan's P3.1): the reader every page,
 * verb and next step goes through, the check a write must pass, the round
 * a summary compares with, and which of a round's sends still reach their
 * card or impediment.
 *
 * The rows are the assessment engine's `AssessmentRound` (toolId
 * "team-assessments"). The engine's `roundsFor` already floors each row at
 * its effective minimum (the check's own, MIN_SAMPLE.anonymous and the
 * room's floor), drops thinner rows and reads malformed ones; this module
 * adds only the tool's own rules: its checks, who answers each, and a
 * `pairId` only on the Zombie Scrum pair. Since P3.1b it also reads a
 * coach's own views (Levels of conflict, one answer per statement, never
 * a summary or a send) and pairs a Zombie Scrum team round with a
 * stakeholders' round through a shared `pairId`.
 *
 * Pure and server-safe: it reads the catalog's metas, never an instrument.
 */

import { nanoid } from "nanoid";
import { countsTotal } from "@/lib/assessments/counts";
import { roundDateProblem, roundsFor, type AssessmentSaveMeta } from "@/lib/assessments/rounds";
import { scoreRound, type RoundScore } from "@/lib/assessments/score";
import { assessmentSummaryInputFor, type AssessmentSummaryInput } from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound, HandoffLink, HandoffRouteId } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import {
  CONFLICT_CHECK,
  PAIRED_CHECKS,
  STAKEHOLDER_CHECK,
  TEAM_ASSESSMENTS_TOOL,
  ZOMBIE_CHECK,
  checkAudience,
  isTeamCheck,
} from "./checks";
import { shiftDay } from "./day";

export type { AssessmentSaveMeta };

/**
 * The tool's rounds, oldest first (by date, then when they were saved),
 * read through the engine's `roundsFor` (floored at each row's effective
 * minimum), then kept only when the check is one of the tool's and its
 * audience is the check's own. A `pairId` is dropped off any round but the
 * Zombie Scrum pair's. A stray row breaks nothing and never shows.
 */
export function readTeamRounds(raw: readonly unknown[] | null | undefined): AssessmentRound[] {
  const out: AssessmentRound[] = [];
  for (const r of roundsFor(raw, TEAM_ASSESSMENTS_TOOL)) {
    if (!isTeamCheck(r.instrumentId)) continue;
    if (r.audience !== checkAudience(r.instrumentId)) continue;
    let row = r;
    if (r.instrumentId === CONFLICT_CHECK) {
      // One person's view: exactly one answer per statement at most.
      if (r.source !== "self" || r.responses !== 1) continue;
      if (Object.values(r.counts).some((c) => countsTotal(c) > 1)) continue;
      // A view is never sent and never summed up: a stray summary or send is dropped.
      const { summary, sentTo, ...rest } = row;
      void summary;
      void sentTo;
      row = rest;
    }
    if (row.pairId !== undefined && !PAIRED_CHECKS.has(row.instrumentId)) {
      const { pairId, ...rest } = row;
      void pairId;
      row = rest;
    }
    out.push(row);
  }
  return out;
}

/** Whether a round is a coach's own view (Levels of conflict), never a team's or stakeholders'. */
export function isConflictView(r: Pick<AssessmentRound, "audience">): boolean {
  return r.audience === "self";
}

/** What `teamRoundProblem` reads of a round about to be written. */
export type TeamRoundDraft = Pick<AssessmentRound, "instrumentId" | "audience" | "date"> &
  Partial<Pick<AssessmentRound, "pairId" | "name">>;

/**
 * Why a round can't be written, in one plain sentence, or null. The page
 * and every write verb ask it first: a check that isn't the tool's; Levels
 * of conflict answered by more than one person, or a team check by one; a
 * round of another audience than its check's; a conflict view without its
 * situation's name; a day that isn't one or is after `today`; and a pair
 * on a check that has none.
 */
export function teamRoundProblem(next: TeamRoundDraft, today: string): string | null {
  if (!isTeamCheck(next.instrumentId)) return "That isn't one of Team Assessments' checks.";
  const audience = checkAudience(next.instrumentId);
  if (audience === "self" && next.audience !== "self") {
    return "Levels of conflict is answered by one person.";
  }
  if (next.audience === "self" && audience !== "self") {
    return "This check is answered by the team, not one person.";
  }
  if (next.audience !== audience) {
    if (next.audience === "stakeholders")
      return "Stakeholder rounds belong to the stakeholders' set.";
    if (audience === "stakeholders") {
      return "The stakeholders' set is answered by stakeholders, not the team.";
    }
    return "This check is answered by the team.";
  }
  if (audience === "self" && !(next.name ?? "").trim()) return "Name the situation first.";
  const day = roundDateProblem(next.date, today);
  if (day) return day;
  if (next.pairId !== undefined && !PAIRED_CHECKS.has(next.instrumentId)) {
    return "Only Zombie Scrum rounds can be paired.";
  }
  return null;
}

/** The same check and audience, and both examples or both real. */
const sameKind = (a: AssessmentRound, b: AssessmentRound) =>
  a.instrumentId === b.instrumentId &&
  a.audience === b.audience &&
  isExampleId(a.id) === isExampleId(b.id);

/**
 * The rounds before `round` (of `rounds`, oldest first as `readTeamRounds`
 * gives them) of the same check and audience, newest first: what "Compare
 * with" offers. An example round compares only with example rounds, and a
 * real one only with real ones.
 */
export function earlierRounds(
  round: AssessmentRound,
  rounds: readonly AssessmentRound[]
): AssessmentRound[] {
  const at = rounds.findIndex((r) => r.id === round.id);
  const before = at < 0 ? [] : rounds.slice(0, at);
  return before.filter((r) => sameKind(r, round)).reverse();
}

/** The round just before `round`, of the same check and audience (what its summary compares with). */
export function previousRound(
  round: AssessmentRound,
  rounds: readonly AssessmentRound[]
): AssessmentRound | null {
  return earlierRounds(round, rounds)[0] ?? null;
}

/** The rounds of one check and audience, oldest first, both examples or both real as `round` is. */
export function roundsLike(
  round: AssessmentRound,
  rounds: readonly AssessmentRound[]
): AssessmentRound[] {
  return rounds.filter((r) => sameKind(r, round));
}

/* ── Pairs: a Zombie Scrum team round and a stakeholders' round (P3.1b) ── */

/** The other half of a Zombie Scrum pair (the team's set ↔ the stakeholders'), or null. */
export function otherHalf(instrumentId: string): string | null {
  if (instrumentId === ZOMBIE_CHECK) return STAKEHOLDER_CHECK;
  if (instrumentId === STAKEHOLDER_CHECK) return ZOMBIE_CHECK;
  return null;
}

/**
 * The round `round` is paired with: the newest round of the other half
 * sharing its `pairId` (of `rounds`, oldest first, as `readTeamRounds`
 * gives them), an example only for an example; or null. Both rows carry the
 * same `pairId` and neither points at the other, so a deleted partner, a
 * row of the wrong check or of the same audience all read as unpaired, and
 * nothing dangles.
 */
export function pairOf(
  round: AssessmentRound,
  rounds: readonly AssessmentRound[]
): AssessmentRound | null {
  const other = otherHalf(round.instrumentId);
  if (!other || !round.pairId) return null;
  let found: AssessmentRound | null = null;
  for (const r of rounds) {
    if (r.id === round.id || r.pairId !== round.pairId || r.instrumentId !== other) continue;
    if (r.audience !== checkAudience(other) || r.audience === round.audience) continue;
    if (isExampleId(r.id) !== isExampleId(round.id)) continue;
    found = r;
  }
  return found;
}

/**
 * Why `round` can't be paired with `partner`, in one sentence, or null: a
 * partner gone, an example on either side, the same round, not the other
 * half, or either already paired with a third round that still exists.
 */
export function pairProblem(
  round: AssessmentRound,
  partner: AssessmentRound | null | undefined,
  rounds: readonly AssessmentRound[]
): string | null {
  if (!partner) return "That round isn't there any more.";
  if (isExampleId(round.id) || isExampleId(partner.id)) return "Example rounds can't be paired.";
  if (partner.id === round.id) return "A round can't be paired with itself.";
  if (otherHalf(round.instrumentId) !== partner.instrumentId) {
    return "Only a team round and a stakeholders' round of the Zombie Scrum check can be paired.";
  }
  const mine = pairOf(round, rounds);
  if (mine && mine.id !== partner.id) {
    return "This round is already paired with another. Unpair it first.";
  }
  const theirs = pairOf(partner, rounds);
  if (theirs && theirs.id !== round.id) return "That round is already paired with another.";
  return null;
}

/** A new pair's id: "pair_" + nanoid(8). */
export function newPairId(): string {
  return `pair_${nanoid(8)}`;
}

/** The pair id both rows get: the partner's own, else the round's, else a new one. */
export function pairIdFor(
  round: Pick<AssessmentRound, "pairId">,
  partner: Pick<AssessmentRound, "pairId">
): string {
  return partner.pairId ?? round.pairId ?? newPairId();
}

/**
 * The real rounds of the other half of `instrumentId` that aren't paired
 * yet, newest first (what "Pair with" offers); `exceptId` left out.
 */
export function pairCandidates(
  instrumentId: string,
  rounds: readonly AssessmentRound[],
  exceptId?: string
): AssessmentRound[] {
  const other = otherHalf(instrumentId);
  if (!other) return [];
  return rounds
    .filter(
      (r) =>
        r.instrumentId === other &&
        r.id !== exceptId &&
        !isExampleId(r.id) &&
        pairOf(r, rounds) === null
    )
    .reverse();
}

/** How far back the stakeholders' round offers a team round to pair with by default. */
export const PAIR_WITHIN_DAYS = 60;

/** The team round a new stakeholders' round pairs with by default: the newest unpaired one from the last 60 days. */
export function defaultPartner(
  rounds: readonly AssessmentRound[],
  today: string
): AssessmentRound | null {
  if (!today) return null;
  const since = shiftDay(today, -PAIR_WITHIN_DAYS);
  return (
    pairCandidates(STAKEHOLDER_CHECK, rounds).find((r) => r.date >= since && r.date <= today) ??
    null
  );
}

/**
 * The AI summary's input for a saved round: its scores on `inst` and the
 * change since the round just before it (always that one, never the
 * "Compare with" pick, so `ASSESSMENT_AI_SENDS` stays true), built only by
 * the engine's `assessmentSummaryInputFor`. Never the round's name, note,
 * date, sprint, pair, summary or sends; never a stakeholders' compare.
 */
export function summaryInputFor(
  inst: AssessmentInstrument,
  round: AssessmentRound,
  rounds: readonly AssessmentRound[]
): { score: RoundScore; previous: RoundScore | null; input: AssessmentSummaryInput } {
  const score = scoreRound(inst, round);
  const before = previousRound(round, rounds);
  const previous = before ? scoreRound(inst, before) : null;
  const input = assessmentSummaryInputFor(inst, score, {
    audience: round.audience,
    previous,
  });
  return { score, previous, input };
}

/** The links in `after` that `before` didn't have (a send just made). */
export function addedLinks(
  before: readonly HandoffLink[] | undefined,
  after: readonly HandoffLink[] | undefined
): HandoffLink[] {
  const had = new Set((before ?? []).map((l) => `${l.route}\u0000${l.targetId}`));
  return (after ?? []).filter((l) => !had.has(`${l.route}\u0000${l.targetId}`));
}

/** Where a round's sends can land: a retro card (topic or action) or an impediment. */
export interface LinkTargets {
  /** Every card on every retro board, by id. */
  cards: ReadonlyMap<string, { done?: boolean; sentTo?: HandoffLink[] }>;
  /** Every impediment, by id. */
  impediments: ReadonlyMap<string, unknown>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The cards and impediments a send can reach, read from the store's (or the server's) rows. */
export function linkTargetsOf(data: {
  boards?: readonly unknown[] | null;
  impediments?: readonly unknown[] | null;
}): LinkTargets {
  const cards = new Map<string, { done?: boolean; sentTo?: HandoffLink[] }>();
  for (const b of Array.isArray(data.boards) ? data.boards : []) {
    if (!isRecord(b) || !Array.isArray(b.cards)) continue;
    for (const c of b.cards) {
      if (isRecord(c) && typeof c.id === "string" && !cards.has(c.id)) {
        cards.set(c.id, c as { done?: boolean; sentTo?: HandoffLink[] });
      }
    }
  }
  const impediments = new Map<string, unknown>();
  for (const i of Array.isArray(data.impediments) ? data.impediments : []) {
    if (isRecord(i) && typeof i.id === "string") impediments.set(i.id, i);
  }
  return { cards, impediments };
}

/** Whether a link still reaches its target: a retro card for a topic or action, an impediment. */
export function linkIsLive(link: HandoffLink, targets: LinkTargets): boolean {
  if (link.route === "retro-topic" || link.route === "retro-action") {
    return targets.cards.has(link.targetId);
  }
  if (link.route === "impediment") return targets.impediments.has(link.targetId);
  return false;
}

/** The routes of `links` whose target is still there: one deleted there can be sent again. */
export function liveRoutes(
  links: readonly HandoffLink[] | undefined,
  targets: LinkTargets
): HandoffRouteId[] {
  const out: HandoffRouteId[] = [];
  for (const l of links ?? [])
    if (linkIsLive(l, targets) && !out.includes(l.route)) out.push(l.route);
  return out;
}
