/**
 * Stored assessment rounds (`AssessmentRound`, one collection for every
 * tool on the engine, filtered by `toolId`): the reader every page, verb
 * and next step goes through, the floor it applies, and the drafts a run
 * panel hands a tool to save.
 *
 * The reader floors every non-self row at its effective minimum: the most
 * of the row's own minN, the instrument's, MIN_SAMPLE.anonymous and the
 * tool's vote-room floor (5 for Feedback Studio). A row with fewer
 * responses is dropped, and a kept row carries that minimum, so an imported
 * or agent-written row can never show one person's answers, and no tool
 * needs a thin-count guard of its own.
 *
 * Pure and server-safe. It reads the catalog's metas, never an instrument.
 */

import { nanoid } from "nanoid";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import {
  isScaleRoomTool,
  voteMinNFloor,
  type ScaleRoomTool,
} from "@/lib/realtime/vote-room/protocol";
import {
  ASSESSMENT_AUDIENCES,
  ASSESSMENT_SOURCES,
  ASSESSMENT_TOOL_IDS,
  HANDOFF_ROUTE_IDS,
  type AssessmentAudience,
  type AssessmentFocus,
  type AssessmentRound,
  type AssessmentSummary,
  type AssessmentToolId,
  type HandoffLink,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { instrumentMeta } from "./catalog";
import { countsFromVoteResult, countsTotal, withheldBelow, type AssessmentCounts } from "./counts";
import { isAssessmentNextTool } from "./next-tools";
import {
  ASSESSMENT_LIMITS,
  ASSESSMENT_ROUND_MAX as MAX,
  type AssessmentInstrument,
  type InstrumentMeta,
} from "./types";

/** What a run panel hands a tool's `onSave`: the tool adds name, date, pairId, sprintId (and subject). */
export type AssessmentRoundDraft = Pick<
  AssessmentRound,
  "instrumentId" | "version" | "audience" | "source" | "responses" | "minN" | "counts"
>;

/**
 * What a run panel hands `onSave` beside the draft: `subjectKey`, the tool's
 * own key for who or what the round is about (Feedback Studio's ask), as it
 * was when the round started. Add pairId, subject and name from it, never
 * from whatever the tool shows by the time the round is saved.
 */
export interface AssessmentSaveMeta {
  subjectKey?: string;
}

export const ASSESSMENT_ROUND_ID_PREFIX = "asmt_";

/** A new round's id: "asmt_" + nanoid(8). */
export function newAssessmentRoundId(): string {
  return `${ASSESSMENT_ROUND_ID_PREFIX}${nanoid(8)}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A trimmed, cut string, or undefined when there is none. */
function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = cutText(v.trim(), max);
  return t.length > 0 ? t : undefined;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDay(day: unknown): day is string {
  if (typeof day !== "string" || !DAY_RE.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Why `day` can't date a round, or null: not a real day, or after `today`. */
export function roundDateProblem(day: string | null | undefined, today: string): string | null {
  if (!isRealDay(day)) return "Pick a day.";
  if (day > today) return "A round can't be dated in the future.";
  return null;
}

/**
 * The name a round gets when none is typed: "Round 3", counting the tool's
 * rounds of that check, and never one a round has after another was deleted.
 */
export function defaultRoundName(
  rounds: readonly unknown[] | null | undefined,
  toolId: AssessmentToolId,
  instrumentId: string
): string {
  const names = (Array.isArray(rounds) ? rounds : [])
    .filter((r) => isRecord(r) && r.toolId === toolId && r.instrumentId === instrumentId)
    .map((r: Record<string, unknown>) => r.name);
  let n = names.length + 1;
  while (names.includes(`Round ${n}`)) n += 1;
  return `Round ${n}`;
}

function readLinks(v: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: HandoffLink[] = [];
  for (const l of v) {
    if (out.length >= MAX.links) break;
    if (!isRecord(l)) continue;
    if (!(HANDOFF_ROUTE_IDS as readonly unknown[]).includes(l.route)) continue;
    const targetId = str(l.targetId, MAX.id);
    if (!targetId || typeof l.at !== "string") continue;
    out.push({ route: l.route as HandoffLink["route"], targetId, at: l.at });
  }
  return out.length > 0 ? out : undefined;
}

const within = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** A stored summary, or undefined when it breaks any of its caps (it is dropped whole). */
function readSummary(v: unknown): AssessmentSummary | undefined {
  if (!isRecord(v)) return undefined;
  if (!within(v.text, MAX.summaryText)) return undefined;
  if (v.source !== "ai" && v.source !== "fallback") return undefined;
  if (typeof v.at !== "string") return undefined;
  if (!Array.isArray(v.focus) || v.focus.length > MAX.focus) return undefined;
  const focus: AssessmentFocus[] = [];
  for (const f of v.focus) {
    if (!isRecord(f)) return undefined;
    if (!within(f.dimensionId, MAX.focusDimensionId) || !within(f.text, MAX.focusText)) {
      return undefined;
    }
    if (f.toolId !== undefined && !isAssessmentNextTool(f.toolId)) return undefined;
    const sentTo = readLinks(f.sentTo);
    focus.push({
      dimensionId: f.dimensionId,
      text: f.text,
      ...(f.toolId !== undefined ? { toolId: f.toolId as string } : {}),
      ...(sentTo ? { sentTo } : {}),
    });
  }
  let questions: string[] | undefined;
  if (v.questions !== undefined) {
    if (!Array.isArray(v.questions) || v.questions.length > MAX.questions) return undefined;
    if (!v.questions.every((q) => within(q, MAX.questionText))) return undefined;
    questions = [...(v.questions as string[])];
  }
  return {
    text: v.text,
    focus,
    ...(questions && questions.length > 0 ? { questions } : {}),
    source: v.source,
    at: v.at,
  };
}

/** Counts trimmed to the meta's current and retired items and its points; bad numbers → 0. */
function readCounts(v: unknown, meta: InstrumentMeta, responses: number): AssessmentCounts {
  const out: AssessmentCounts = {};
  if (!isRecord(v)) return out;
  const known = new Set([...meta.itemIds, ...meta.retiredItemIds]);
  for (const [id, row] of Object.entries(v)) {
    if (!known.has(id) || !Array.isArray(row)) continue;
    const clean = Array.from({ length: meta.points }, (_, i) => {
      const n = row[i];
      return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0;
    });
    // More answers than people can't be real: the statement is dropped.
    if (countsTotal(clean) > responses) continue;
    out[id] = clean;
  }
  return out;
}

/**
 * Any stored or imported row as a round, or null when it can't be one:
 * unknown fields dropped and caps cut; counts trimmed to the instrument's
 * statements (current and retired) and points, bad numbers read as 0, and a
 * statement with more answers than people dropped; a summary that breaks
 * its caps dropped; `subject` kept on Team Types' rounds only. Null for an
 * unknown tool, instrument, audience or source, a version newer than the
 * catalog's, a date that isn't a day, responses outside 1–999, or a self
 * round that isn't exactly one person's (or one person's that isn't self).
 */
export function readAssessmentRound(raw: unknown): AssessmentRound | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id, MAX.id);
  if (!id) return null;
  if (!(ASSESSMENT_TOOL_IDS as readonly unknown[]).includes(raw.toolId)) return null;
  const toolId = raw.toolId as AssessmentToolId;
  const meta = instrumentMeta(typeof raw.instrumentId === "string" ? raw.instrumentId : null);
  if (!meta) return null;
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return null;
  if (version > meta.version) return null;
  if (!isRealDay(raw.date)) return null;
  if (!(ASSESSMENT_AUDIENCES as readonly unknown[]).includes(raw.audience)) return null;
  if (!(ASSESSMENT_SOURCES as readonly unknown[]).includes(raw.source)) return null;
  const audience = raw.audience as AssessmentAudience;
  const source = raw.source as AssessmentRound["source"];
  const responses = raw.responses;
  if (
    typeof responses !== "number" ||
    !Number.isInteger(responses) ||
    responses < 1 ||
    responses > ASSESSMENT_LIMITS.maxResponses
  ) {
    return null;
  }
  const self = audience === "self";
  if (self !== (responses === 1 && source === "self")) return null;
  const minN =
    typeof raw.minN === "number" && Number.isInteger(raw.minN) && raw.minN >= 1
      ? raw.minN
      : self
        ? 1
        : meta.minResponses;

  const subject = toolId === "team-topologies" ? str(raw.subject, MAX.subject) : undefined;
  const pairId = str(raw.pairId, MAX.pairId);
  const sprintId = str(raw.sprintId, MAX.sprintId);
  const summary = readSummary(raw.summary);
  const note = str(raw.note, MAX.note);
  const sentTo = readLinks(raw.sentTo);
  return {
    id,
    toolId,
    instrumentId: meta.id,
    version,
    name: str(raw.name, MAX.name) ?? "",
    date: raw.date,
    audience,
    ...(subject ? { subject } : {}),
    ...(pairId ? { pairId } : {}),
    ...(sprintId ? { sprintId } : {}),
    source,
    responses,
    minN: self ? 1 : minN,
    counts: readCounts(raw.counts, meta, responses),
    ...(summary ? { summary } : {}),
    ...(note ? { note } : {}),
    ...(sentTo ? { sentTo } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/**
 * The fewest answers a row must have to be read: 1 for a self row (a self
 * instrument's, or a round with `audience` "self"), else the most of the
 * row's own minN, the instrument's, MIN_SAMPLE.anonymous and, for a tool
 * that runs scale rooms, its vote-room floor (`voteMinNFloor`).
 */
export function effectiveMinN(
  meta: InstrumentMeta,
  toolId: AssessmentToolId,
  rowMinN: number,
  audience?: AssessmentAudience
): number {
  if (meta.respondent === "self" || audience === "self") return 1;
  const own = Number.isInteger(rowMinN) && rowMinN > 0 ? rowMinN : 0;
  return Math.max(
    own,
    meta.minResponses,
    MIN_SAMPLE.anonymous,
    isScaleRoomTool(toolId) ? voteMinNFloor(toolId) : 0
  );
}

/**
 * A tool's rounds, read through `readAssessmentRound`, oldest first (by
 * date, then when they were saved): only `toolId`'s, and `instrumentId`'s
 * and `audience`'s when given. A non-self row with fewer responses than its
 * `effectiveMinN` is dropped, and a kept one carries that minN. A row whose
 * audience breaks its instrument's respondent rule (a self check's row that
 * isn't "self") is dropped.
 */
export function roundsFor(
  rounds: readonly unknown[] | null | undefined,
  toolId: AssessmentToolId,
  instrumentId?: string,
  audience?: AssessmentAudience
): AssessmentRound[] {
  const out: { r: AssessmentRound; i: number }[] = [];
  (Array.isArray(rounds) ? rounds : []).forEach((raw, i) => {
    const r = readAssessmentRound(raw);
    if (!r || r.toolId !== toolId) return;
    if (instrumentId !== undefined && r.instrumentId !== instrumentId) return;
    if (audience !== undefined && r.audience !== audience) return;
    const meta = instrumentMeta(r.instrumentId) as InstrumentMeta;
    if (meta.respondent === "self" && r.audience !== "self") return;
    if (r.audience !== "self") {
      const floor = effectiveMinN(meta, toolId, r.minN, r.audience);
      if (r.responses < floor) return;
      r.minN = floor;
    }
    out.push({ r, i });
  });
  return out
    .sort((a, b) =>
      a.r.date === b.r.date
        ? a.r.createdAt.localeCompare(b.r.createdAt) || a.i - b.i
        : a.r.date < b.r.date
          ? -1
          : 1
    )
    .map(({ r }) => r);
}

/**
 * The fewest answers a round of `inst` needs before anything shows: 1 for
 * a self check; else the instrument's own, at least the vote room's floor
 * for `tool` (5 for Feedback Studio), or MIN_SAMPLE.anonymous without one.
 */
export function minNFor(
  inst: Pick<AssessmentInstrument, "respondent" | "minResponses">,
  tool?: ScaleRoomTool
): number {
  if (inst.respondent === "self") return 1;
  return Math.max(inst.minResponses, tool ? voteMinNFloor(tool) : MIN_SAMPLE.anonymous);
}

/**
 * A closed vote round (live, or counts typed in) as a round to save, or
 * null when it isn't this instrument's questionnaire (another check or
 * version) or nobody answered. Its minN is at least `minNFor(inst, tool)`,
 * and statements below it are left out.
 */
export function draftFromVoteResult(
  inst: AssessmentInstrument,
  r: VoteRoundResult,
  audience: AssessmentAudience
): AssessmentRoundDraft | null {
  const counts = countsFromVoteResult(inst, inst.scale, r);
  if (!counts || !(r.ballots >= 1)) return null;
  const minN = Math.max(r.minN, minNFor(inst, isScaleRoomTool(r.tool) ? r.tool : undefined));
  return {
    instrumentId: inst.id,
    version: inst.version,
    audience,
    source: r.source === "live" ? "room" : "count",
    responses: r.ballots,
    minN,
    counts: withheldBelow(counts, minN),
  };
}
