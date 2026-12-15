/**
 * Training Planner's model: how a stored plan reads, a module's minutes and
 * their starting split, the plan's totals and schedule, What to check, the
 * start form's checks, the ROTI's numbers, and what an AI draft adds.
 *
 * The page, Amr's verbs (tool.training_planner.*), the next steps and the
 * export all read plans through `readPlans` / `normalizeTrainingPlan`, built
 * on the base's `readTrainingPlans` (lib/training/read, which reads shape
 * only), so they count and refuse the same way. One rule per rule: a module
 * runs TRAINING_MODULE_MAX_MINUTES at most (MODULE_TOO_LONG), a plan's one
 * synced row fits ENTITY_ROW_MAX_BYTES (`fitsRow`).
 *
 * Store writes stamp nothing: the page and the verbs stamp `updatedAt`
 * (and `createdAt` on a new plan). Pure and server-safe: no React, no store,
 * no zod, never the idea catalog.
 */

import { nanoid } from "nanoid";
import { findTopic, readCommunities } from "@/lib/community/read";
import type { HandoffSource } from "@/lib/handoffs/types";
import {
  ENTITY_ROW_MAX_BYTES,
  FOUR_CS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  TRAINING_MATERIAL_MAX,
  TRAINING_MODULE_MAX_MINUTES,
  TRAINING_OBJECTIVE_MAX,
  type FourC,
  type HandoffRef,
  type TrainingDelivery,
  type TrainingModule,
  type TrainingPart,
  type TrainingPlan,
  type TrainingQuestion,
} from "@/lib/stores/workspace-types";
import { splitSeconds } from "@/lib/timer/split";
import { cutText } from "@/lib/utils/cut-text";
import type { Validation } from "@/lib/utils/form";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { readTrainingPlans } from "./read";
import { DEFAULT_SPLIT, FOUR_C_LABEL, isTrainingToolId, type TrainingToolId } from "./parts";

/* ── Caps and sentences ─────────────────────────────────────────────── */

export const TRAINING_TITLE_MAX = 200;
export const TRAINING_AUDIENCE_MAX = 200;
export const TRAINING_QUESTION_MAX = 500;
export const TRAINING_ACTIVITY_MAX = TOOL_TEXT_MAX.text;
export const TRAINING_CHANGE_MAX = TOOL_TEXT_MAX.text;
/** The time you have: 15 to 960 minutes. */
export const PLAN_MINUTES_MIN = 15;
export const PLAN_MINUTES_MAX = 960;
/** A break after a module, at most this many minutes. */
export const BREAK_MAX = 60;
/** A new module's length when none is given. */
export const DEFAULT_MODULE_MINUTES = 30;
/** The shortest module Amr drafts (or outlines). */
export const MODULE_MINUTES_MIN = 5;
/** How many came to a session, at most. */
export const PEOPLE_MAX = 999;
/** A ROTI's five points, 0 to 4. */
export const ROTI_POINTS = 5;
/** A ROTI count, at most. */
export const ROTI_COUNT_MAX = 999;
/** A ROTI's average shows from this many answers (the vote kit's floor). */
export const ROTI_MIN_ANSWERS = 3;

export const TRAINING_PLAN_TOO_BIG =
  "This plan is too big to save. Shorten or remove some lines. Nothing was saved.";
export const MODULE_TOO_LONG = `A module runs ${TRAINING_MODULE_MAX_MINUTES} minutes at most. Split it in two.`;
export const TRAINING_PLAN_GONE = "That plan isn't here any more, so nothing was saved.";
export const MODULES_FULL = `A plan holds ${TOOL_LIST_MAX.trainingModules} modules at most.`;

/** The page that owns a training run and its plans (and the back-link). */
export const TRAINING_PLANNER_PATH = "/training-planner";

/* ── Ids ────────────────────────────────────────────────────────────── */

/** A new plan's id, as the CRUD mints them. */
export const newTrainingPlanId = (): string => `tplan_${nanoid(8)}`;
/** A new objective's, module's, delivery's or question's id. */
export const newTrainingItemId = (): string => nanoid(8);

/* ── Reading stored plans ───────────────────────────────────────────── */

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TOOL_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID_MAX = 64;

/** A real calendar day, "YYYY-MM-DD". */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DAY_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** A local time, "HH:MM" (24-hour). */
export const isClockTime = (v: unknown): v is string => typeof v === "string" && TIME_RE.test(v);

const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= ID_MAX;

/** A whole number in [min, max] (a stored number is rounded and clamped), or undefined. */
function wholeIn(v: unknown, min: number, max: number): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  return Math.min(max, Math.max(min, Math.round(v)));
}

const text = (v: unknown, max: number): string =>
  typeof v === "string" ? cutText(v.trim(), max).trimEnd() : "";

const blankPart = (c: FourC): TrainingPart => ({ c, minutes: 0, activity: "" });

function readPart(c: FourC, raw: Row): TrainingPart {
  const activity =
    typeof raw.activity === "string" ? cutText(raw.activity, TRAINING_ACTIVITY_MAX) : "";
  const tool =
    typeof raw.tool === "string" && raw.tool.length <= ID_MAX && TOOL_ID_RE.test(raw.tool)
      ? raw.tool
      : undefined;
  const structure =
    typeof raw.structure === "string" &&
    raw.structure.length <= ID_MAX &&
    raw.structure.startsWith("ls-")
      ? raw.structure
      : undefined;
  const materials = Array.isArray(raw.materials)
    ? raw.materials
        .map((m) => text(m, TRAINING_MATERIAL_MAX))
        .filter(Boolean)
        .slice(0, TOOL_LIST_MAX.trainingMaterials)
    : [];
  return {
    c,
    minutes: wholeIn(raw.minutes, 0, TRAINING_MODULE_MAX_MINUTES) ?? 0,
    activity,
    ...(tool ? { tool } : {}),
    ...(structure ? { structure } : {}),
    ...(materials.length > 0 ? { materials } : {}),
  };
}

/** The order a module over its cap is trimmed in: practice first. */
const TRIM_ORDER: readonly FourC[] = ["practice", "concepts", "connections", "conclusions"];

/** Parts whose minutes add up to more than the cap, trimmed (practice first) to fit. */
function capParts(parts: TrainingPart[]): TrainingPart[] {
  let over = parts.reduce((n, p) => n + p.minutes, 0) - TRAINING_MODULE_MAX_MINUTES;
  if (over <= 0) return parts;
  const next = parts.map((p) => ({ ...p }));
  for (const c of TRIM_ORDER) {
    const part = next.find((p) => p.c === c) as TrainingPart;
    const cut = Math.min(part.minutes, over);
    part.minutes -= cut;
    over -= cut;
    if (over <= 0) break;
  }
  return next;
}

/** A module's four parts, once each in FOUR_CS order: a missing one is blank, a repeat dropped. */
function readParts(raw: unknown): TrainingPart[] {
  const list = Array.isArray(raw) ? raw : [];
  return capParts(
    FOUR_CS.map((c) => {
      const found = list.find((p): p is Row => isRow(p) && p.c === c);
      return found ? readPart(c, found) : blankPart(c);
    })
  );
}

function readModules(raw: unknown, objectiveIds: ReadonlySet<string>): TrainingModule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TrainingModule[] = [];
  for (const m of raw) {
    if (!isRow(m) || !isId(m.id) || seen.has(m.id)) continue;
    seen.add(m.id);
    const serves = Array.isArray(m.serves)
      ? Array.from(new Set(m.serves.filter((id): id is string => typeof id === "string"))).filter(
          (id) => objectiveIds.has(id)
        )
      : [];
    const breakAfter = wholeIn(m.breakAfter, 0, BREAK_MAX) ?? 0;
    out.push({
      id: m.id,
      title: text(m.title, TRAINING_TITLE_MAX) || "Untitled module",
      parts: readParts(m.parts),
      ...(serves.length > 0 ? { serves: serves.slice(0, TOOL_LIST_MAX.trainingObjectives) } : {}),
      ...(breakAfter > 0 ? { breakAfter } : {}),
    });
    if (out.length >= TOOL_LIST_MAX.trainingModules) break;
  }
  return out;
}

function readObjectives(raw: unknown): TrainingPlan["objectives"] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TrainingPlan["objectives"] = [];
  for (const o of raw) {
    if (!isRow(o) || !isId(o.id) || seen.has(o.id)) continue;
    const t = text(o.text, TRAINING_OBJECTIVE_MAX);
    if (!t) continue;
    seen.add(o.id);
    out.push({ id: o.id, text: t });
    if (out.length >= TOOL_LIST_MAX.trainingObjectives) break;
  }
  return out;
}

function readRoti(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== ROTI_POINTS) return undefined;
  const counts = raw.map((n) => wholeIn(n, 0, ROTI_COUNT_MAX));
  return counts.every((n): n is number => n !== undefined) ? counts : undefined;
}

function readDeliveries(raw: unknown, moduleIds: ReadonlySet<string>): TrainingDelivery[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TrainingDelivery[] = [];
  for (const d of raw) {
    if (!isRow(d) || !isId(d.id) || seen.has(d.id) || !isDay(d.date)) continue;
    seen.add(d.id);
    const people =
      typeof d.people === "number" && d.people >= 1 ? wholeIn(d.people, 1, PEOPLE_MAX) : undefined;
    const roti = readRoti(d.roti);
    const change = text(d.change, TRAINING_CHANGE_MAX);
    const ran = Array.isArray(d.moduleIds)
      ? Array.from(
          new Set(d.moduleIds.filter((id): id is string => typeof id === "string"))
        ).filter((id) => moduleIds.has(id))
      : [];
    const source = d.source === "room" || d.source === "count" ? d.source : "typed";
    out.push({
      id: d.id,
      date: d.date,
      ...(people !== undefined ? { people } : {}),
      ...(roti ? { roti } : {}),
      source,
      ...(change ? { change } : {}),
      ...(ran.length > 0 ? { moduleIds: ran } : {}),
      createdAt:
        typeof d.createdAt === "string" && !Number.isNaN(Date.parse(d.createdAt))
          ? d.createdAt
          : `${d.date}T00:00:00.000Z`,
    });
    if (out.length >= TOOL_LIST_MAX.trainingDeliveries) break;
  }
  return out;
}

function readQuestions(list: readonly TrainingQuestion[] | undefined): TrainingQuestion[] {
  const seen = new Set<string>();
  const out: TrainingQuestion[] = [];
  for (const q of list ?? []) {
    if (!isId(q.id) || seen.has(q.id) || !q.text.trim()) continue;
    seen.add(q.id);
    out.push(q);
  }
  return out;
}

/** A plan as read by the base (shape only), with every field the tool reads made safe. */
function normalizeRead(base: TrainingPlan): TrainingPlan {
  const raw = base as unknown as Row;
  const objectives = readObjectives(raw.objectives);
  const modules = readModules(raw.modules, new Set(objectives.map((o) => o.id)));
  const deliveries = readDeliveries(raw.deliveries, new Set(modules.map((m) => m.id)));
  const questions = readQuestions(base.questions);
  const audience = text(raw.audience, TRAINING_AUDIENCE_MAX);
  const minutes = wholeIn(raw.minutes, PLAN_MINUTES_MIN, PLAN_MINUTES_MAX);
  return {
    id: base.id,
    title: base.title.trim() ? cutText(base.title.trim(), TRAINING_TITLE_MAX) : base.title,
    ...(audience ? { audience } : {}),
    ...(minutes !== undefined ? { minutes } : {}),
    ...(base.date ? { date: base.date } : {}),
    ...(isClockTime(raw.startTime) ? { startTime: raw.startTime } : {}),
    objectives,
    modules,
    ...(deliveries.length > 0 ? { deliveries } : {}),
    ...(questions.length > 0 ? { questions } : {}),
    ...(base.communityId ? { communityId: base.communityId } : {}),
    ...(base.skillId ? { skillId: base.skillId } : {}),
    ...(base.sourceRef ? { sourceRef: base.sourceRef } : {}),
    createdAt: base.createdAt,
    updatedAt: base.updatedAt,
  };
}

/**
 * One stored plan as the tool reads it, or null when it has no id or no
 * title. A missing part is blank, a repeated one dropped, and a module whose
 * stored parts add up to more than 240 minutes is trimmed, practice first.
 * Objectives, modules, deliveries and questions are deduplicated by id and
 * capped; a module serves, and a delivery names, only the plan's own.
 */
export function normalizeTrainingPlan(raw: unknown): TrainingPlan | null {
  const [base] = readTrainingPlans([raw]);
  return base ? normalizeRead(base) : null;
}

/** Every stored plan as the tool reads it, in order. */
export function readPlans(raw: unknown): TrainingPlan[] {
  return readTrainingPlans(raw).map(normalizeRead);
}

/** Whether the plan's one synced row is within ENTITY_ROW_MAX_BYTES. */
export const fitsRow = (plan: TrainingPlan): boolean => jsonBytes(plan) <= ENTITY_ROW_MAX_BYTES;

/* ── Minutes ────────────────────────────────────────────────────────── */

/** A module's length: the sum of its parts. */
export const moduleMinutes = (m: Pick<TrainingModule, "parts">): number =>
  m.parts.reduce((n, p) => n + p.minutes, 0);

/**
 * `minutes` split over the four parts by DEFAULT_SPLIT, in whole minutes
 * that add up exactly (lib/timer/split; from 4 minutes each part gets at
 * least one, the rounding going to the largest remainders, ties to the
 * heavier part). Under 4 minutes the whole minutes go where the split puts
 * the most.
 */
export function splitMinutes(minutes: number): number[] {
  const total = wholeIn(minutes, 0, TRAINING_MODULE_MAX_MINUTES) ?? 0;
  if (total >= FOUR_CS.length) return splitSeconds(total * 60, DEFAULT_SPLIT).map((s) => s / 60);
  const parts = [0, 0, 0, 0];
  const order = [2, 1, 0, 3];
  for (let i = 0; i < total; i++) parts[order[i % order.length]] += 1;
  return parts;
}

/** A new module of `minutes`, split the default way, with empty activities. */
export function blankModule(
  id: string,
  title: string,
  minutes: number = DEFAULT_MODULE_MINUTES,
  serves: readonly string[] = []
): TrainingModule {
  const split = splitMinutes(minutes);
  return {
    id,
    title: cutText(title.trim(), TRAINING_TITLE_MAX).trimEnd() || "Untitled module",
    parts: FOUR_CS.map((c, i) => ({ c, minutes: split[i], activity: "" })),
    ...(serves.length > 0 ? { serves: [...serves] } : {}),
  };
}

/**
 * A module's part changed by `patch`, or MODULE_TOO_LONG when its minutes
 * would take the module past 240. Choosing a tool that isn't Liberating
 * Structures drops a structure.
 */
export function withPart(
  module: TrainingModule,
  c: FourC,
  patch: Partial<Omit<TrainingPart, "c">>
): { ok: true; module: TrainingModule } | { ok: false; message: string } {
  const parts = module.parts.map((p) => {
    if (p.c !== c) return p;
    const next: TrainingPart = { ...p, ...patch, c };
    if (next.tool === undefined) delete next.tool;
    if (next.structure === undefined || next.tool !== "liberating-structures")
      delete next.structure;
    if (!next.materials || next.materials.length === 0) delete next.materials;
    return next;
  });
  if (moduleMinutes({ parts }) > TRAINING_MODULE_MAX_MINUTES) {
    return { ok: false, message: MODULE_TOO_LONG };
  }
  return { ok: true, module: { ...module, parts } };
}

/** The plan with module `id` moved one place up or down (unchanged at an end). */
export function movedModule(plan: TrainingPlan, id: string, dir: -1 | 1): TrainingPlan {
  const at = plan.modules.findIndex((m) => m.id === id);
  const to = at + dir;
  if (at < 0 || to < 0 || to >= plan.modules.length) return plan;
  const modules = [...plan.modules];
  [modules[at], modules[to]] = [modules[to], modules[at]];
  return { ...plan, modules };
}

/** The breaks the plan takes: every module's break but the last one's. */
function breaksOf(plan: Pick<TrainingPlan, "modules">): number {
  return plan.modules.slice(0, -1).reduce((n, m) => n + (m.breakAfter ?? 0), 0);
}

export interface PlanTotals {
  /** The modules' minutes. */
  modules: number;
  /** The breaks between them. */
  breaks: number;
  /** Modules plus breaks. */
  total: number;
  /** Minutes over the time you have; null when the plan has no time set or isn't over. */
  over: number | null;
}

export function planTotals(plan: Pick<TrainingPlan, "modules" | "minutes">): PlanTotals {
  const modules = plan.modules.reduce((n, m) => n + moduleMinutes(m), 0);
  const breaks = breaksOf(plan);
  const total = modules + breaks;
  const over = plan.minutes !== undefined && total > plan.minutes ? total - plan.minutes : null;
  return { modules, breaks, total, over };
}

/** "45 minutes", "1 hour", "2 hours 30 minutes". */
export function durationWords(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const unit = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  if (m < 60) return unit(m, "minute");
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${unit(h, "hour")} ${unit(rest, "minute")}` : unit(h, "hour");
}

/** "Connections 10 min, Concepts 15 min, Concrete practice 25 min, Conclusions 10 min". */
export function partsText(m: Pick<TrainingModule, "parts">): string {
  return m.parts.map((p) => `${FOUR_C_LABEL[p.c]} ${p.minutes} min`).join(", ");
}

const clock = (minutes: number): string => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export interface ScheduledModule {
  moduleId: string;
  /** "HH:MM". */
  start: string;
  end: string;
}

/** Each module's start and end from the plan's start time, breaks included; none without a time. */
export function schedule(plan: Pick<TrainingPlan, "modules" | "startTime">): ScheduledModule[] {
  if (!isClockTime(plan.startTime)) return [];
  const [h, m] = plan.startTime.split(":").map(Number);
  let at = h * 60 + m;
  return plan.modules.map((mod, i) => {
    const start = at;
    const end = start + moduleMinutes(mod);
    at = end + (i < plan.modules.length - 1 ? (mod.breakAfter ?? 0) : 0);
    return { moduleId: mod.id, start: clock(start), end: clock(end) };
  });
}

/** Why the plan can't go on a calendar yet (Add to calendar), or null. */
export function calendarProblem(
  plan: Pick<TrainingPlan, "date" | "startTime" | "modules">
): string | null {
  if (!isDay(plan.date) || !isClockTime(plan.startTime)) {
    return "Give the plan a date and a start time first.";
  }
  if (planTotals({ modules: plan.modules }).total <= 0) {
    return "Give the plan a module with minutes first.";
  }
  return null;
}

/* ── What to check ──────────────────────────────────────────────────── */

export type TrainingGapKind =
  | "objective"
  | "empty"
  | "practice"
  | "concepts"
  | "over"
  | "break"
  | "placeholder";

export interface TrainingGap {
  kind: TrainingGapKind;
  /** The module it's about, if any. */
  moduleId?: string;
  text: string;
}

/** Our own rules of thumb (Decision D16): concepts in one go, and a stretch with no break. */
export const CONCEPTS_MAX_MINUTES = 20;
export const NO_BREAK_MAX_MINUTES = 90;

const PLACEHOLDER = /\[[^\]\n]+\]/;
const quoted = (s: string) => `“${s.replace(/\s+/g, " ").trim()}”`;

function listWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/**
 * What the plan still needs, as sentences (no AI, always shown): an
 * objective no module serves, parts with no activity, practice shorter than
 * concepts, concepts over 20 minutes in one go, more minutes than you have,
 * a stretch over 90 minutes with no break, and a line still holding a
 * [placeholder].
 */
export function trainingGaps(plan: TrainingPlan): TrainingGap[] {
  const gaps: TrainingGap[] = [];
  if (plan.modules.length > 0) {
    const served = new Set(plan.modules.flatMap((m) => m.serves ?? []));
    for (const o of plan.objectives) {
      if (!served.has(o.id))
        gaps.push({ kind: "objective", text: `No module serves ${quoted(o.text)}.` });
    }
  }
  for (const m of plan.modules) {
    const empty = m.parts.filter((p) => !p.activity.trim()).map((p) => FOUR_C_LABEL[p.c]);
    if (empty.length > 0) {
      gaps.push({
        kind: "empty",
        moduleId: m.id,
        text: `${quoted(m.title)}: ${listWords(empty)} ${empty.length === 1 ? "has" : "have"} no activity yet.`,
      });
    }
    const concepts = m.parts.find((p) => p.c === "concepts")?.minutes ?? 0;
    const practice = m.parts.find((p) => p.c === "practice")?.minutes ?? 0;
    if (practice < concepts) {
      gaps.push({
        kind: "practice",
        moduleId: m.id,
        text: `In ${quoted(m.title)}, practice (${practice} min) is shorter than concepts (${concepts} min). Give practice the most time.`,
      });
    }
    if (concepts > CONCEPTS_MAX_MINUTES) {
      gaps.push({
        kind: "concepts",
        moduleId: m.id,
        text: `Concepts run ${concepts} minutes in one go in ${quoted(m.title)}. Try a short practice in the middle.`,
      });
    }
  }
  const totals = planTotals(plan);
  if (totals.over !== null && plan.minutes !== undefined) {
    gaps.push({
      kind: "over",
      text: `The plan runs ${durationWords(totals.total)}, ${durationWords(totals.over)} more than the ${durationWords(plan.minutes)} you have.`,
    });
  }
  let stretch = 0;
  let longest = 0;
  plan.modules.forEach((m, i) => {
    stretch += moduleMinutes(m);
    if (i < plan.modules.length - 1 && (m.breakAfter ?? 0) > 0) {
      longest = Math.max(longest, stretch);
      stretch = 0;
    }
  });
  longest = Math.max(longest, stretch);
  if (longest > NO_BREAK_MAX_MINUTES) {
    gaps.push({ kind: "break", text: `No break in ${durationWords(longest)}.` });
  }
  const details = [plan.title, plan.audience ?? "", ...plan.objectives.map((o) => o.text)];
  if (details.some((t) => PLACEHOLDER.test(t))) {
    gaps.push({ kind: "placeholder", text: "The plan's details still hold a [placeholder]." });
  }
  for (const m of plan.modules) {
    const lines = [m.title, ...m.parts.flatMap((p) => [p.activity, ...(p.materials ?? [])])];
    if (lines.some((t) => PLACEHOLDER.test(t))) {
      gaps.push({
        kind: "placeholder",
        moduleId: m.id,
        text: `${quoted(m.title)} still holds a [placeholder].`,
      });
    }
  }
  if ((plan.questions ?? []).some((q) => PLACEHOLDER.test(q.text))) {
    gaps.push({ kind: "placeholder", text: "An open question still holds a [placeholder]." });
  }
  return gaps;
}

/** The objectives at least one module serves, by id. */
export function coveredObjectives(plan: Pick<TrainingPlan, "modules">): Set<string> {
  return new Set(plan.modules.flatMap((m) => m.serves ?? []));
}

/* ── The start form ─────────────────────────────────────────────────── */

export interface TrainingPlanDraft {
  title: string;
  audience: string;
  /** The time you have, as typed. */
  minutes: string;
  date: string;
  startTime: string;
  /** Up to six; an id per row keeps what modules serve when the plan is edited. */
  objectives: { id: string; text: string }[];
  /** "" for none. */
  communityId: string;
}

export type TrainingPlanField =
  | "title"
  | "audience"
  | "minutes"
  | "date"
  | "startTime"
  | "objectives"
  | "communityId";

export interface TrainingPlanValues {
  title: string;
  audience?: string;
  minutes?: number;
  date?: string;
  startTime?: string;
  objectives: { id: string; text: string }[];
  communityId?: string;
}

export const EMPTY_PLAN_DRAFT: TrainingPlanDraft = {
  title: "",
  audience: "",
  minutes: "",
  date: "",
  startTime: "",
  objectives: [],
  communityId: "",
};

/** The start (or edit) form checked: a title, and every field within its cap. */
export function validateTrainingPlan(
  draft: TrainingPlanDraft
): Validation<TrainingPlanValues, TrainingPlanField> {
  const errors: Partial<Record<TrainingPlanField, string>> = {};
  const title = draft.title.replace(/\s+/g, " ").trim();
  if (!title) errors.title = "Give the plan a title.";
  else if (title.length > TRAINING_TITLE_MAX) {
    errors.title = `A title is ${TRAINING_TITLE_MAX} characters at most.`;
  }
  const audience = draft.audience.replace(/\s+/g, " ").trim();
  if (audience.length > TRAINING_AUDIENCE_MAX) {
    errors.audience = `Who it's for is ${TRAINING_AUDIENCE_MAX} characters at most.`;
  }
  let minutes: number | undefined;
  if (draft.minutes.trim()) {
    const n = Number(draft.minutes.trim());
    if (!Number.isInteger(n) || n < PLAN_MINUTES_MIN || n > PLAN_MINUTES_MAX) {
      errors.minutes = `The time you have is ${PLAN_MINUTES_MIN} to ${PLAN_MINUTES_MAX} minutes, in whole minutes.`;
    } else minutes = n;
  }
  if (draft.date && !isDay(draft.date)) errors.date = "Pick a date on the calendar.";
  if (draft.startTime && !isClockTime(draft.startTime)) {
    errors.startTime = "Give a time such as 09:30.";
  }
  const objectives = draft.objectives
    .map((o) => ({ id: o.id, text: o.text.replace(/\s+/g, " ").trim() }))
    .filter((o) => o.text);
  if (objectives.length > TOOL_LIST_MAX.trainingObjectives) {
    errors.objectives = `A plan has ${TOOL_LIST_MAX.trainingObjectives} objectives at most.`;
  } else if (objectives.some((o) => o.text.length > TRAINING_OBJECTIVE_MAX)) {
    errors.objectives = `An objective is ${TRAINING_OBJECTIVE_MAX} characters at most.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      title,
      ...(audience ? { audience } : {}),
      ...(minutes !== undefined ? { minutes } : {}),
      ...(draft.date ? { date: draft.date } : {}),
      ...(draft.startTime ? { startTime: draft.startTime } : {}),
      objectives,
      ...(draft.communityId ? { communityId: draft.communityId } : {}),
    },
  };
}

/** A new plan from the start form's values. */
export function newPlanFrom(
  values: TrainingPlanValues,
  opts: { id: string; now: string; skillId?: string; sourceRef?: HandoffRef }
): TrainingPlan {
  return {
    id: opts.id,
    title: values.title,
    ...(values.audience ? { audience: values.audience } : {}),
    ...(values.minutes !== undefined ? { minutes: values.minutes } : {}),
    ...(values.date ? { date: values.date } : {}),
    ...(values.startTime ? { startTime: values.startTime } : {}),
    objectives: values.objectives.map((o) => ({ id: o.id, text: o.text })),
    modules: [],
    ...(values.communityId ? { communityId: values.communityId } : {}),
    ...(opts.skillId ? { skillId: opts.skillId } : {}),
    ...(opts.sourceRef ? { sourceRef: opts.sourceRef } : {}),
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}

/** The plan with the edit form's values: an objective removed is dropped from what modules serve. */
export function withDetails(
  plan: TrainingPlan,
  values: TrainingPlanValues,
  now: string
): TrainingPlan {
  const ids = new Set(values.objectives.map((o) => o.id));
  const { audience: _a, minutes: _m, date: _d, startTime: _s, communityId: _c, ...rest } = plan;
  void _a;
  void _m;
  void _d;
  void _s;
  void _c;
  return {
    ...rest,
    title: values.title,
    ...(values.audience ? { audience: values.audience } : {}),
    ...(values.minutes !== undefined ? { minutes: values.minutes } : {}),
    ...(values.date ? { date: values.date } : {}),
    ...(values.startTime ? { startTime: values.startTime } : {}),
    ...(values.communityId ? { communityId: values.communityId } : {}),
    objectives: values.objectives,
    modules: plan.modules.map((m) => {
      const serves = (m.serves ?? []).filter((id) => ids.has(id));
      const { serves: _old, ...mod } = m;
      void _old;
      return serves.length > 0 ? { ...mod, serves } : mod;
    }),
    updatedAt: now,
  };
}

/** The form's draft for a plan being edited. */
export function draftOf(plan: TrainingPlan): TrainingPlanDraft {
  return {
    title: plan.title,
    audience: plan.audience ?? "",
    minutes: plan.minutes !== undefined ? String(plan.minutes) : "",
    date: plan.date ?? "",
    startTime: plan.startTime ?? "",
    objectives: plan.objectives.map((o) => ({ ...o })),
    communityId: plan.communityId ?? "",
  };
}

/** The one objective a plan started from a skill gets (our own words). */
export const skillObjective = (skill: string): string =>
  cutText(`More of us can do ${skill.trim()} on our own`, TRAINING_OBJECTIVE_MAX);

/* ── Sessions and the ROTI ──────────────────────────────────────────── */

/** How many answered a ROTI (its counts' sum). */
export const rotiResponses = (roti: readonly number[] | undefined): number =>
  (roti ?? []).reduce((n, c) => n + c, 0);

/** A ROTI's average on its 0–4 scale, to one decimal; null under ROTI_MIN_ANSWERS answers. */
export function rotiAverage(roti: readonly number[] | undefined): number | null {
  const n = rotiResponses(roti);
  if (!roti || n < ROTI_MIN_ANSWERS) return null;
  const sum = roti.reduce((s, c, i) => s + c * i, 0);
  return Math.round((sum / n) * 10) / 10;
}

/**
 * A session's ROTI as the page's Sessions list says it ("ROTI 3.2 of 4 from
 * 5 answers", or that there aren't enough answers yet), and Amr's confirm
 * card with it; "" for a session with no ROTI.
 */
export function rotiWords(roti: readonly number[] | undefined): string {
  if (!roti) return "";
  const n = rotiResponses(roti);
  const average = rotiAverage(roti);
  return average !== null
    ? `ROTI ${average.toFixed(1)} of 4 from ${n} ${n === 1 ? "answer" : "answers"}`
    : `ROTI: not enough answers (fewer than ${ROTI_MIN_ANSWERS})`;
}

/** Marks the plan in a ROTI round's questionnaire id: "qv:roti:tp-tplan_ab12cd34" (lib/training/roti). */
export const ROTI_PLAN_MARK = ":tp-";

/** The plan a saved ROTI round's questionnaire id names, or null when it names none. */
export function planFromRoundId(id: string): string | null {
  const at = id.indexOf(ROTI_PLAN_MARK);
  return at < 0 ? null : id.slice(at + ROTI_PLAN_MARK.length) || null;
}

/** A ROTI round's five counts (0 first), or null when the kit held them back or nobody answered. */
export function rotiCountsFrom(result: {
  questions: readonly { distribution: readonly number[] | null }[];
}): number[] | null {
  const dist = result.questions[0]?.distribution;
  if (!dist || dist.length !== ROTI_POINTS) return null;
  if (dist.some((c) => !Number.isInteger(c) || c < 0)) return null;
  if (dist.reduce((a, c) => a + c, 0) === 0) return null;
  return [...dist];
}

/** The newest delivery on or after `day`, or undefined. */
export const deliveredSince = (plan: TrainingPlan, day: string): TrainingDelivery | undefined =>
  (plan.deliveries ?? [])
    .filter((d) => d.date >= day)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

export interface DeliveryDraft {
  date: string;
  people: string;
  /** Five counts as typed, 0 first. */
  roti: string[];
  change: string;
  moduleIds: string[];
}

export type DeliveryField = "date" | "people" | "roti" | "change";

export interface DeliveryValues {
  date: string;
  people?: number;
  roti?: number[];
  change?: string;
  moduleIds: string[];
}

/** The Log a session form checked: a day no later than today, and every count whole and in range. */
export function validateDelivery(
  draft: DeliveryDraft,
  today: string
): Validation<DeliveryValues, DeliveryField> {
  const errors: Partial<Record<DeliveryField, string>> = {};
  if (!isDay(draft.date)) errors.date = "Pick the day it ran.";
  else if (today && draft.date > today)
    errors.date = "Log a session on the day it ran, today or before.";
  let people: number | undefined;
  if (draft.people.trim()) {
    const n = Number(draft.people.trim());
    if (!Number.isInteger(n) || n < 1 || n > PEOPLE_MAX) {
      errors.people = `How many came is a whole number from 1 to ${PEOPLE_MAX}.`;
    } else people = n;
  }
  let roti: number[] | undefined;
  if (draft.roti.some((c) => c.trim())) {
    const counts = draft.roti.map((c) => (c.trim() ? Number(c.trim()) : 0));
    if (
      counts.length !== ROTI_POINTS ||
      counts.some((n) => !Number.isInteger(n) || n < 0 || n > ROTI_COUNT_MAX)
    ) {
      errors.roti = `Each ROTI count is a whole number from 0 to ${ROTI_COUNT_MAX}.`;
    } else if (counts.some((n) => n > 0)) roti = counts;
  }
  const change = draft.change.trim();
  if (change.length > TRAINING_CHANGE_MAX) {
    errors.change = `What to change is ${TRAINING_CHANGE_MAX} characters at most.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      date: draft.date,
      ...(people !== undefined ? { people } : {}),
      ...(roti ? { roti } : {}),
      ...(change ? { change } : {}),
      moduleIds: draft.moduleIds,
    },
  };
}

/** The delivery a form's values make. */
export function deliveryFrom(
  values: DeliveryValues,
  opts: {
    id: string;
    source: TrainingDelivery["source"];
    now: string;
    moduleIds: ReadonlySet<string>;
  }
): TrainingDelivery {
  const ran = values.moduleIds.filter((id) => opts.moduleIds.has(id));
  return {
    id: opts.id,
    date: values.date,
    ...(values.people !== undefined ? { people: values.people } : {}),
    ...(values.roti ? { roti: values.roti } : {}),
    source: opts.source,
    ...(values.change ? { change: values.change } : {}),
    ...(ran.length > 0 ? { moduleIds: ran } : {}),
    createdAt: opts.now,
  };
}

/* ── Open questions ─────────────────────────────────────────────────── */

/** The community-topic link of a question whose topic is still there (read as the kit reads it). */
export function liveQuestionLink(
  q: Pick<TrainingQuestion, "sentTo">,
  communities: unknown
): boolean {
  const all = readCommunities(communities);
  return (q.sentTo ?? []).some(
    (l) => l.route === "community-topic" && findTopic(all, l.targetId) !== null
  );
}

/**
 * What a question sends as a community topic: its words, the plan's
 * community (absent: the only one there is) and where it came from. The
 * page's Send to and the next step build the same source, so the next step
 * counts a question the route would refuse the way the page greys it.
 */
export function questionTopicSource(
  plan: Pick<TrainingPlan, "id" | "communityId">,
  q: Pick<TrainingQuestion, "id" | "text">
): HandoffSource {
  return {
    title: q.text,
    ...(plan.communityId ? { community: plan.communityId } : {}),
    sourceRef: { tool: "training-planner", id: q.id, doc: plan.id },
  };
}

/* ── What an AI draft adds ──────────────────────────────────────────── */

export interface DraftedPart {
  c: FourC;
  minutes: number;
  activity: string;
  tool?: TrainingToolId;
}

export interface PartsDraft {
  /** One suggestion per part, in FOUR_CS order. */
  parts: DraftedPart[];
  /** Accepting them all: the module's minutes then, against its minutes now. */
  after: number;
  /** "Adds up to N of M minutes." when they don't add up; null when they do. */
  note: string | null;
}

/**
 * What Ask Amr's (or the fallback's) parts suggest for `module`: one per
 * part, the first of each; a tool outside TRAINING_TOOL_IDS (or one `known`
 * says isn't a tool) dropped; minutes as they came, never rescaled, with a
 * note when accepting them all wouldn't add up to the module's minutes now.
 */
export function draftPartsFor(
  module: TrainingModule,
  out: { parts: readonly { c: FourC; minutes: number; activity: string; tool?: string }[] },
  known: (toolId: string) => boolean = () => true
): PartsDraft {
  const byC = new Map<FourC, DraftedPart>();
  for (const p of out.parts) {
    if (!FOUR_CS.includes(p.c) || byC.has(p.c)) continue;
    const activity = cutText(p.activity.trim(), TRAINING_ACTIVITY_MAX).trimEnd();
    if (!activity) continue;
    const minutes = wholeIn(p.minutes, 0, TRAINING_MODULE_MAX_MINUTES) ?? 0;
    const tool = p.tool && isTrainingToolId(p.tool) && known(p.tool) ? p.tool : undefined;
    byC.set(p.c, { c: p.c, minutes, activity, ...(tool ? { tool } : {}) });
  }
  const parts = FOUR_CS.flatMap((c) => {
    const p = byC.get(c);
    return p ? [p] : [];
  });
  const now = moduleMinutes(module);
  const after = module.parts.reduce((n, p) => n + (byC.get(p.c)?.minutes ?? p.minutes), 0);
  return {
    parts,
    after,
    note: parts.length > 0 && after !== now ? `Adds up to ${after} of ${now} minutes.` : null,
  };
}

/** `module` with one drafted part accepted, or MODULE_TOO_LONG past 240 minutes. */
export function withDraftedPart(
  module: TrainingModule,
  part: DraftedPart
): { ok: true; module: TrainingModule } | { ok: false; message: string } {
  return withPart(module, part.c, {
    minutes: part.minutes,
    activity: part.activity,
    tool: part.tool,
    structure: undefined,
  });
}

/* ── Labels ─────────────────────────────────────────────────────────── */

/** "16 Nov 2026" for a day; "" for anything else. */
export function dayLabel(day: string | undefined): string {
  if (!isDay(day)) return "";
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A file name's part from a title: "Scrum in a morning!" → "scrum-in-a-morning". */
export function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "plan";
}

/** "1 question", "3 questions": for words unitAfter doesn't know. */
export const countOf = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;
