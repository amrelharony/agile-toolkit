/**
 * Coaching Studio's talk tasks, the lite half pages import (no zod; the
 * defs, with their schemas, are `coaching-studio.ts` and load on first AI
 * use): the caps, the two fallbacks and one ref per task. Talk it through
 * loads only this module; the practice tasks are their own trio
 * (`coaching-practice`), so the talk never loads the practice's scripts.
 *
 * Without AI, the talk asks the guide's own questions in order (two a step,
 * up to four in Clean Language's exploring step, fewer where a model's
 * steps would pass the 8-question cap, each only once), always leaving room
 * to reach the commitment step, and sums up by putting each answer under
 * the step its question was on.
 */

import { lazyAiTask } from "../task-ref";
import { COACH_FORMATS, FRAME_MARK, fillFrame, type CoachStepDef } from "@/lib/coaching/models";
import { situationById, situationFor } from "@/lib/coaching/situations";
import { mayNeedSupport } from "@/lib/coaching/support";
import { COACH_MODELS, COACHING_MAX, type CoachModel } from "@/lib/stores/workspace-types";
import type {
  NextQuestionInput,
  NextQuestionOutput,
  SumUpInput,
  SumUpOutput,
} from "./coaching-studio";
export type {
  NextQuestionInput,
  NextQuestionOutput,
  SumUpInput,
  SumUpOutput,
} from "./coaching-studio";

/** The talk's caps (the defs' schemas hold the same numbers). */
export const COACH_TALK_MAX = {
  /** What's going on. */
  about: COACHING_MAX.about,
  /** The words a Clean Language question asks about. */
  focus: 120,
  /** One turn of the talk: a question, or your answer. */
  turn: 600,
  /** Turns sent: 8 questions and 8 answers. */
  turns: 16,
  /** Questions in one talk. */
  questions: 8,
  /** One question back. */
  question: 280,
  /** What a question is for. */
  why: 160,
  /** A step id. */
  step: 32,
  /** One summed-up line. */
  line: 200,
  /** Summed-up lines in all. */
  lines: 20,
  /** Summed-up lines a step. */
  perStep: 4,
  /** Tools that might help. */
  tools: 3,
  /** A tool id. */
  toolId: 40,
} as const;

/** What the last question of a talk asks, past the last step. */
export const TAKE_AWAY_QUESTION = "What will you take from this talk?";

/* ── Shared helpers ─────────────────────────────────────────────────── */

/** A line's text for comparing: case and spaces don't count (the sectioned kit's lineKey). */
const keyOf = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Text cut to `max` characters, ending in "…" when it was longer. */
function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Text cut to `max` at the end of a sentence where one ends far enough in,
 * else at a word, ending in "…".
 */
export function cutAtSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const ends = Array.from(head.matchAll(/[.!?](?=\s|$)/g));
  const last = ends.length > 0 ? (ends[ends.length - 1].index as number) + 1 : -1;
  if (last >= max / 3) return head.slice(0, last).trimEnd();
  const space = head.lastIndexOf(" ", max - 1);
  return `${head.slice(0, space > max / 3 ? space : max - 1).trimEnd()}…`;
}

/** Throw on input the schema would refuse, so a fallback never answers it. */
function talkProblem(input: {
  model?: unknown;
  about?: unknown;
  turns?: unknown;
}): asserts input is { model: CoachModel; about: string; turns: SumUpInput["turns"] } {
  if (!(COACH_MODELS as readonly unknown[]).includes(input.model)) {
    throw new Error("The talk needs a coaching model.");
  }
  if (typeof input.about !== "string" || !input.about.trim()) {
    throw new Error("The talk needs what's going on.");
  }
  if (!Array.isArray(input.turns) || input.turns.length > COACH_TALK_MAX.turns) {
    throw new Error("The talk's turns don't read.");
  }
}

/** The model's steps, in order. */
const stepsOf = (model: CoachModel): readonly CoachStepDef[] => COACH_FORMATS[model].sections;

/** Whether `stepId` is one of the model's own steps. */
export const isModelStep = (model: CoachModel, stepId: string | undefined): stepId is string =>
  typeof stepId === "string" && stepsOf(model).some((s) => s.id === stepId);

/** The step a talk starts on: the model's lead step. */
export function firstStep(model: CoachModel): string {
  const f = COACH_FORMATS[model];
  return isModelStep(model, f.lead) ? f.lead : f.sections[0].id;
}

/* ── coaching-studio.next_question ──────────────────────────────────── */

/**
 * Questions each step gets without AI before the talk moves on, fitted to
 * the talk's COACH_TALK_MAX.questions: two a step (four in Clean Language's
 * exploring step); where that comes to more than the cap (OSKAR's six steps
 * make 12), the steps other than the commitment step drop to one, last
 * first, so a talk the guide asks reaches every step. GROW (4 × 2) and
 * Clean Language (2 + 4 + 2) fit as they are.
 */
export function stepQuotas(model: CoachModel): ReadonlyMap<string, number> {
  const steps = stepsOf(model);
  const quota = steps.map((s) => (model === "clean" && s.id === "explore" ? 4 : 2));
  let total = quota.reduce((a, b) => a + b, 0);
  let cut = true;
  while (cut && total > COACH_TALK_MAX.questions) {
    cut = false;
    for (let i = steps.length - 1; i >= 0 && total > COACH_TALK_MAX.questions; i--) {
      if (steps[i].commitment || quota[i] <= 1) continue;
      quota[i] -= 1;
      total -= 1;
      cut = true;
    }
  }
  return new Map(steps.map((s, i) => [s.id, quota[i]]));
}

/** Whether a question from `frame` was asked already, whatever words filled its "{X}". */
function askedAlready(frame: string, asked: readonly string[]): boolean {
  const re = new RegExp(
    `^${frame
      .split(FRAME_MARK)
      .map((p) => escape(keyOf(p)))
      .join("[\\s\\S]*")}$`
  );
  return asked.some((q) => re.test(keyOf(q)));
}

/**
 * The words a Clean Language question asks about: the words picked, else
 * the last 2 to 6 words said (the last sentence's, without its end mark),
 * cut to the focus cap.
 */
export function cleanFocus(focus: string | undefined, said: string): string {
  const picked = oneLine(focus ?? "");
  if (picked) return cut(picked, COACH_TALK_MAX.focus);
  const text = oneLine(said);
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim());
  const lastSentence = (sentences[sentences.length - 1] ?? text).split(" ");
  const words = lastSentence.length >= 2 ? lastSentence : text.split(" ");
  const chunk = words
    .slice(-6)
    .join(" ")
    .replace(/^[“"'‘(]+|[.!?…,;:”"'’)]+$/g, "")
    .trim();
  return cut(chunk, COACH_TALK_MAX.focus);
}

/**
 * The next question without AI: the guide's own, in order, each once, at
 * most `stepQuotas` a step. Before the commitment step, a step asks only
 * while the questions left after it still give one to each step up to the
 * commitment step, so a talk that has used many questions (Amr's, before
 * the AI paused) still reaches its actions within COACH_TALK_MAX.questions.
 */
export function nextQuestionFallback(input: NextQuestionInput): NextQuestionOutput {
  talkProblem(input);
  const { model, turns } = input;
  if (!isModelStep(model, input.step)) throw new Error("The step isn't one of the model's.");
  const steps = stepsOf(model);
  const quotas = stepQuotas(model);
  const coach = turns.filter((t) => t.role === "coach");
  const asked = coach.map((t) => t.text);
  const lastSaid = [...turns].reverse().find((t) => t.role === "me")?.text ?? input.about;
  const words = model === "clean" ? cleanFocus(input.focus, lastSaid) : "";
  const concern = mayNeedSupport(lastSaid);
  const from = steps.findIndex((s) => s.id === input.step);
  const commit = steps.findIndex((s) => s.commitment);
  /** Questions the talk has left, this one included. */
  const left = COACH_TALK_MAX.questions - coach.length;
  for (let i = from; i < steps.length; i++) {
    const def = steps[i];
    const onStep = coach.filter((t) => t.step === def.id).length;
    if (onStep >= (quotas.get(def.id) ?? 1)) continue;
    if (i < commit && left - 1 < commit - i) continue;
    const frame = def.questions.find((q) => !askedAlready(q, asked));
    if (!frame) continue;
    return {
      question: cut(model === "clean" ? fillFrame(frame, words) : frame, COACH_TALK_MAX.question),
      step: def.id,
      why: cut(def.purpose, COACH_TALK_MAX.why),
      finish: false,
      concern,
    };
  }
  return {
    question: TAKE_AWAY_QUESTION,
    step: steps[steps.length - 1].id,
    why: "Close the talk with what you'll keep from it.",
    finish: true,
    concern,
  };
}

export const coachNextQuestionTask = lazyAiTask<NextQuestionInput, NextQuestionOutput>(
  {
    id: "coaching-studio.next_question",
    toolId: "coaching-studio",
    fallback: nextQuestionFallback,
  },
  () => import("./coaching-studio").then((m) => m.coachNextQuestionTask)
);

/* ── coaching-studio.sum_up ─────────────────────────────────────────── */

/**
 * The person's own answers as lines under the guide's steps, without AI:
 * each answer goes under the step of the question before it, cut at a
 * sentence end to the line cap, each once, at most COACH_TALK_MAX.perStep a
 * step and COACH_TALK_MAX.lines in all. The tools are the starter's, else
 * those of the starter whose words "What's going on" holds most.
 */
export function sumUpFallback(input: SumUpInput): SumUpOutput {
  talkProblem(input);
  const { model, turns } = input;
  if (!turns.some((t) => t.role === "me")) throw new Error("Answer at least one question first.");
  let step = firstStep(model);
  const perStep = new Map<string, number>();
  const seen = new Set<string>();
  const lines: SumUpOutput["lines"] = [];
  for (const t of turns) {
    if (t.role === "coach") {
      if (isModelStep(model, t.step)) step = t.step;
      continue;
    }
    const at = isModelStep(model, t.step) ? t.step : step;
    const text = cutAtSentence(oneLine(t.text), COACH_TALK_MAX.line);
    const key = keyOf(text);
    if (!text || seen.has(key)) continue;
    const n = perStep.get(at) ?? 0;
    if (n >= COACH_TALK_MAX.perStep || lines.length >= COACH_TALK_MAX.lines) continue;
    seen.add(key);
    perStep.set(at, n + 1);
    lines.push({ step: at, text });
  }
  const starter = situationById(input.kind) ?? situationFor(input.about);
  return { lines, tools: [...(starter?.tools ?? [])].slice(0, COACH_TALK_MAX.tools) };
}

export const coachSumUpTask = lazyAiTask<SumUpInput, SumUpOutput>(
  { id: "coaching-studio.sum_up", toolId: "coaching-studio", fallback: sumUpFallback },
  () => import("./coaching-studio").then((m) => m.coachSumUpTask)
);
