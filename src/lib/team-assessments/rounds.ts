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
 * `pairId` only on the Zombie Scrum pair.
 *
 * Pure and server-safe: it reads the catalog's metas, never an instrument.
 */

import { roundDateProblem, roundsFor, type AssessmentSaveMeta } from "@/lib/assessments/rounds";
import { scoreRound, type RoundScore } from "@/lib/assessments/score";
import { assessmentSummaryInputFor, type AssessmentSummaryInput } from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound, HandoffLink, HandoffRouteId } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { PAIRED_CHECKS, TEAM_ASSESSMENTS_TOOL, checkAudience, isTeamCheck } from "./checks";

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
    if (r.pairId !== undefined && !PAIRED_CHECKS.has(r.instrumentId)) {
      const { pairId, ...rest } = r;
      void pairId;
      out.push(rest);
    } else {
      out.push(r);
    }
  }
  return out;
}

/** What `teamRoundProblem` reads of a round about to be written. */
export type TeamRoundDraft = Pick<AssessmentRound, "instrumentId" | "audience" | "date"> &
  Partial<Pick<AssessmentRound, "pairId">>;

/**
 * Why a round can't be written, in one plain sentence, or null. The page
 * and every write verb ask it first: a check that isn't the tool's, a team
 * check answered by one person or by another audience, a day that isn't
 * one or is after `today`, and a pair on a check that has none.
 */
export function teamRoundProblem(next: TeamRoundDraft, today: string): string | null {
  if (!isTeamCheck(next.instrumentId)) return "That isn't one of Team Assessments' checks.";
  const audience = checkAudience(next.instrumentId);
  if (next.audience === "self" && audience !== "self") {
    return "This check is answered by the team, not one person.";
  }
  if (next.audience !== audience) return "Stakeholder rounds belong to the stakeholders' set.";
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
