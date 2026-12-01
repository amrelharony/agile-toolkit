/**
 * Scrum Master Growth's own records: the Scrum audit (`SmAudit`) and the
 * growth plan (`SmGrowthStep`). Its checks are the assessment engine's
 * rounds (`roundsFor(rounds, "sm-growth", "sm-competency", "self")`), so
 * nothing here reads or scores them.
 *
 * Every reader of the two collections goes through `readAudits` and
 * `readSteps` (the page, Amr's verbs, the next steps), so an old, imported
 * or hand-edited row can't break a screen. The audit's lines and the
 * check's areas are content modules loaded on first use, so this module
 * imports them as types only: a reader that has the audit's content drops
 * the lines it doesn't know.
 *
 * Pure and server-safe: no React, no store, no zod, no "use client" module.
 */

import { nanoid } from "nanoid";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  SM_AUDIT_ANSWERS,
  SM_GROWTH_STEP_STATUSES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type HandoffRouteId,
  type SmAudit,
  type SmAuditAnswer,
  type SmAuditLine,
  type SmGrowthEvidence,
  type SmGrowthStep,
  type SmGrowthStepStatus,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import type { SmAuditItem } from "./audit";

/** The tool's id, as every send's `sourceRef` names it. */
export const SM_GROWTH_TOOL = "sm-growth";

/** The tool's one check. */
export const SM_COMPETENCY_ID = "sm-competency";

/** The routes an audit line may take: a retro action, or a topic for the retro. */
export const SM_AUDIT_ROUTES: readonly HandoffRouteId[] = ["retro-action", "retro-topic"];

/** A step's text and why (TOOL_TEXT_MAX.short). */
export const SM_STEP_TEXT_MAX = TOOL_TEXT_MAX.short;
/** One piece of evidence (TOOL_TEXT_MAX.capture). */
export const SM_EVIDENCE_TEXT_MAX = TOOL_TEXT_MAX.capture;
/** An audit's note (TOOL_TEXT_MAX.capture). */
export const SM_AUDIT_NOTE_MAX = TOOL_TEXT_MAX.capture;
/** The most steps a plan keeps open, to do or doing (TOOL_LIST_MAX.growthOpenSteps). */
export const SM_OPEN_STEPS_MAX = TOOL_LIST_MAX.growthOpenSteps;
/** The most evidence a step keeps (TOOL_LIST_MAX.growthEvidence). */
export const SM_EVIDENCE_MAX = TOOL_LIST_MAX.growthEvidence;

/** Said when one more open step would pass the cap. */
export const GROWTH_PLAN_FULL = "Finish or drop a step first.";
/** Said beside an example audit's sends. */
export const EXAMPLE_LINES_NOT_SENT = "Example lines can't be sent.";

/** An audit line's or a growth area's id (the CRUD's rule). */
const SM_ITEM_ID_RE = /^[a-z][a-z0-9-]{0,23}$/;
const ID_MAX = 64;

/** How each audit answer reads. */
export const SM_ANSWER_LABELS: Readonly<Record<SmAuditAnswer, string>> = {
  yes: "Yes",
  partly: "Partly",
  no: "No",
  "not-sure": "Not sure",
};

/** How each step status reads, as the plan's groups are headed. */
export const SM_STATUS_LABELS: Readonly<Record<SmGrowthStepStatus, string>> = {
  todo: "To do",
  doing: "Doing",
  done: "Done",
  dropped: "Dropped",
};

/** What the audit's content module holds, as the readers and the score need it. */
export interface SmAuditContent {
  version: number;
  sections: readonly { id: string; label: string }[];
  items: readonly SmAuditItem[];
}

/** The loaded audit module as `SmAuditContent`. */
export function auditContentOf(m: typeof import("./audit")): SmAuditContent {
  return { version: m.SM_AUDIT_VERSION, sections: m.SM_AUDIT_SECTIONS, items: m.SM_AUDIT_ITEMS };
}

/** A new audit's id: "saud_" + nanoid(8). */
export function newAuditId(): string {
  return `saud_${nanoid(8)}`;
}

/** A new step's id: "gstep_" + nanoid(8). */
export function newStepId(): string {
  return `gstep_${nanoid(8)}`;
}

/** A new piece of evidence's id: "gev_" + nanoid(8). */
export function newEvidenceId(): string {
  return `gev_${nanoid(8)}`;
}

/** A line's text for comparing: case and spaces don't count (lib/sectioned/model.ts `lineKey`, copied). */
export function lineKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/* ── Days ───────────────────────────────────────────────────────────── */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Whether `day` is a real calendar day, YYYY-MM-DD. */
export function isRealDay(day: unknown): day is string {
  if (typeof day !== "string" || !DAY_RE.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** `day` moved by `n` days (read in UTC, so it never shifts). */
export function addDays(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(t.getTime())) return day;
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** "3 Dec 2026": British, read in UTC so a day never shifts. */
export function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Each audit's name, by id: its day ("1 Dec 2026"), numbered in the order
 * saved when another audit shares that day ("1 Dec 2026 (1)", "1 Dec 2026
 * (2)"), so the picker and the delete toast tell them apart. `audits` are
 * oldest first, as `readAudits` gives them.
 */
export function auditNames(audits: readonly Pick<SmAudit, "id" | "day">[]): Map<string, string> {
  const onDay = new Map<string, number>();
  for (const a of audits) onDay.set(a.day, (onDay.get(a.day) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names = new Map<string, string>();
  for (const a of audits) {
    const n = (seen.get(a.day) ?? 0) + 1;
    seen.set(a.day, n);
    names.set(a.id, (onDay.get(a.day) ?? 0) > 1 ? `${dayText(a.day)} (${n})` : dayText(a.day));
  }
  return names;
}

/** Why `day` can't date an audit, a check or evidence, or null: not a day, or after `today`. */
export function pastDayProblem(day: string | null | undefined, today: string): string | null {
  if (!isRealDay(day)) return "Pick a day.";
  if (today && day > today) return "Pick today or a day before it.";
  return null;
}

/* ── Readers ────────────────────────────────────────────────────────── */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * `rows` without the example's, so a new check's name ("Round N") counts
 * only the person's own checks: never "Round 3" because the example is
 * loaded, and never kept once it is cleared.
 */
export function withoutExamples<T>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter((r) => !(isRecord(r) && isExampleId(r.id as string | undefined)));
}

/** A trimmed, cut string, or undefined when there is none. */
function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = cutText(v.trim(), max);
  return t.length > 0 ? t : undefined;
}

const stamp = (v: unknown) => (typeof v === "string" ? v : "");

/** Hand-off links on `routes` only, well formed, one per route (the first kept). */
function readLinks(v: unknown, routes: readonly HandoffRouteId[]): HandoffLink[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: HandoffLink[] = [];
  for (const l of v) {
    if (!isRecord(l) || !routes.includes(l.route as HandoffRouteId)) continue;
    if (out.some((x) => x.route === l.route)) continue;
    const targetId = str(l.targetId, ID_MAX);
    if (!targetId || typeof l.at !== "string") continue;
    out.push({ route: l.route as HandoffRouteId, targetId, at: l.at });
  }
  return out.length > 0 ? out : undefined;
}

const byDayThenStamp = <T extends { day: string; createdAt: string }>(
  a: { r: T; i: number },
  b: { r: T; i: number }
) =>
  a.r.day === b.r.day
    ? a.r.createdAt.localeCompare(b.r.createdAt) || a.i - b.i
    : a.r.day < b.r.day
      ? -1
      : 1;

/**
 * Every stored audit, oldest first (by day, then when it was saved), as the
 * page and Amr read them: a row without an id or a real day dropped, a
 * repeated id kept once; each line's answer one of the four, one line per
 * item id (the first kept), links only on the two retro routes; caps cut.
 * With the content loaded, a line whose item it doesn't know is dropped too.
 */
export function readAudits(raw: unknown, content?: SmAuditContent | null): SmAudit[] {
  const known = content ? new Set(content.items.map((i) => i.id)) : null;
  const seen = new Set<string>();
  const out: { r: SmAudit; i: number }[] = [];
  (Array.isArray(raw) ? raw : []).forEach((row, i) => {
    if (!isRecord(row)) return;
    const id = str(row.id, ID_MAX);
    if (!id || seen.has(id) || !isRealDay(row.day)) return;
    const lines: SmAuditLine[] = [];
    for (const l of Array.isArray(row.lines) ? row.lines : []) {
      if (lines.length >= TOOL_LIST_MAX.smAuditLines) break;
      if (!isRecord(l) || typeof l.itemId !== "string" || !SM_ITEM_ID_RE.test(l.itemId)) continue;
      if (!(SM_AUDIT_ANSWERS as readonly unknown[]).includes(l.answer)) continue;
      if (known && !known.has(l.itemId)) continue;
      if (lines.some((x) => x.itemId === l.itemId)) continue;
      const sentTo = readLinks(l.sentTo, SM_AUDIT_ROUTES);
      lines.push({
        itemId: l.itemId,
        answer: l.answer as SmAuditAnswer,
        ...(sentTo ? { sentTo } : {}),
      });
    }
    seen.add(id);
    const version =
      typeof row.version === "number" && Number.isInteger(row.version) && row.version >= 1
        ? row.version
        : 1;
    const note = str(row.note, SM_AUDIT_NOTE_MAX);
    out.push({
      r: {
        id,
        version,
        day: row.day,
        lines,
        ...(note ? { note } : {}),
        createdAt: stamp(row.createdAt),
        updatedAt: stamp(row.updatedAt),
      },
      i,
    });
  });
  return out.sort(byDayThenStamp).map(({ r }) => r);
}

const SOURCES: readonly SmGrowthStep["source"][] = ["own", "idea", "ai", "fallback"];

/**
 * Every stored step, in the order stored: a row without an id, an area id
 * or any text dropped, a repeated id kept once; an unknown status read as
 * "todo" and an unknown source as "own"; a due or done day that isn't a
 * real day left out; evidence well formed, at most SM_EVIDENCE_MAX of at
 * most SM_EVIDENCE_TEXT_MAX each; caps cut.
 */
export function readSteps(raw: unknown): SmGrowthStep[] {
  const seen = new Set<string>();
  const out: SmGrowthStep[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    if (!isRecord(row)) continue;
    const id = str(row.id, ID_MAX);
    const text = str(row.text, SM_STEP_TEXT_MAX);
    if (!id || seen.has(id) || !text) continue;
    if (typeof row.area !== "string" || !SM_ITEM_ID_RE.test(row.area)) continue;
    seen.add(id);
    const status = (SM_GROWTH_STEP_STATUSES as readonly unknown[]).includes(row.status)
      ? (row.status as SmGrowthStepStatus)
      : "todo";
    const source = SOURCES.includes(row.source as SmGrowthStep["source"])
      ? (row.source as SmGrowthStep["source"])
      : "own";
    const why = str(row.why, SM_STEP_TEXT_MAX);
    const roundId = str(row.roundId, ID_MAX);
    const evidence: SmGrowthEvidence[] = [];
    for (const e of Array.isArray(row.evidence) ? row.evidence : []) {
      if (evidence.length >= SM_EVIDENCE_MAX) break;
      if (!isRecord(e) || !isRealDay(e.day)) continue;
      const eid = str(e.id, ID_MAX);
      const etext = str(e.text, SM_EVIDENCE_TEXT_MAX);
      if (!eid || !etext || evidence.some((x) => x.id === eid)) continue;
      evidence.push({ id: eid, day: e.day, text: etext });
    }
    out.push({
      id,
      area: row.area,
      text,
      ...(why ? { why } : {}),
      source,
      status,
      ...(isRealDay(row.due) ? { due: row.due } : {}),
      ...(isRealDay(row.doneAt) ? { doneAt: row.doneAt } : {}),
      ...(roundId ? { roundId } : {}),
      ...(evidence.length > 0 ? { evidence } : {}),
      createdAt: stamp(row.createdAt),
      updatedAt: stamp(row.updatedAt),
    });
  }
  return out;
}

/* ── The audit's score ─────────────────────────────────────────────── */

/** One section of an audit, scored. */
export interface AuditSectionScore {
  id: string;
  label: string;
  /** Lines in the section the content has. */
  lines: number;
  yes: number;
  partly: number;
  no: number;
  notSure: number;
  /** Points over points possible, whole per cent; null when every answered line is "Not sure" (or none is answered). */
  pct: number | null;
  /** Points (Yes 2, Partly 1) and the most they could be. */
  points: number;
  possible: number;
}

/** An audit, scored section by section. */
export interface AuditScore {
  sections: AuditSectionScore[];
  /** The whole audit's per cent, or null. */
  pct: number | null;
  notSure: number;
  /** The No and Partly lines, in the content's order. */
  open: { item: SmAuditItem; line: SmAuditLine }[];
  /** The Not sure lines, in the content's order. */
  unsure: { item: SmAuditItem; line: SmAuditLine }[];
}

const POINTS: Readonly<Record<SmAuditAnswer, number | null>> = {
  yes: 2,
  partly: 1,
  no: 0,
  "not-sure": null,
};

const pctOf = (points: number, possible: number) =>
  possible > 0 ? Math.round((points / possible) * 100) : null;

/**
 * An audit's score: Yes 2, Partly 1, No 0 points; "Not sure" counts in
 * neither the points nor the points possible, and is counted per section.
 * A section's score is its points over the points possible on its answered
 * lines, or null when every one is "Not sure". Lines the content doesn't
 * know are left out.
 */
export function auditScore(audit: SmAudit, content: SmAuditContent): AuditScore {
  const answers = new Map(audit.lines.map((l) => [l.itemId, l]));
  let points = 0;
  let possible = 0;
  let notSure = 0;
  const open: AuditScore["open"] = [];
  const unsure: AuditScore["unsure"] = [];
  const sections = content.sections.map((s) => {
    const sec: AuditSectionScore = {
      id: s.id,
      label: s.label,
      lines: 0,
      yes: 0,
      partly: 0,
      no: 0,
      notSure: 0,
      pct: null,
      points: 0,
      possible: 0,
    };
    for (const item of content.items) {
      if (item.section !== s.id) continue;
      sec.lines += 1;
      const line = answers.get(item.id);
      if (!line) continue;
      if (line.answer === "yes") sec.yes += 1;
      else if (line.answer === "partly") sec.partly += 1;
      else if (line.answer === "no") sec.no += 1;
      else sec.notSure += 1;
      const p = POINTS[line.answer];
      if (p === null) {
        unsure.push({ item, line });
        continue;
      }
      sec.points += p;
      sec.possible += 2;
      if (line.answer !== "yes") open.push({ item, line });
    }
    sec.pct = pctOf(sec.points, sec.possible);
    points += sec.points;
    possible += sec.possible;
    notSure += sec.notSure;
    return sec;
  });
  return { sections, pct: pctOf(points, possible), notSure, open, unsure };
}

/** A section's score in words, beside its bar: "75%, 6 of 8 points" or "All not sure". */
export function sectionScoreText(s: AuditSectionScore): string {
  if (s.pct === null) return s.notSure > 0 ? "All not sure" : "Not answered";
  return `${s.pct}%, ${s.points} of ${s.possible} points`;
}

/* ── Validation ─────────────────────────────────────────────────────── */

/** Answers to save as an audit's lines, or the lines still missing (in the content's order). */
export type AuditValidation =
  | { ok: true; lines: SmAuditLine[] }
  | { ok: false; missing: SmAuditItem[]; message: string };

/**
 * Whether every line of the audit is answered ("Not sure" is an answer),
 * naming the first missing line.
 */
export function validateAudit(
  answers: Readonly<Record<string, SmAuditAnswer | undefined>>,
  content: SmAuditContent
): AuditValidation {
  const missing = content.items.filter(
    (i) => !(SM_AUDIT_ANSWERS as readonly unknown[]).includes(answers[i.id])
  );
  if (missing.length > 0) {
    const n = missing.length;
    return {
      ok: false,
      missing,
      message: `Answer every line, "Not sure" included. ${n} ${n === 1 ? "line has" : "lines have"} no answer yet, starting with: ${missing[0].text}`,
    };
  }
  return {
    ok: true,
    lines: content.items.map((i) => ({ itemId: i.id, answer: answers[i.id] as SmAuditAnswer })),
  };
}

/** The own-step form's fields. */
export interface GrowthStepDraft {
  area: string;
  text: string;
  due: string;
}

export type GrowthStepField = keyof GrowthStepDraft;

/** A step's checked values. */
export interface GrowthStepValues {
  area: string;
  text: string;
  due?: string;
}

/** The own-step form's check: an area, text up to SM_STEP_TEXT_MAX, and an optional due day. */
export function validateGrowthStep(
  draft: GrowthStepDraft,
  areas: readonly string[]
): Validation<GrowthStepValues, GrowthStepField> {
  const errors: Partial<Record<GrowthStepField, string>> = {};
  const text = draft.text.trim();
  if (!areas.includes(draft.area)) errors.area = "Pick an area.";
  if (!text) errors.text = "Write the step.";
  else if (text.length > SM_STEP_TEXT_MAX)
    errors.text = `Keep it to ${SM_STEP_TEXT_MAX} characters.`;
  const due = draft.due.trim();
  if (due && !isRealDay(due)) errors.due = "Pick a day, or leave it blank.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { area: draft.area, text, ...(due ? { due } : {}) } };
}

/** The evidence form's fields. */
export interface EvidenceDraft {
  day: string;
  text: string;
}

/** The evidence form's check: a day not after today, and text up to SM_EVIDENCE_TEXT_MAX. */
export function validateEvidence(
  draft: EvidenceDraft,
  today: string
): Validation<EvidenceDraft, keyof EvidenceDraft> {
  const errors: Partial<Record<keyof EvidenceDraft, string>> = {};
  const text = draft.text.trim();
  const dayProblem = pastDayProblem(draft.day, today);
  if (dayProblem) errors.day = dayProblem;
  if (!text) errors.text = "Write what you tried.";
  else if (text.length > SM_EVIDENCE_TEXT_MAX)
    errors.text = `Keep it to ${SM_EVIDENCE_TEXT_MAX} characters.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { day: draft.day, text } };
}

/* ── The plan ───────────────────────────────────────────────────────── */

/** Whether a step is open: to do or doing. */
export const isOpenStep = (s: Pick<SmGrowthStep, "status">) =>
  s.status === "todo" || s.status === "doing";

/** The real (not example) open steps. */
export function openStepCount(steps: readonly SmGrowthStep[]): number {
  return steps.filter((s) => isOpenStep(s) && !isExampleId(s.id)).length;
}

/** Whether a step with this area and text is already on the plan (not dropped). */
export function isOnPlan(steps: readonly SmGrowthStep[], area: string, text: string): boolean {
  const key = lineKey(text);
  return steps.some((s) => s.status !== "dropped" && s.area === area && lineKey(s.text) === key);
}

/**
 * Why a new open step can't go on the plan, or null: the same step is
 * already on it, or `adding` more would pass SM_OPEN_STEPS_MAX open steps.
 */
export function addStepProblem(
  steps: readonly SmGrowthStep[],
  step: { area: string; text: string },
  adding = 1
): "duplicate" | "full" | null {
  if (isOnPlan(steps, step.area, step.text)) return "duplicate";
  if (openStepCount(steps) + adding > SM_OPEN_STEPS_MAX) return "full";
  return null;
}

/** An idea for an area: one of its bands' `next` lines, with the band and its tool. */
export interface GrowthIdea {
  area: string;
  band: string;
  text: string;
  toolId?: string;
}

/** The ideas for an area: its three bands' next lines, in band order. */
export function ideasFor(
  inst: Pick<AssessmentInstrument, "dimensions">,
  area: string
): GrowthIdea[] {
  const dim = inst.dimensions.find((d) => d.id === area);
  return (dim?.bands ?? []).flatMap((b) =>
    b.next ? [{ area, band: b.label, text: b.next, ...(b.toolId ? { toolId: b.toolId } : {}) }] : []
  );
}

/** The idea a step's text matches, for its tool link (an AI step that reworded one has none). */
export function ideaOf(
  inst: Pick<AssessmentInstrument, "dimensions">,
  step: Pick<SmGrowthStep, "area" | "text">
): GrowthIdea | undefined {
  const key = lineKey(step.text);
  return ideasFor(inst, step.area).find((i) => lineKey(i.text) === key);
}

/** A step moved to `status` on `today`: Done dates it, leaving Done clears the day. */
export function withStatus(
  step: SmGrowthStep,
  status: SmGrowthStepStatus,
  today: string
): SmGrowthStep {
  const next: SmGrowthStep = { ...step, status };
  if (status === "done") next.doneAt = step.status === "done" && step.doneAt ? step.doneAt : today;
  else delete next.doneAt;
  return next;
}

/* ── Links that still reach their card ─────────────────────────────── */

/** Every retro card's id, on every board (what an audit line's send reaches). */
export function retroCardIds(boards: unknown): Set<string> {
  const ids = new Set<string>();
  for (const b of Array.isArray(boards) ? boards : []) {
    if (!isRecord(b) || !Array.isArray(b.cards)) continue;
    for (const c of b.cards) if (isRecord(c) && typeof c.id === "string") ids.add(c.id);
  }
  return ids;
}

/** The routes of a line's sends whose card is still on a retro board. */
export function liveRoutes(
  links: readonly HandoffLink[] | undefined,
  cards: ReadonlySet<string>
): HandoffRouteId[] {
  const out: HandoffRouteId[] = [];
  for (const l of links ?? []) {
    if (SM_AUDIT_ROUTES.includes(l.route) && cards.has(l.targetId) && !out.includes(l.route)) {
      out.push(l.route);
    }
  }
  return out;
}

/** Whether a line was sent to the retro and its card is still there. */
export const sentToRetro = (line: SmAuditLine, cards: ReadonlySet<string>) =>
  liveRoutes(line.sentTo, cards).length > 0;
