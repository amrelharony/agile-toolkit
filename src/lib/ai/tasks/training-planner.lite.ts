/**
 * Training Planner's AI tasks, the lite half pages import (no zod; the
 * defs, with their schemas, are `training-planner.ts` and load on first AI
 * use): the caps, the inputs a plan makes, the answers without AI, and one
 * ref per task.
 *
 *   - training-planner.outline: module titles and minutes for a plan, from
 *     its title, who it's for, its length, its objectives and the module
 *     titles it has. Without AI: one module per objective (or one named
 *     after the plan), the minutes split evenly in steps of 5.
 *   - training-planner.draft_module: an activity, minutes and maybe a tool
 *     for each of a module's four parts. Without AI: each part's default
 *     idea, with the default split, leaving out parts already planned.
 *
 * No input holds a ROTI answer or count, a delivery note, a name or a room
 * answer. Each fallback throws on input its schema would refuse.
 */

import { lazyAiTask } from "../task-ref";
import {
  FOUR_CS,
  type FourC,
  type TrainingModule,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";
import { defaultIdea } from "@/lib/training/ideas";
import { MODULE_MINUTES_MIN, moduleMinutes, splitMinutes } from "@/lib/training/model";
import { cutText } from "@/lib/utils/cut-text";
import type {
  DraftModuleInput,
  DraftModuleOutput,
  OutlineInput,
  OutlineOutput,
} from "./training-planner";
export type {
  DraftModuleInput,
  DraftModuleOutput,
  OutlineInput,
  OutlineOutput,
} from "./training-planner";

export const OUTLINE_TASK_ID = "training-planner.outline";
export const DRAFT_MODULE_TASK_ID = "training-planner.draft_module";

/** The plan's title, who it's for, an objective, a module's title: at most this many characters. */
export const TRAINING_AI_TEXT_MAX = 200;
export const TRAINING_AI_OBJECTIVES_MAX = 6;
/** The module titles already there, sent so the outline skips them. */
export const TRAINING_AI_EXISTING_MAX = 12;
/** The time you have, as the outline takes it. */
export const OUTLINE_MINUTES_MIN = 15;
export const OUTLINE_MINUTES_MAX = 960;
/** An outlined module: its title, its minutes. */
export const OUTLINE_TITLE_MAX = 120;
export const OUTLINE_MODULES_MAX = 12;
/** A module's minutes, as the draft takes them (the button is off under 5). */
export const DRAFT_MINUTES_MIN = MODULE_MINUTES_MIN;
export const DRAFT_MINUTES_MAX = 240;
/** What a part says now, cut to this many characters. */
export const DRAFT_EXISTING_MAX = 200;
/** A drafted part's activity, and its tool id. */
export const DRAFT_ACTIVITY_MAX = 300;
export const DRAFT_TOOL_MAX = 40;
/** The length the outline asks about when the plan has none set. */
export const OUTLINE_DEFAULT_MINUTES = 90;

const cut = (s: string, max: number) => cutText(s.replace(/\s+/g, " ").trim(), max).trimEnd();
const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/* ── Inputs a plan makes ────────────────────────────────────────────── */

/** The objectives an outline sends, in the order sent: cut, blank ones left out, at most the cap. */
function sentObjectives(plan: TrainingPlan): { id: string; text: string }[] {
  return plan.objectives
    .map((o) => ({ id: o.id, text: cut(o.text, TRAINING_AI_TEXT_MAX) }))
    .filter((o) => o.text)
    .slice(0, TRAINING_AI_OBJECTIVES_MAX);
}

/**
 * The ids of the objectives `outlineInputFor(plan)` sends, in the same
 * order: an answer's `serves` indexes point into this list, so a page keeps
 * it with the answer and maps them through it, not through the plan as it
 * is when a suggestion is accepted.
 */
export function outlineObjectiveIdsFor(plan: TrainingPlan): string[] {
  return sentObjectives(plan).map((o) => o.id);
}

/** The outline's input for `plan`: its title, who it's for, its length, objectives and module titles. */
export function outlineInputFor(plan: TrainingPlan): OutlineInput {
  const minutes = Math.min(
    OUTLINE_MINUTES_MAX,
    Math.max(OUTLINE_MINUTES_MIN, plan.minutes ?? OUTLINE_DEFAULT_MINUTES)
  );
  const audience = cut(plan.audience ?? "", TRAINING_AI_TEXT_MAX);
  return {
    title: cut(plan.title, TRAINING_AI_TEXT_MAX),
    ...(audience ? { audience } : {}),
    minutes,
    objectives: sentObjectives(plan).map((o) => o.text),
    existing: plan.modules
      .map((m) => cut(m.title, TRAINING_AI_TEXT_MAX))
      .filter(Boolean)
      .slice(0, TRAINING_AI_EXISTING_MAX),
  };
}

/**
 * The module draft's input for `module` of `plan`: the plan's title and who
 * it's for, this module's title, minutes and the objectives it serves, and
 * what its parts say now.
 */
export function draftModuleInputFor(plan: TrainingPlan, module: TrainingModule): DraftModuleInput {
  const audience = cut(plan.audience ?? "", TRAINING_AI_TEXT_MAX);
  const serves = new Set(module.serves ?? []);
  return {
    title: cut(plan.title, TRAINING_AI_TEXT_MAX),
    ...(audience ? { audience } : {}),
    module: cut(module.title, TRAINING_AI_TEXT_MAX) || "Module",
    objectives: plan.objectives
      .filter((o) => serves.has(o.id))
      .map((o) => cut(o.text, TRAINING_AI_TEXT_MAX))
      .filter(Boolean)
      .slice(0, TRAINING_AI_OBJECTIVES_MAX),
    minutes: Math.min(DRAFT_MINUTES_MAX, moduleMinutes(module)),
    existing: module.parts
      .filter((p) => p.activity.trim())
      .map((p) => ({ c: p.c, activity: cut(p.activity, DRAFT_EXISTING_MAX) })),
  };
}

/* ── Answers without AI ─────────────────────────────────────────────── */

const isText = (v: unknown, max: number, min = 0): v is string =>
  typeof v === "string" && v.trim().length >= min && v.length <= max;
const isWhole = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const textList = (v: unknown, max: number, each: number) =>
  Array.isArray(v) && v.length <= max && v.every((s) => isText(s, each, 1));

/** Throw on an input the outline's schema refuses. */
function checkOutline(i: OutlineInput): void {
  if (
    !isText(i.title, TRAINING_AI_TEXT_MAX, 1) ||
    (i.audience !== undefined && !isText(i.audience, TRAINING_AI_TEXT_MAX)) ||
    !isWhole(i.minutes, OUTLINE_MINUTES_MIN, OUTLINE_MINUTES_MAX) ||
    !textList(i.objectives, TRAINING_AI_OBJECTIVES_MAX, TRAINING_AI_TEXT_MAX) ||
    !textList(i.existing, TRAINING_AI_EXISTING_MAX, TRAINING_AI_TEXT_MAX)
  ) {
    throw new Error("The outline's input is out of range.");
  }
}

/**
 * The outline without AI: one module per objective, titled with the
 * objective (cut to 120), or one module named after the plan; never a title
 * the plan already has. The minutes are split evenly in steps of 5, each
 * 5 to 240, so a 960-minute plan with one objective gets a 240-minute module.
 */
export function outlineFallback(input: OutlineInput): OutlineOutput {
  checkOutline(input);
  const taken = new Set(input.existing.map(key));
  const wanted: { title: string; serves: number[] }[] =
    input.objectives.length > 0
      ? input.objectives.map((o, i) => ({ title: cut(o, OUTLINE_TITLE_MAX), serves: [i] }))
      : [{ title: cut(input.title, OUTLINE_TITLE_MAX), serves: [] }];
  const fresh = wanted.filter((w) => w.title && !taken.has(key(w.title)));
  const count = Math.max(1, wanted.length);
  const each = Math.min(
    DRAFT_MINUTES_MAX,
    Math.max(DRAFT_MINUTES_MIN, Math.floor(input.minutes / count / 5) * 5)
  );
  return {
    modules: fresh.slice(0, OUTLINE_MODULES_MAX).map((w) => ({
      title: w.title,
      minutes: each,
      serves: w.serves,
    })),
  };
}

/** Throw on an input the module draft's schema refuses. */
function checkDraft(i: DraftModuleInput): void {
  const parts = Array.isArray(i.existing) ? i.existing : null;
  if (
    !isText(i.title, TRAINING_AI_TEXT_MAX) ||
    (i.audience !== undefined && !isText(i.audience, TRAINING_AI_TEXT_MAX)) ||
    !isText(i.module, TRAINING_AI_TEXT_MAX, 1) ||
    !textList(i.objectives, TRAINING_AI_OBJECTIVES_MAX, TRAINING_AI_TEXT_MAX) ||
    !isWhole(i.minutes, DRAFT_MINUTES_MIN, DRAFT_MINUTES_MAX) ||
    !parts ||
    parts.length > FOUR_CS.length ||
    parts.some((p) => !FOUR_CS.includes(p.c) || !isText(p.activity, DRAFT_EXISTING_MAX))
  ) {
    throw new Error("The module draft's input is out of range.");
  }
}

/** An idea as one line of activity: its label, then how it runs. */
function ideaActivity(c: FourC): { activity: string; tool?: string } {
  const idea = defaultIdea(c);
  const join = /[.?!:]$/.test(idea.label) ? " " : ". ";
  return {
    activity: cut(`${idea.label}${join}${idea.how}`, DRAFT_ACTIVITY_MAX),
    ...(idea.tool ? { tool: idea.tool } : {}),
  };
}

/**
 * The parts without AI: each part's default idea with the default split of
 * the module's minutes, leaving out the parts that already say something.
 */
export function draftModuleFallback(input: DraftModuleInput): DraftModuleOutput {
  checkDraft(input);
  const planned = new Set(input.existing.filter((p) => p.activity.trim()).map((p) => p.c));
  const split = splitMinutes(input.minutes);
  return {
    parts: FOUR_CS.flatMap((c, i) =>
      planned.has(c) ? [] : [{ c, minutes: split[i], ...ideaActivity(c) }]
    ),
  };
}

/* ── The refs ───────────────────────────────────────────────────────── */

export const trainingOutlineTask = lazyAiTask<OutlineInput, OutlineOutput>(
  { id: OUTLINE_TASK_ID, toolId: "training-planner", fallback: outlineFallback },
  () => import("./training-planner").then((m) => m.trainingOutlineTask)
);

export const trainingDraftModuleTask = lazyAiTask<DraftModuleInput, DraftModuleOutput>(
  { id: DRAFT_MODULE_TASK_ID, toolId: "training-planner", fallback: draftModuleFallback },
  () => import("./training-planner").then((m) => m.trainingDraftModuleTask)
);
