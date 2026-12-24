/**
 * The AI summary every assessment tool uses, zod-free (the task's schemas
 * are `summary-schema.ts`, which only the task defs import): its caps, the
 * input and output shapes, the input builder, the answer without AI, and
 * the stored summary an accepted answer becomes.
 *
 * The input holds scores only: each dimension's score, band, small next
 * step and change, the lowest and highest statements by id (the server
 * looks up their text), how many answered and what the round is compared
 * with. Never a round's name, subject, note, date, sprint, pair or summary,
 * and never a name: `ASSESSMENT_AI_SENDS` says exactly that.
 *
 * Pure, type imports aside only `next-tools.ts`: the tools' lite task
 * modules import this, so it stays off the vote room's protocol.
 */

import type { AssessmentAudience, AssessmentSummary } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isAssessmentNextTool, type AssessmentNextTool } from "./next-tools";
import type { RoundScore } from "./score";
import type { AssessmentInstrument } from "./types";

/** The summary task's caps (the schema and the fallback both hold to them). */
export const ASSESSMENT_SUMMARY_MAX = {
  dimensions: 12,
  items: 8,
  label: 60,
  band: 40,
  /** A band's place, and how many statements can hold a dimension back. */
  level: 9,
  heldBy: 4,
  next: 200,
  summaryOut: 600,
  focusOut: 3,
  focusText: 200,
  questionsOut: 3,
  questionText: 200,
  /** An instrument's, a dimension's or a statement's id. */
  id: 40,
  version: 999,
  responses: 999,
  /** Scale values, scores and means sit in −scaleAbs..scaleAbs; a change in twice that. */
  scaleAbs: 100,
} as const;

const MAX = ASSESSMENT_SUMMARY_MAX;

/** What a round is compared with: the round before, the stakeholders' round paired with it, or others' view. */
export const ASSESSMENT_SUMMARY_COMPARES = ["previous", "stakeholders", "others"] as const;
export type AssessmentSummaryCompare = (typeof ASSESSMENT_SUMMARY_COMPARES)[number];

/** Said instead of a summary when no dimension scores. */
export const ASSESSMENT_NOTHING_TO_READ = "Nothing in this round has enough answers to read.";

export interface AssessmentSummaryDimension {
  id: string;
  label: string;
  /** Rounded to 2 places; null when it didn't score. */
  score: number | null;
  /** The band's label. */
  band?: string;
  /** The band's place, the lowest 0, on a check whose bands need every statement: it orders the dimensions before the score. */
  level?: number;
  /** The statements, by id, that keep it out of a band its score reaches. */
  heldBy?: string[];
  /** The band's small thing to try. */
  next?: string;
  /** The band's tool. */
  toolId?: AssessmentNextTool;
  /** The change from the round compared with, rounded to 2 places. */
  delta?: number;
}

export interface AssessmentSummaryInput {
  instrumentId: string;
  version: number;
  audience: AssessmentAudience;
  responses: number;
  scale: { min: number; max: number };
  dimensions: AssessmentSummaryDimension[];
  /** The 4 lowest and 4 highest statements that show, by id; the server looks up their text. */
  items: { id: string; dimensionId: string; mean: number }[];
  /** Profile or ladder scoring's result, by dimension id. */
  leading?: string[];
  compare?: AssessmentSummaryCompare;
}

export interface AssessmentSummaryOutput {
  summary: string;
  focus: { dimensionId: string; text: string; toolId?: AssessmentNextTool }[];
  questions: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => String(round2(n));
const cut = (s: string, max: number) => cutText(s.trim(), max);

/**
 * The summary input for a scored round: scores only (see the module
 * comment). `previous` is the round compared with, scored the same way;
 * its changes go in as `delta`, and `compare` says what it is ("previous"
 * when only `previous` is given).
 */
export function assessmentSummaryInputFor(
  inst: Pick<AssessmentInstrument, "id">,
  score: RoundScore,
  opts: {
    audience: AssessmentAudience;
    previous?: RoundScore | null;
    compare?: AssessmentSummaryCompare;
  }
): AssessmentSummaryInput {
  const previous = opts.previous ?? null;
  const dimensions = score.dimensions.slice(0, MAX.dimensions).map((d) => {
    const before = previous?.dimensions.find((p) => p.id === d.id)?.score ?? null;
    const delta = d.score !== null && before !== null ? round2(d.score - before) : undefined;
    const band = d.band;
    const out: AssessmentSummaryDimension = {
      id: d.id,
      label: cut(d.label, MAX.label),
      score: d.score === null ? null : round2(d.score),
    };
    if (band?.label) out.band = cut(band.label, MAX.band);
    if (d.level !== undefined) out.level = d.level;
    if (d.heldBy) out.heldBy = d.heldBy.slice(0, MAX.heldBy);
    if (band?.next) out.next = cut(band.next, MAX.next);
    if (band?.toolId && isAssessmentNextTool(band.toolId)) out.toolId = band.toolId;
    if (delta !== undefined) out.delta = delta;
    return out;
  });
  const kept = new Set(dimensions.map((d) => d.id));
  const shown = score.items
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => item.mean !== null && kept.has(item.dimensionId))
    .sort((a, b) => (a.item.mean as number) - (b.item.mean as number) || a.i - b.i);
  const half = MAX.items / 2;
  const picked =
    shown.length <= MAX.items ? shown : [...shown.slice(0, half), ...shown.slice(-half)];
  const compare = opts.compare ?? (previous ? "previous" : undefined);
  return {
    instrumentId: inst.id,
    version: score.version,
    audience: opts.audience,
    responses: score.responses,
    scale: { min: score.range.min, max: score.range.max },
    dimensions,
    items: picked.map(({ item }) => ({
      id: item.id,
      dimensionId: item.dimensionId,
      mean: round2(item.mean as number),
    })),
    ...(score.leading.length > 0
      ? { leading: score.leading.filter((id) => kept.has(id)).slice(0, MAX.dimensions) }
      : {}),
    ...(compare ? { compare } : {}),
  };
}

const AUDIENCES: readonly string[] = ["team", "stakeholders", "self", "others"];

const isNum = (v: unknown, abs: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= abs;
const isText = (v: unknown, max: number, required = true): boolean =>
  v === undefined
    ? !required
    : typeof v === "string" && v.length <= max && (!required || v.trim().length > 0);

/**
 * Why `i` is outside the summary input's caps, in one sentence, or null.
 * The schema checks the same caps; the fallback runs this so it throws on
 * an input the schema would refuse rather than answer with one.
 */
export function summaryInputProblem(i: unknown): string | null {
  if (!i || typeof i !== "object") return "There is no round to summarise.";
  const x = i as Partial<AssessmentSummaryInput>;
  if (!isText(x.instrumentId, MAX.id)) return "The check's id is missing.";
  if (
    !Number.isInteger(x.version) ||
    (x.version as number) < 1 ||
    (x.version as number) > MAX.version
  ) {
    return "The check's version is missing.";
  }
  if (!AUDIENCES.includes(x.audience as string)) return "Who answered is missing.";
  if (
    !Number.isInteger(x.responses) ||
    (x.responses as number) < 1 ||
    (x.responses as number) > MAX.responses
  ) {
    return "How many answered is missing.";
  }
  const s = x.scale;
  if (!s || !isNum(s.min, MAX.scaleAbs) || !isNum(s.max, MAX.scaleAbs) || !(s.min < s.max)) {
    return "The scale is missing.";
  }
  const dims = x.dimensions;
  if (!Array.isArray(dims) || dims.length < 1 || dims.length > MAX.dimensions) {
    return `A summary reads 1 to ${MAX.dimensions} dimensions.`;
  }
  const ids = new Set<string>();
  for (const d of dims) {
    if (!d || !isText(d.id, MAX.id) || ids.has(d.id)) return "Each dimension needs its own id.";
    ids.add(d.id);
    if (!isText(d.label, MAX.label)) return "Each dimension needs a label.";
    if (
      d.score !== null &&
      !(isNum(d.score, MAX.scaleAbs) && d.score >= s.min && d.score <= s.max)
    ) {
      return "A dimension's score is off the scale.";
    }
    if (!isText(d.band, MAX.band, false) || !isText(d.next, MAX.next, false)) {
      return "A dimension's band is too long.";
    }
    if (
      d.level !== undefined &&
      !(Number.isInteger(d.level) && d.level >= 0 && d.level <= MAX.level)
    ) {
      return "A dimension's band has no place.";
    }
    if (
      d.heldBy !== undefined &&
      !(
        Array.isArray(d.heldBy) &&
        d.heldBy.length <= MAX.heldBy &&
        d.heldBy.every((id) => isText(id, MAX.id))
      )
    ) {
      return "A dimension's weakest statement is malformed.";
    }
    if (d.toolId !== undefined && !isAssessmentNextTool(d.toolId))
      return "A dimension names an unknown tool.";
    if (d.delta !== undefined && !isNum(d.delta, 2 * MAX.scaleAbs))
      return "A dimension's change is off the scale.";
  }
  if (!dims.some((d) => d.score !== null)) return ASSESSMENT_NOTHING_TO_READ;
  if (!Array.isArray(x.items) || x.items.length > MAX.items) {
    return `A summary reads at most ${MAX.items} statements.`;
  }
  for (const it of x.items) {
    if (
      !it ||
      !isText(it.id, MAX.id) ||
      !ids.has(it.dimensionId) ||
      !isNum(it.mean, MAX.scaleAbs)
    ) {
      return "A statement is malformed.";
    }
  }
  if (x.leading !== undefined) {
    if (!Array.isArray(x.leading) || x.leading.length > MAX.dimensions)
      return "The result is malformed.";
    if (!x.leading.every((id) => ids.has(id))) return "The result names an unknown dimension.";
  }
  if (
    x.compare !== undefined &&
    !(ASSESSMENT_SUMMARY_COMPARES as readonly string[]).includes(x.compare)
  ) {
    return "What the round is compared with is unknown.";
  }
  return null;
}

const COMPARED_WITH: Record<AssessmentSummaryCompare, string> = {
  previous: "the round before",
  stakeholders: "the stakeholders' round",
  others: "the other view",
};

/**
 * The summary without AI: one sentence on the strongest and the lowest
 * dimension with their scores and bands (and the biggest change, when
 * compared); a focus line for up to 3 of the lowest dimensions, from their
 * band's small next step and tool; and questions from a fixed set of our
 * own sentences. Where bands need every statement the band decides which is
 * lowest, then the score: a zone averaging 3.53 that one skill keeps from
 * "Usual" isn't the strongest. Throws on an input outside its caps, or one
 * where nothing scores (ASSESSMENT_NOTHING_TO_READ).
 */
export function assessmentSummaryFallback(i: AssessmentSummaryInput): AssessmentSummaryOutput {
  const problem = summaryInputProblem(i);
  if (problem) throw new Error(problem);
  const of = `of ${fmt(i.scale.max)}`;
  const scored = i.dimensions.map((d, at) => ({ d, at })).filter(({ d }) => d.score !== null);
  const desc = (d: AssessmentSummaryDimension) =>
    `${d.label} at ${fmt(d.score as number)} ${of}${d.band ? ` (${d.band})` : ""}`;
  const heldText = ({ heldBy = [] }: AssessmentSummaryDimension) =>
    heldBy.length === 0
      ? ""
      : `, held back by its ${heldBy.length === 1 ? "weakest statement" : `${heldBy.length} weakest statements`}`;
  const rise = (a: AssessmentSummaryDimension, b: AssessmentSummaryDimension) =>
    (a.level ?? 0) - (b.level ?? 0) || (a.score as number) - (b.score as number);
  const high = [...scored].sort((a, b) => rise(b.d, a.d) || a.at - b.at);
  const low = [...scored].sort((a, b) => rise(a.d, b.d) || a.at - b.at);

  const sentences: string[] = [];
  if (scored.length === 1) {
    sentences.push(`${desc(scored[0].d)} is the only area with enough answers to read.`);
  } else {
    sentences.push(
      `The strongest area is ${desc(high[0].d)}; the lowest is ${desc(low[0].d)}${heldText(low[0].d)}.`
    );
  }
  const moved = scored
    .filter(({ d }) => typeof d.delta === "number" && round2(d.delta) !== 0)
    .sort(
      (a, b) => Math.abs(b.d.delta as number) - Math.abs(a.d.delta as number) || a.at - b.at
    )[0];
  if (moved && i.compare) {
    const delta = moved.d.delta as number;
    sentences.push(
      `The biggest change from ${COMPARED_WITH[i.compare]} is in ${moved.d.label}: ${delta > 0 ? "up" : "down"} ${fmt(Math.abs(delta))}.`
    );
  }

  const count = scored.length === 1 ? 1 : Math.min(MAX.focusOut, scored.length - 1);
  const lowest = low.slice(0, count).map(({ d }) => d);
  const focus = lowest.map((d) => ({
    dimensionId: d.id,
    text: cut(
      d.next ?? `Talk about one small step that would make ${d.label} better.`,
      MAX.focusText
    ),
    ...(d.toolId ? { toolId: d.toolId } : {}),
  }));
  const questions = lowest.map((d) =>
    cut(`What would make ${d.label} one step better next sprint?`, MAX.questionText)
  );
  if (questions.length < MAX.questionsOut && scored.length > 1) {
    questions.push(
      cut(
        `What keeps ${high[0].d.label} going well, and could it help elsewhere?`,
        MAX.questionText
      )
    );
  }
  return {
    summary: cut(sentences.join(" "), MAX.summaryOut),
    focus,
    questions: questions.slice(0, MAX.questionsOut),
  };
}

/**
 * An answer (from AI or the fallback) as the summary a round stores once
 * accepted: text cut to its caps; focus lines only for the input's
 * dimensions, one each, with a tool only from ASSESSMENT_NEXT_TOOLS; blank
 * lines dropped.
 */
export function assessmentSummaryOf(
  input: Pick<AssessmentSummaryInput, "dimensions">,
  output: AssessmentSummaryOutput,
  meta: { source: AssessmentSummary["source"]; at: string }
): AssessmentSummary {
  const dims = new Set(input.dimensions.map((d) => d.id));
  const seen = new Set<string>();
  const focus: AssessmentSummary["focus"] = [];
  for (const f of output.focus ?? []) {
    if (focus.length >= MAX.focusOut) break;
    const text = cut(f?.text ?? "", MAX.focusText);
    if (!dims.has(f?.dimensionId) || seen.has(f.dimensionId) || !text) continue;
    seen.add(f.dimensionId);
    focus.push({
      dimensionId: f.dimensionId,
      text,
      ...(f.toolId && isAssessmentNextTool(f.toolId) ? { toolId: f.toolId } : {}),
    });
  }
  const questions = (output.questions ?? [])
    .map((q) => cut(typeof q === "string" ? q : "", MAX.questionText))
    .filter(Boolean)
    .slice(0, MAX.questionsOut);
  return {
    text: cut(output.summary ?? "", MAX.summaryOut),
    focus,
    ...(questions.length > 0 ? { questions } : {}),
    source: meta.source,
    at: meta.at,
  };
}

/**
 * A realistic input (the `_sample` check, six people, against the round
 * before): the task defs' `sample`, for the contract test, the golden tests
 * and the probe.
 */
export const ASSESSMENT_SUMMARY_SAMPLE: AssessmentSummaryInput = {
  instrumentId: "_sample",
  version: 2,
  audience: "team",
  responses: 6,
  scale: { min: 1, max: 5 },
  dimensions: [
    {
      id: "focus",
      label: "Shared focus",
      score: 2.42,
      band: "Scattered",
      next: "Agree one Sprint Goal and say no to one piece of side work.",
      toolId: "sprint-goal",
      delta: -0.5,
    },
    { id: "help", label: "Helping each other", score: 4.17, band: "Strong", delta: 0.33 },
    {
      id: "pace",
      label: "Steady pace",
      score: 3.25,
      band: "Mixed",
      next: "Ask what lies behind the spread at the next retro.",
      toolId: "retro",
      delta: 0,
    },
  ],
  items: [
    { id: "focus-split", dimensionId: "focus", mean: 2.17 },
    { id: "focus-goal", dimensionId: "focus", mean: 2.67 },
    { id: "pace-rush", dimensionId: "pace", mean: 2.83 },
    { id: "pace-steady", dimensionId: "pace", mean: 3.67 },
    { id: "help-offer", dimensionId: "help", mean: 4 },
    { id: "help-ask", dimensionId: "help", mean: 4.33 },
  ],
  compare: "previous",
};
