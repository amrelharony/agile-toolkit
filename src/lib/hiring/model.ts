/**
 * The Hiring Kit's plan model (the tools plan's phase 3, P3.6 chain C1):
 * the one reader every caller goes through (the page, `?plan=`, Amr's
 * verbs, the next steps), the caps and the words the page shows, the form
 * checks, and the pure changes the page and the verbs make to a plan.
 *
 * A plan is the role, its competencies (with weights and score anchors),
 * its questions and its interview stages: never a candidate. Candidates
 * live in the kit's own tool store (lib/hiring/candidates, chain C2), which
 * nothing here reads.
 *
 * The lock (lib/hiring/lock, frozen) is checked by whoever writes, after a
 * change: `hiringPlanLockProblem(next, current)`. These changes don't know
 * about it, so the page and the verbs refuse with the same sentence.
 *
 * Pure and server-safe: no React, no store, no zod, no "use client" module.
 */

import {
  HIRING_COMPETENCY_NAME_MAX,
  HIRING_PLAN_STATUSES,
  HIRING_QUESTION_KINDS,
  HIRING_QUESTION_MAX,
  HIRING_ROLE_TEMPLATES,
  HIRING_WHY_MAX,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HiringCompetency,
  type HiringPlan,
  type HiringPlanStatus,
  type HiringQuestion,
  type HiringQuestionKind,
  type HiringRoleTemplate,
  type HiringStage,
} from "@/lib/stores/workspace-types";
import { editedOver } from "@/lib/utils/edited-over";
import type { Validation } from "@/lib/utils/form";
import { questionFlags } from "./flags";

/* ── Caps ──────────────────────────────────────────────────────────── */

/** Every cap a plan keeps, as the workspace.hiring_plan CRUD checks them. */
export const HIRING_MAX = {
  role: 120,
  summary: TOOL_TEXT_MAX.text,
  competencyName: HIRING_COMPETENCY_NAME_MAX,
  why: HIRING_WHY_MAX,
  /** A score anchor, a look-for or a follow-up. */
  line: 200,
  question: HIRING_QUESTION_MAX,
  stageName: TOOL_TEXT_MAX.short,
  interviewer: TOOL_TEXT_MAX.short,
  minutesMin: 10,
  minutesMax: 480,
  competencies: TOOL_LIST_MAX.hiringCompetencies,
  questions: TOOL_LIST_MAX.hiringQuestions,
  lookFors: TOOL_LIST_MAX.hiringLookFors,
  followUps: TOOL_LIST_MAX.hiringFollowUps,
  stages: TOOL_LIST_MAX.hiringStages,
  stageQuestions: TOOL_LIST_MAX.hiringStageQuestions,
  interviewers: TOOL_LIST_MAX.hiringInterviewers,
  /** An id inside a plan, or a bank id. */
  id: 64,
} as const;

/** Fewer minutes than this for each question in a stage is a warning. */
export const MINUTES_PER_QUESTION = 3;

/* ── Words ─────────────────────────────────────────────────────────── */

/** A plan's template, as the page names it. */
export const HIRING_TEMPLATE_LABEL: Readonly<Record<HiringRoleTemplate, string>> = {
  "scrum-master": "Scrum Master",
  "product-owner": "Product Owner",
  "agile-coach": "Agile coach",
  "team-member": "Team member",
  other: "Another role",
};

/** The Start form's choice for each template ("other" starts blank). */
export const HIRING_TEMPLATE_CHOICE: Readonly<Record<HiringRoleTemplate, string>> = {
  ...HIRING_TEMPLATE_LABEL,
  other: "Start blank",
};

export const HIRING_KIND_LABEL: Readonly<Record<HiringQuestionKind, string>> = {
  past: "Past work",
  situation: "Situation",
  exercise: "Work sample",
};

export const HIRING_STATUS_LABEL: Readonly<Record<HiringPlanStatus, string>> = {
  draft: "Draft",
  open: "Open",
  closed: "Closed",
};

/** The scoring guide: what each score from 1 to 4 means. */
export const HIRING_SCORE_LABELS = [
  { value: 1, label: "No evidence of this" },
  { value: 2, label: "Some evidence, with gaps" },
  { value: 3, label: "Clear evidence" },
  { value: 4, label: "Strong evidence, beyond what the role needs" },
] as const;

/** What the debrief reminds the panel of. */
export const HIRING_DEBRIEF_REMINDERS = [
  "Everyone has scored alone. Start with the competency where you're furthest apart.",
  "Talk about what was said, not about the person.",
  "Record the decision and why, in terms of the competencies.",
] as const;

/** "1 question", "3 questions". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/* ── The reader ────────────────────────────────────────────────────── */

type Loose = Record<string, unknown>;
const isRecord = (v: unknown): v is Loose =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= HIRING_MAX.id;
/** Text that isn't blank, cut to `max` (never split inside a character). */
function filled(v: unknown, max: number): string | null {
  if (typeof v !== "string" || v.trim() === "") return null;
  return cut(v, max);
}
/** Optional text, cut to `max`; null when absent or blank. */
const optional = (v: unknown, max: number) => filled(v, max);
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const c = text.slice(0, max);
  const last = c.charCodeAt(c.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? c.slice(0, -1) : c;
}
const isTime = (v: unknown): v is string =>
  typeof v === "string" && v !== "" && Number.isFinite(Date.parse(v));
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  (list as readonly unknown[]).includes(v) ? (v as T) : fallback;
/** Lines that aren't blank, each cut to the line cap, at most `max` of them. */
function lines(v: unknown, max: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => filled(x, HIRING_MAX.line))
    .filter((x): x is string => x !== null)
    .slice(0, max);
}
/** Unique by id, the first kept. */
function uniqueIds<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}
const interviewerKey = (name: string) => name.trim().toLowerCase();

function readCompetency(raw: unknown): HiringCompetency | null {
  if (!isRecord(raw) || !isId(raw.id)) return null;
  const name = filled(raw.name, HIRING_MAX.competencyName);
  if (name === null) return null;
  const why = optional(raw.why, HIRING_MAX.why);
  const low = optional(raw.low, HIRING_MAX.line);
  const high = optional(raw.high, HIRING_MAX.line);
  const weight = raw.weight === 1 || raw.weight === 3 ? raw.weight : 2;
  return {
    id: raw.id,
    name,
    ...(why !== null ? { why } : {}),
    weight,
    ...(low !== null ? { low } : {}),
    ...(high !== null ? { high } : {}),
    ...(isId(raw.bankId) ? { bankId: raw.bankId } : {}),
  };
}

function readQuestion(raw: unknown, competencyIds: ReadonlySet<string>): HiringQuestion | null {
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.competencyId)) return null;
  if (!competencyIds.has(raw.competencyId)) return null;
  const text = filled(raw.text, HIRING_MAX.question);
  if (text === null) return null;
  const followUps = lines(raw.followUps, HIRING_MAX.followUps);
  return {
    id: raw.id,
    competencyId: raw.competencyId,
    text,
    kind: oneOf(HIRING_QUESTION_KINDS, raw.kind, "past"),
    lookFor: lines(raw.lookFor, HIRING_MAX.lookFors),
    ...(followUps.length > 0 ? { followUps } : {}),
    ...(isId(raw.bankId) ? { bankId: raw.bankId } : {}),
  };
}

function readStage(raw: unknown, questionIds: ReadonlySet<string>, n: number): HiringStage | null {
  if (!isRecord(raw) || !isId(raw.id)) return null;
  const minutes =
    typeof raw.minutes === "number" && Number.isFinite(raw.minutes)
      ? Math.min(HIRING_MAX.minutesMax, Math.max(HIRING_MAX.minutesMin, Math.round(raw.minutes)))
      : 60;
  const asked = Array.isArray(raw.questionIds)
    ? Array.from(
        new Set(raw.questionIds.filter((id): id is string => isId(id) && questionIds.has(id)))
      ).slice(0, HIRING_MAX.stageQuestions)
    : [];
  const people: string[] = [];
  const seen = new Set<string>();
  for (const v of Array.isArray(raw.interviewers) ? raw.interviewers : []) {
    const name = filled(v, HIRING_MAX.interviewer);
    if (name === null || seen.has(interviewerKey(name))) continue;
    seen.add(interviewerKey(name));
    people.push(name);
  }
  return {
    id: raw.id,
    name: filled(raw.name, HIRING_MAX.stageName) ?? `Stage ${n}`,
    minutes,
    questionIds: asked,
    interviewers: people.slice(0, HIRING_MAX.interviewers),
  };
}

/**
 * One stored plan as every caller reads it, or null for a row that isn't a
 * plan (no id). It repairs shape only: an unknown template or status reads
 * as "other" or "draft", a weight as 2, minutes are kept between 10 and
 * 480, text is cut to its cap, and lists keep their caps. Inside the plan
 * it drops what can't be shown: a competency with no name, a question with
 * no words or whose competency is gone, a stage's question that isn't in
 * the plan, a blank or repeated interviewer, and a repeated id.
 */
export function readHiringPlan(raw: unknown): HiringPlan | null {
  if (!isRecord(raw) || !isId(raw.id)) return null;
  const competencies = uniqueIds(
    (Array.isArray(raw.competencies) ? raw.competencies : [])
      .map(readCompetency)
      .filter((c): c is HiringCompetency => c !== null)
  ).slice(0, HIRING_MAX.competencies);
  const competencyIds = new Set(competencies.map((c) => c.id));
  const questions = uniqueIds(
    (Array.isArray(raw.questions) ? raw.questions : [])
      .map((q) => readQuestion(q, competencyIds))
      .filter((q): q is HiringQuestion => q !== null)
  ).slice(0, HIRING_MAX.questions);
  const questionIds = new Set(questions.map((q) => q.id));
  const stages = uniqueIds(
    (Array.isArray(raw.stages) ? raw.stages : [])
      .map((s, i) => readStage(s, questionIds, i + 1))
      .filter((s): s is HiringStage => s !== null)
  ).slice(0, HIRING_MAX.stages);
  const summary = optional(raw.summary, HIRING_MAX.summary);
  return {
    id: raw.id,
    role: filled(raw.role, HIRING_MAX.role) ?? "Untitled role",
    template: oneOf(HIRING_ROLE_TEMPLATES, raw.template, "other"),
    ...(summary !== null ? { summary } : {}),
    status: oneOf(HIRING_PLAN_STATUSES, raw.status, "draft"),
    competencies,
    questions,
    stages,
    // Kept as lib/hiring/lock reads it (any non-empty string locks), so the
    // page never sees a plan as unlocked that the CRUD keeps locked.
    ...(typeof raw.lockedAt === "string" && raw.lockedAt !== "" ? { lockedAt: raw.lockedAt } : {}),
    ...(isTime(raw.closedAt) ? { closedAt: raw.closedAt } : {}),
    ...(isId(raw.copiedFrom) ? { copiedFrom: raw.copiedFrom } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/** Every stored plan, read clean, a repeated id kept once (the first). */
export function readHiringPlans(raw: unknown): HiringPlan[] {
  if (!Array.isArray(raw)) return [];
  return uniqueIds(raw.map(readHiringPlan).filter((p): p is HiringPlan => p !== null));
}

/** One plan by id, read clean, or null. */
export function findHiringPlan(raw: unknown, id: string | null | undefined): HiringPlan | null {
  if (!id) return null;
  return readHiringPlans(raw).find((p) => p.id === id) ?? null;
}

/* ── Reading a plan ────────────────────────────────────────────────── */

/** A competency's questions, in the plan's order. */
export const questionsOf = (plan: HiringPlan, competencyId: string) =>
  plan.questions.filter((q) => q.competencyId === competencyId);

/** Competencies no question asks about yet. */
export const competenciesWithoutQuestions = (plan: HiringPlan) =>
  plan.competencies.filter((c) => !plan.questions.some((q) => q.competencyId === c.id));

/** Questions that ask about something that isn't the work. */
export const unfairQuestions = (plan: HiringPlan) =>
  plan.questions.filter((q) => questionFlags(q.text).includes("not-about-work"));

/** Competencies none of the stages asks about (none while there are no stages). */
export function competenciesInNoStage(plan: HiringPlan): HiringCompetency[] {
  if (plan.stages.length === 0) return [];
  const asked = new Set(plan.stages.flatMap((s) => s.questionIds));
  return plan.competencies.filter(
    (c) => !plan.questions.some((q) => q.competencyId === c.id && asked.has(q.id))
  );
}

/** Stages with fewer than MINUTES_PER_QUESTION minutes for each of their questions. */
export const tightStages = (plan: HiringPlan) =>
  plan.stages.filter(
    (s) => s.questionIds.length > 0 && s.minutes / s.questionIds.length < MINUTES_PER_QUESTION
  );

/** The stage warnings the page shows under Stages, as sentences. */
export function stageWarnings(plan: HiringPlan): string[] {
  const out: string[] = [];
  for (const c of competenciesInNoStage(plan)) out.push(`${c.name} isn't asked in any stage.`);
  for (const s of tightStages(plan)) {
    out.push(
      `${s.name} gives under ${MINUTES_PER_QUESTION} minutes for each question. Give it more time or fewer questions.`
    );
  }
  for (const s of plan.stages) {
    if (s.interviewers.length === 0) out.push(`${s.name} has no interviewer yet.`);
  }
  return out;
}

/**
 * What a plan is still missing, as sentences (Amr's list_state calls them
 * `gaps`): competencies with no question, no stage yet, the stage
 * warnings, and questions that aren't about the work.
 */
export function planGaps(plan: HiringPlan): string[] {
  const out = competenciesWithoutQuestions(plan).map(
    (c) => `No question asks about ${c.name} yet.`
  );
  if (plan.questions.length > 0 && plan.stages.length === 0) out.push("No interview stage yet.");
  out.push(...stageWarnings(plan));
  const unfair = unfairQuestions(plan).length;
  if (unfair > 0) out.push(unfairLine(unfair));
  return out;
}

/** "1 question asks about something that isn't the work." */
export function unfairLine(n: number): string {
  return `${plural(n, "question")} ${n === 1 ? "asks" : "ask"} about something that isn't the work.`;
}

/** A role in a file name: "scrum-master-payments". */
export function roleSlug(role: string): string {
  return (
    role
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "role"
  );
}

/* ── Form checks ───────────────────────────────────────────────────── */

export interface PlanDraft {
  role: string;
  template: HiringRoleTemplate;
  summary: string;
}
export interface PlanValues {
  role: string;
  template: HiringRoleTemplate;
  summary?: string;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const tooLong = (n: number) => `Keep it to ${n} characters.`;

/** The Start form, and the role and summary of a plan. */
export function validateHiringPlan(d: PlanDraft): Validation<PlanValues, keyof PlanDraft> {
  const errors: Partial<Record<keyof PlanDraft, string>> = {};
  const role = oneLine(d.role ?? "");
  const summary = (d.summary ?? "").trim();
  if (!role) errors.role = "Name the role.";
  else if (role.length > HIRING_MAX.role) errors.role = tooLong(HIRING_MAX.role);
  if (!(HIRING_ROLE_TEMPLATES as readonly unknown[]).includes(d.template)) {
    errors.template = "Pick a template, or start blank.";
  }
  if (summary.length > HIRING_MAX.summary) errors.summary = tooLong(HIRING_MAX.summary);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { role, template: d.template, ...(summary ? { summary } : {}) } };
}

export interface CompetencyDraft {
  name: string;
  why: string;
  weight: 1 | 2 | 3;
  low: string;
  high: string;
}
export interface CompetencyValues {
  name: string;
  why?: string;
  weight: 1 | 2 | 3;
  low?: string;
  high?: string;
}

const competencyValues = (c: HiringCompetency): CompetencyValues => ({
  name: c.name,
  ...(c.why ? { why: c.why } : {}),
  weight: c.weight,
  ...(c.low ? { low: c.low } : {}),
  ...(c.high ? { high: c.high } : {}),
});

/** A competency's form; `others` are the plan's other competencies (for a name taken). */
export function validateCompetency(
  d: CompetencyDraft,
  others: readonly HiringCompetency[] = []
): Validation<CompetencyValues, keyof CompetencyDraft> {
  const errors: Partial<Record<keyof CompetencyDraft, string>> = {};
  const name = oneLine(d.name ?? "");
  const why = (d.why ?? "").trim();
  const low = (d.low ?? "").trim();
  const high = (d.high ?? "").trim();
  if (!name) errors.name = "Name the competency.";
  else if (name.length > HIRING_MAX.competencyName)
    errors.name = tooLong(HIRING_MAX.competencyName);
  else if (others.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
    errors.name = `${name} is already in this plan.`;
  }
  if (why.length > HIRING_MAX.why) errors.why = tooLong(HIRING_MAX.why);
  if (low.length > HIRING_MAX.line) errors.low = tooLong(HIRING_MAX.line);
  if (high.length > HIRING_MAX.line) errors.high = tooLong(HIRING_MAX.line);
  if (d.weight !== 1 && d.weight !== 2 && d.weight !== 3) errors.weight = "Pick a weight.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      name,
      ...(why ? { why } : {}),
      weight: d.weight,
      ...(low ? { low } : {}),
      ...(high ? { high } : {}),
    },
  };
}

export interface QuestionDraft {
  text: string;
  kind: HiringQuestionKind;
  /** One per line. */
  lookFor: string;
  /** One per line. */
  followUps: string;
}
export interface QuestionValues {
  text: string;
  kind: HiringQuestionKind;
  lookFor: string[];
  followUps: string[];
}

const questionValues = (q: HiringQuestion): QuestionValues => ({
  text: q.text,
  kind: q.kind,
  lookFor: q.lookFor,
  followUps: q.followUps ?? [],
});

/** Lines typed one per line, blank ones left out. */
export const splitLines = (text: string) =>
  (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** A question's form: its words, its kind, 1–4 things to listen for and up to 3 follow-ups. */
export function validateQuestion(
  d: QuestionDraft
): Validation<QuestionValues, keyof QuestionDraft> {
  const errors: Partial<Record<keyof QuestionDraft, string>> = {};
  const text = oneLine(d.text ?? "");
  const lookFor = splitLines(d.lookFor);
  const followUps = splitLines(d.followUps);
  if (!text) errors.text = "Write the question.";
  else if (text.length > HIRING_MAX.question) errors.text = tooLong(HIRING_MAX.question);
  if (!(HIRING_QUESTION_KINDS as readonly unknown[]).includes(d.kind)) errors.kind = "Pick a kind.";
  if (lookFor.length === 0) errors.lookFor = "Add at least one thing to listen for.";
  else if (lookFor.length > HIRING_MAX.lookFors) {
    errors.lookFor = `Keep it to ${HIRING_MAX.lookFors} lines.`;
  } else if (lookFor.some((l) => l.length > HIRING_MAX.line)) {
    errors.lookFor = `Keep each line to ${HIRING_MAX.line} characters.`;
  }
  if (followUps.length > HIRING_MAX.followUps) {
    errors.followUps = `Keep it to ${HIRING_MAX.followUps} lines.`;
  } else if (followUps.some((l) => l.length > HIRING_MAX.line)) {
    errors.followUps = `Keep each line to ${HIRING_MAX.line} characters.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { text, kind: d.kind, lookFor, followUps } };
}

export interface StageDraft {
  name: string;
  minutes: string;
  interviewers: string[];
  questionIds: string[];
}
export interface StageValues {
  name: string;
  minutes: number;
  interviewers: string[];
  questionIds: string[];
}

const stageValues = ({ name, minutes, interviewers, questionIds }: HiringStage): StageValues => ({
  name,
  minutes,
  interviewers,
  questionIds,
});

/** A stage's form: a name, 10–480 minutes, up to 6 interviewers and up to 12 of the plan's questions. */
export function validateStage(
  d: StageDraft,
  plan: Pick<HiringPlan, "questions">
): Validation<StageValues, keyof StageDraft> {
  const errors: Partial<Record<keyof StageDraft, string>> = {};
  const name = oneLine(d.name ?? "");
  const minutesText = String(d.minutes ?? "").trim();
  const minutes = Number(minutesText);
  const interviewers = (d.interviewers ?? []).map(oneLine).filter(Boolean);
  const known = new Set(plan.questions.map((q) => q.id));
  const questionIds = Array.from(new Set((d.questionIds ?? []).filter((id) => known.has(id))));
  if (!name) errors.name = "Name the stage.";
  else if (name.length > HIRING_MAX.stageName) errors.name = tooLong(HIRING_MAX.stageName);
  if (!minutesText) errors.minutes = "Give the stage its minutes.";
  else if (
    !Number.isInteger(minutes) ||
    minutes < HIRING_MAX.minutesMin ||
    minutes > HIRING_MAX.minutesMax
  ) {
    errors.minutes = `Use whole minutes from ${HIRING_MAX.minutesMin} to ${HIRING_MAX.minutesMax}.`;
  }
  if (interviewers.length > HIRING_MAX.interviewers) {
    errors.interviewers = `A stage has ${HIRING_MAX.interviewers} interviewers at most.`;
  } else if (interviewers.some((n) => n.length > HIRING_MAX.interviewer)) {
    errors.interviewers = `Keep each name to ${HIRING_MAX.interviewer} characters.`;
  }
  if (questionIds.length > HIRING_MAX.stageQuestions) {
    errors.questionIds = `A stage asks ${HIRING_MAX.stageQuestions} questions at most.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { name, minutes, interviewers, questionIds } };
}

/* ── Changes (pure; the caller checks the lock and writes) ─────────── */

/** A template competency as a new plan copies it. */
export interface StartCompetency {
  bankId: string;
  name: string;
  why: string;
  low: string;
  high: string;
}

/** A new plan: draft, with the template's competencies at weight 2. */
export function newHiringPlan(
  values: PlanValues,
  id: string,
  now: string,
  competencies: readonly StartCompetency[],
  newId: () => string
): HiringPlan {
  return {
    id,
    role: values.role,
    template: values.template,
    ...(values.summary ? { summary: values.summary } : {}),
    status: "draft",
    competencies: competencies.slice(0, HIRING_MAX.competencies).map((c) => ({
      id: newId(),
      name: c.name,
      why: c.why,
      weight: 2,
      low: c.low,
      high: c.high,
      bankId: c.bankId,
    })),
    questions: [],
    stages: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** The suffix a copy's role gets, cut so the role stays within its cap. */
export function copyRole(role: string): string {
  const suffix = " (copy)";
  return `${cut(role, HIRING_MAX.role - suffix.length).trimEnd()}${suffix}`;
}

/** "Save a copy": the same plan as a new, unlocked draft that names where it came from. */
export function copyHiringPlan(plan: HiringPlan, id: string, now: string): HiringPlan {
  const { lockedAt: _locked, closedAt: _closed, ...rest } = plan;
  void _locked;
  void _closed;
  return {
    ...rest,
    id,
    role: copyRole(plan.role),
    status: "draft",
    copiedFrom: plan.id,
    competencies: plan.competencies.map((c) => ({ ...c })),
    questions: plan.questions.map((q) => ({
      ...q,
      lookFor: [...q.lookFor],
      ...(q.followUps ? { followUps: [...q.followUps] } : {}),
    })),
    stages: plan.stages.map((s) => ({
      ...s,
      questionIds: [...s.questionIds],
      interviewers: [...s.interviewers],
    })),
    createdAt: now,
    updatedAt: now,
  };
}

/** The status set, closing stamping `closedAt` and reopening clearing it. */
export function withStatus(plan: HiringPlan, status: HiringPlanStatus, now: string): HiringPlan {
  if (plan.status === status) return plan;
  const { closedAt: _closed, ...rest } = plan;
  void _closed;
  return status === "closed" ? { ...rest, status, closedAt: now } : { ...rest, status };
}

/** Why a plan can't take one more competency, or null. */
export function competencyRoomProblem(plan: HiringPlan): string | null {
  return plan.competencies.length >= HIRING_MAX.competencies
    ? `A plan has ${HIRING_MAX.competencies} competencies at most.`
    : null;
}

/** Why a plan can't take one more question, or null. */
export function questionRoomProblem(plan: HiringPlan): string | null {
  return plan.questions.length >= HIRING_MAX.questions
    ? `A plan has ${HIRING_MAX.questions} questions at most.`
    : null;
}

/** Why a plan can't take one more stage, or null. */
export function stageRoomProblem(plan: HiringPlan): string | null {
  return plan.stages.length >= HIRING_MAX.stages
    ? `A plan has ${HIRING_MAX.stages} stages at most.`
    : null;
}

/** The plan with a new competency at the end, or why not. */
export function withCompetency(
  plan: HiringPlan,
  values: CompetencyValues & { bankId?: string },
  id: string
): HiringPlan | string {
  const room = competencyRoomProblem(plan);
  if (room) return room;
  const checked = validateCompetency(
    {
      name: values.name,
      why: values.why ?? "",
      weight: values.weight,
      low: values.low ?? "",
      high: values.high ?? "",
    },
    plan.competencies
  );
  if (!checked.ok) return Object.values(checked.errors)[0] ?? "That competency can't be added.";
  return {
    ...plan,
    competencies: [
      ...plan.competencies,
      { id, ...checked.values, ...(values.bankId ? { bankId: values.bankId } : {}) },
    ],
  };
}

/**
 * The plan with one competency changed (a name taken is refused). A field
 * the form gives back as it shows the stored one (the name on one line, an
 * anchor trimmed) keeps the stored text, so a locked plan, whose name,
 * weight and anchors can't change, still takes a change of why it matters
 * when a row was stored with spaces the form trims. `shown` is the row the
 * form followed: only what differs from it is written.
 */
export function withCompetencyChanged(
  plan: HiringPlan,
  id: string,
  edited: CompetencyValues,
  shown?: HiringCompetency
): HiringPlan | string {
  const current = plan.competencies.find((c) => c.id === id);
  if (!current) return "That competency isn't in the plan any more.";
  const values = shown
    ? editedOver(competencyValues(current), competencyValues(shown), edited)
    : edited;
  const checked = validateCompetency(
    {
      name: values.name,
      why: values.why ?? "",
      weight: values.weight,
      low: values.low ?? "",
      high: values.high ?? "",
    },
    plan.competencies.filter((c) => c.id !== id)
  );
  if (!checked.ok) return Object.values(checked.errors)[0] ?? "That change can't be saved.";
  const v = checked.values;
  const { why: _w, low: _l, high: _h, ...kept } = current;
  void _w;
  void _l;
  void _h;
  const anchor = (stored: string | undefined, given: string | undefined) =>
    (stored ?? "").trim() === (given ?? "") ? stored : given;
  const low = anchor(current.low, v.low);
  const high = anchor(current.high, v.high);
  const next: HiringCompetency = {
    ...kept,
    name: oneLine(current.name) === v.name ? current.name : v.name,
    ...(v.why ? { why: v.why } : {}),
    weight: v.weight,
    ...(low ? { low } : {}),
    ...(high ? { high } : {}),
  };
  return { ...plan, competencies: plan.competencies.map((c) => (c.id === id ? next : c)) };
}

/** What removing a competency took, so Undo can put it back where it was. */
export interface RemovedCompetency {
  competency: HiringCompetency;
  index: number;
  questions: { question: HiringQuestion; index: number }[];
  /** Each stage's question ids as they were. */
  stageQuestions: Record<string, string[]>;
}

/** The plan without a competency, its questions, and those questions in the stages. */
export function withoutCompetency(
  plan: HiringPlan,
  id: string
): { plan: HiringPlan; removed: RemovedCompetency } | null {
  const index = plan.competencies.findIndex((c) => c.id === id);
  if (index < 0) return null;
  const questions = plan.questions
    .map((question, i) => ({ question, index: i }))
    .filter((x) => x.question.competencyId === id);
  const gone = new Set(questions.map((x) => x.question.id));
  const stageQuestions = Object.fromEntries(plan.stages.map((s) => [s.id, [...s.questionIds]]));
  return {
    plan: {
      ...plan,
      competencies: plan.competencies.filter((c) => c.id !== id),
      questions: plan.questions.filter((q) => !gone.has(q.id)),
      stages: plan.stages.map((s) => ({
        ...s,
        questionIds: s.questionIds.filter((q) => !gone.has(q)),
      })),
    },
    removed: { competency: plan.competencies[index], index, questions, stageQuestions },
  };
}

/**
 * Undo of `withoutCompetency`: the competency and its questions back at
 * their places in the plan as it is now, and each stage that still exists
 * asking them again (edits made meanwhile are kept). Nothing changes when
 * it is already back, or when the plan has since filled up (with it, the
 * competencies or the questions would pass their caps): nothing added
 * meanwhile is ever dropped to make room.
 */
export function restoreCompetency(plan: HiringPlan, removed: RemovedCompetency): HiringPlan {
  if (plan.competencies.some((c) => c.id === removed.competency.id)) return plan;
  if (plan.competencies.length >= HIRING_MAX.competencies) return plan;
  const missing = removed.questions.filter(
    ({ question }) => !plan.questions.some((q) => q.id === question.id)
  ).length;
  if (plan.questions.length + missing > HIRING_MAX.questions) return plan;
  const competencies = [...plan.competencies];
  competencies.splice(Math.min(removed.index, competencies.length), 0, removed.competency);
  const questions = [...plan.questions];
  for (const { question, index } of removed.questions) {
    if (!questions.some((q) => q.id === question.id)) {
      questions.splice(Math.min(index, questions.length), 0, question);
    }
  }
  const back = new Set(removed.questions.map((x) => x.question.id));
  const stages = plan.stages.map((s) => {
    const before = removed.stageQuestions[s.id];
    if (!before) return s;
    // Its questions come back only while the stage has room for them.
    const room = Math.max(0, HIRING_MAX.stageQuestions - s.questionIds.length);
    const returning = new Set(
      before.filter((id) => back.has(id) && !s.questionIds.includes(id)).slice(0, room)
    );
    const ids = before.filter((id) => s.questionIds.includes(id) || returning.has(id));
    const extra = s.questionIds.filter((id) => !ids.includes(id));
    return { ...s, questionIds: [...ids, ...extra] };
  });
  return { ...plan, competencies, questions, stages };
}

/** A question to add, as typed, drafted or taken from the bank. */
export interface NewQuestion {
  text: string;
  kind: HiringQuestionKind;
  lookFor: readonly string[];
  followUps?: readonly string[];
  bankId?: string;
}

/** The words two questions share, for spotting one that is already in the plan. */
const questionKey = (text: string) => oneLine(text).toLowerCase();

/**
 * The plan with questions added to a competency, as many as fit, each cut
 * to its caps; a question already in the plan (same words, or the same bank
 * question) is skipped. Returns the ids added and how many were skipped, or
 * why nothing could be added.
 */
export function withQuestions(
  plan: HiringPlan,
  competencyId: string,
  items: readonly NewQuestion[],
  newId: () => string
): { plan: HiringPlan; added: string[]; skipped: number } | string {
  if (!plan.competencies.some((c) => c.id === competencyId)) {
    return "That competency isn't in the plan any more.";
  }
  const room = questionRoomProblem(plan);
  if (room) return room;
  const texts = new Set(plan.questions.map((q) => questionKey(q.text)));
  const banked = new Set(plan.questions.flatMap((q) => (q.bankId ? [q.bankId] : [])));
  const added: HiringQuestion[] = [];
  let skipped = 0;
  for (const item of items) {
    const text = cut(oneLine(item.text ?? ""), HIRING_MAX.question);
    const lookFor = (item.lookFor ?? [])
      .map((l) => cut(oneLine(l), HIRING_MAX.line))
      .filter(Boolean)
      .slice(0, HIRING_MAX.lookFors);
    const followUps = (item.followUps ?? [])
      .map((l) => cut(oneLine(l), HIRING_MAX.line))
      .filter(Boolean)
      .slice(0, HIRING_MAX.followUps);
    const kind = oneOf(HIRING_QUESTION_KINDS, item.kind, "past");
    if (
      !text ||
      lookFor.length === 0 ||
      texts.has(questionKey(text)) ||
      (item.bankId && banked.has(item.bankId)) ||
      plan.questions.length + added.length >= HIRING_MAX.questions
    ) {
      skipped++;
      continue;
    }
    texts.add(questionKey(text));
    if (item.bankId) banked.add(item.bankId);
    added.push({
      id: newId(),
      competencyId,
      text,
      kind,
      lookFor,
      ...(followUps.length > 0 ? { followUps } : {}),
      ...(item.bankId && isId(item.bankId) ? { bankId: item.bankId } : {}),
    });
  }
  if (added.length === 0) {
    if (items.length === 0 || plan.questions.length >= HIRING_MAX.questions) {
      return questionRoomProblem(plan) ?? "Nothing to add.";
    }
    return items.length === 1
      ? "That question is already in the plan."
      : "Those questions are already in the plan.";
  }
  return {
    plan: { ...plan, questions: [...plan.questions, ...added] },
    added: added.map((q) => q.id),
    skipped,
  };
}

/** The plan without these questions, in the plan and in its stages (Undo of an add). */
export function withoutQuestionIds(plan: HiringPlan, ids: readonly string[]): HiringPlan {
  const gone = new Set(ids);
  if (!plan.questions.some((q) => gone.has(q.id))) return plan;
  return {
    ...plan,
    questions: plan.questions.filter((q) => !gone.has(q.id)),
    stages: plan.stages.map((s) => ({
      ...s,
      questionIds: s.questionIds.filter((id) => !gone.has(id)),
    })),
  };
}

/**
 * The plan with one question changed; new words drop its bank id (it is no
 * longer the bank's; a change of case or spacing keeps it). Words and
 * look-fors the form gives back as it shows the stored ones (spaces aside)
 * keep the stored text, so a locked plan still takes a change of follow-ups.
 * `shown` as in `withCompetencyChanged`.
 */
export function withQuestionChanged(
  plan: HiringPlan,
  id: string,
  edited: QuestionValues,
  shown?: HiringQuestion
): HiringPlan | string {
  const current = plan.questions.find((q) => q.id === id);
  if (!current) return "That question isn't in the plan any more.";
  const values = shown
    ? editedOver(questionValues(current), questionValues(shown), edited)
    : edited;
  const checked = validateQuestion({
    text: values.text,
    kind: values.kind,
    lookFor: values.lookFor.join("\n"),
    followUps: values.followUps.join("\n"),
  });
  if (!checked.ok) return Object.values(checked.errors)[0] ?? "That change can't be saved.";
  const v = checked.values;
  const sameWords = questionKey(v.text) === questionKey(current.text);
  if (
    !sameWords &&
    plan.questions.some((q) => q.id !== id && questionKey(q.text) === questionKey(v.text))
  ) {
    return "That question is already in the plan.";
  }
  const { followUps: _f, bankId, ...kept } = current;
  void _f;
  const stored = splitLines(current.lookFor.join("\n"));
  const sameLookFor =
    stored.length === v.lookFor.length && stored.every((l, i) => l === v.lookFor[i]);
  const next: HiringQuestion = {
    ...kept,
    text: oneLine(current.text) === v.text ? current.text : v.text,
    kind: v.kind,
    lookFor: sameLookFor ? current.lookFor : v.lookFor,
    ...(v.followUps.length > 0 ? { followUps: v.followUps } : {}),
    ...(sameWords && bankId ? { bankId } : {}),
  };
  return { ...plan, questions: plan.questions.map((q) => (q.id === id ? next : q)) };
}

/** What removing a question took, for Undo. */
export interface RemovedQuestion {
  question: HiringQuestion;
  index: number;
  stageQuestions: Record<string, string[]>;
}

/** The plan without a question, and without it in any stage. */
export function withoutQuestion(
  plan: HiringPlan,
  id: string
): { plan: HiringPlan; removed: RemovedQuestion } | null {
  const index = plan.questions.findIndex((q) => q.id === id);
  if (index < 0) return null;
  return {
    plan: {
      ...plan,
      questions: plan.questions.filter((q) => q.id !== id),
      stages: plan.stages.map((s) => ({
        ...s,
        questionIds: s.questionIds.filter((q) => q !== id),
      })),
    },
    removed: {
      question: plan.questions[index],
      index,
      stageQuestions: Object.fromEntries(plan.stages.map((s) => [s.id, [...s.questionIds]])),
    },
  };
}

/** Undo of `withoutQuestion`: back in its place, while its competency is still there. */
export function restoreQuestion(plan: HiringPlan, removed: RemovedQuestion): HiringPlan {
  const { question } = removed;
  if (plan.questions.some((q) => q.id === question.id)) return plan;
  if (!plan.competencies.some((c) => c.id === question.competencyId)) return plan;
  if (plan.questions.length >= HIRING_MAX.questions) return plan;
  const questions = [...plan.questions];
  questions.splice(Math.min(removed.index, questions.length), 0, question);
  const stages = plan.stages.map((s) => {
    const before = removed.stageQuestions[s.id];
    if (!before?.includes(question.id) || s.questionIds.length >= HIRING_MAX.stageQuestions) {
      return s;
    }
    const at = Math.min(before.indexOf(question.id), s.questionIds.length);
    const ids = [...s.questionIds];
    ids.splice(at, 0, question.id);
    return { ...s, questionIds: ids };
  });
  return { ...plan, questions, stages };
}

/** The plan with a new stage at the end, or why not. */
export function withStage(plan: HiringPlan, values: StageValues, id: string): HiringPlan | string {
  const room = stageRoomProblem(plan);
  if (room) return room;
  return { ...plan, stages: [...plan.stages, { id, ...values }] };
}

/** The plan with one stage changed; `shown` as in `withCompetencyChanged`. */
export function withStageChanged(
  plan: HiringPlan,
  id: string,
  edited: StageValues,
  shown?: HiringStage
): HiringPlan | string {
  const current = plan.stages.find((s) => s.id === id);
  if (!current) return "That stage isn't in the plan any more.";
  const values = shown ? editedOver(stageValues(current), stageValues(shown), edited) : edited;
  return { ...plan, stages: plan.stages.map((s) => (s.id === id ? { id, ...values } : s)) };
}

/** What removing a stage took, for Undo. */
export interface RemovedStage {
  stage: HiringStage;
  index: number;
}

export function withoutStage(
  plan: HiringPlan,
  id: string
): { plan: HiringPlan; removed: RemovedStage } | null {
  const index = plan.stages.findIndex((s) => s.id === id);
  if (index < 0) return null;
  return {
    plan: { ...plan, stages: plan.stages.filter((s) => s.id !== id) },
    removed: { stage: plan.stages[index], index },
  };
}

/** Undo of `withoutStage`: back in its place, asking only questions still in the plan. */
export function restoreStage(plan: HiringPlan, removed: RemovedStage): HiringPlan {
  if (plan.stages.some((s) => s.id === removed.stage.id)) return plan;
  if (plan.stages.length >= HIRING_MAX.stages) return plan;
  const known = new Set(plan.questions.map((q) => q.id));
  const stages = [...plan.stages];
  stages.splice(Math.min(removed.index, stages.length), 0, {
    ...removed.stage,
    questionIds: removed.stage.questionIds.filter((id) => known.has(id)),
  });
  return { ...plan, stages };
}
