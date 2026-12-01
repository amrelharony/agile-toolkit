/**
 * The Hiring Kit's AI tasks, the lite half pages import (no zod; the defs,
 * with their schemas, are `hiring-kit.ts` and load on first AI use): the
 * caps, the input builders, the answers without AI, the page's filters on
 * an answer, and the refs.
 *
 *   hiring-kit.draft_questions   the role, its template and summary, one
 *                                competency (why and anchors) and the
 *                                plan's question texts → up to 6 questions.
 *                                Without AI: the bank's questions for the
 *                                competency, else the role's.
 *   hiring-kit.review_questions  the role and the plan's questions (id and
 *                                words) → the ones with an issue, at most
 *                                20, each with an optional rewrite. Without
 *                                AI: the question checks' flags.
 *
 * No input holds a candidate, an interviewer, a note or a score: only the
 * plan's role, summary, competencies and questions (HIRING_QUESTIONS_AI_LINE
 * and HIRING_REVIEW_AI_LINE say so beside the buttons).
 */

import { lazyAiTask } from "../task-ref";
import {
  HIRING_QUESTION_KINDS,
  HIRING_ROLE_TEMPLATES,
  type HiringCompetency,
  type HiringPlan,
  type HiringQuestionKind,
} from "@/lib/stores/workspace-types";
import {
  HIRING_QUESTION_FLAGS,
  asksBeyondWork,
  questionFlags,
  type HiringQuestionFlag,
} from "@/lib/hiring/flags";
import { bankCompetencyFor, bankFor, bankForTemplate } from "@/lib/hiring/bank";
import { HIRING_MAX } from "@/lib/hiring/model";
import type {
  HiringDraftQuestionsInput,
  HiringDraftQuestionsOutput,
  HiringReviewQuestionsInput,
  HiringReviewQuestionsOutput,
} from "./hiring-kit";
export type {
  HiringDraftQuestionsInput,
  HiringDraftQuestionsOutput,
  HiringReviewQuestionsInput,
  HiringReviewQuestionsOutput,
} from "./hiring-kit";

/** The tasks' caps, the plan's own. */
export const HIRING_AI_CAPS = {
  role: HIRING_MAX.role,
  summary: HIRING_MAX.summary,
  name: HIRING_MAX.competencyName,
  why: HIRING_MAX.why,
  line: HIRING_MAX.line,
  text: HIRING_MAX.question,
  existing: HIRING_MAX.questions,
  kinds: HIRING_QUESTION_KINDS.length,
  /** Questions one draft suggests, at most. */
  drafted: 6,
  lookFor: HIRING_MAX.lookFors,
  followUps: 2,
  id: HIRING_MAX.id,
  /** Reviews one answer lists, at most. */
  reviews: 20,
  issues: 4,
} as const;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const cut = (s: string, max: number) => {
  if (s.length <= max) return s;
  const c = s.slice(0, max);
  const last = c.charCodeAt(c.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? c.slice(0, -1) : c;
};
/** A question's words as a key, so a repeat is spotted whatever its spacing or case. */
const key = (text: string) => oneLine(text).toLowerCase();

/* ── draft_questions ───────────────────────────────────────────────── */

/**
 * The draft's input for one competency of a plan: the role, template and
 * summary, the competency's name, why and anchors, and every question text
 * in the plan (so the answer doesn't repeat them). Never interviewers.
 */
export function draftQuestionsInput(
  plan: Pick<HiringPlan, "role" | "template" | "summary" | "questions">,
  competency: Pick<HiringCompetency, "name" | "why" | "low" | "high">,
  kinds?: readonly HiringQuestionKind[]
): HiringDraftQuestionsInput {
  return {
    role: cut(oneLine(plan.role), HIRING_AI_CAPS.role),
    template: plan.template,
    summary: cut((plan.summary ?? "").trim(), HIRING_AI_CAPS.summary),
    competency: {
      name: cut(oneLine(competency.name), HIRING_AI_CAPS.name),
      why: cut((competency.why ?? "").trim(), HIRING_AI_CAPS.why),
      low: cut((competency.low ?? "").trim(), HIRING_AI_CAPS.line),
      high: cut((competency.high ?? "").trim(), HIRING_AI_CAPS.line),
    },
    ...(kinds && kinds.length > 0 ? { kinds: Array.from(new Set(kinds)) } : {}),
    existing: plan.questions
      .slice(0, HIRING_AI_CAPS.existing)
      .map((q) => cut(q.text, HIRING_AI_CAPS.text)),
  };
}

const isText = (v: unknown, min: number, max: number) =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

/** The draft schema's checks, without zod: input it would refuse throws. */
function checkedDraft(i: HiringDraftQuestionsInput): HiringDraftQuestionsInput {
  const c = i?.competency;
  const ok =
    isText(i?.role, 1, HIRING_AI_CAPS.role) &&
    (HIRING_ROLE_TEMPLATES as readonly unknown[]).includes(i.template) &&
    isText(i.summary, 0, HIRING_AI_CAPS.summary) &&
    typeof c === "object" &&
    c !== null &&
    isText(c.name, 1, HIRING_AI_CAPS.name) &&
    isText(c.why, 0, HIRING_AI_CAPS.why) &&
    isText(c.low, 0, HIRING_AI_CAPS.line) &&
    isText(c.high, 0, HIRING_AI_CAPS.line) &&
    (i.kinds === undefined ||
      (Array.isArray(i.kinds) &&
        i.kinds.length <= HIRING_AI_CAPS.kinds &&
        i.kinds.every((k) => (HIRING_QUESTION_KINDS as readonly unknown[]).includes(k)))) &&
    Array.isArray(i.existing) &&
    i.existing.length <= HIRING_AI_CAPS.existing &&
    i.existing.every((t) => isText(t, 0, HIRING_AI_CAPS.text));
  if (!ok) throw new Error("The Hiring Kit's questions need a role and a competency.");
  return i;
}

/**
 * Questions without AI: the bank's questions for the competency (by name,
 * or the template competency sharing most words with it), else the role's
 * template questions; the kinds asked for first when some are given; less
 * the plan's own questions; at most 6. Empty when the bank has nothing for
 * a blank template's own competency.
 */
export function fallbackDraftQuestions(
  input: HiringDraftQuestionsInput
): HiringDraftQuestionsOutput {
  const i = checkedDraft(input);
  const have = new Set(i.existing.map(key));
  const fresh = <T extends { text: string }>(qs: readonly T[]) =>
    qs.filter((q) => !have.has(key(q.text)));
  const match = bankCompetencyFor({ name: i.competency.name }, i.template);
  let pool = match ? fresh(bankFor(match.bankId)) : [];
  if (pool.length === 0) pool = fresh(bankForTemplate(i.template));
  const kinds = new Set(i.kinds ?? []);
  if (kinds.size > 0) {
    pool = [...pool.filter((q) => kinds.has(q.kind)), ...pool.filter((q) => !kinds.has(q.kind))];
  }
  return {
    questions: pool.slice(0, HIRING_AI_CAPS.drafted).map((q) => ({
      text: q.text,
      kind: q.kind,
      lookFor: q.lookFor.slice(0, HIRING_AI_CAPS.lookFor),
      ...(q.followUps && q.followUps.length > 0
        ? { followUps: q.followUps.slice(0, HIRING_AI_CAPS.followUps) }
        : {}),
    })),
  };
}

/** One drafted question, as the page offers it. */
export type DraftedQuestion = HiringDraftQuestionsOutput["questions"][number];

/**
 * What the page offers from a draft: a question that asks about something
 * that isn't the work, in its words, what to listen for or a follow-up, is
 * dropped (`dropped` counts them, for the line that says so), and so are
 * repeats of the plan's own questions.
 */
export function keptDrafts(
  output: HiringDraftQuestionsOutput,
  existing: readonly string[]
): { questions: DraftedQuestion[]; dropped: number } {
  const have = new Set(existing.map(key));
  let dropped = 0;
  const questions: DraftedQuestion[] = [];
  for (const q of output.questions) {
    if (asksBeyondWork(q)) {
      dropped++;
      continue;
    }
    if (have.has(key(q.text))) continue;
    have.add(key(q.text));
    questions.push(q);
  }
  return { questions, dropped };
}

export const hiringDraftQuestionsTask = lazyAiTask<
  HiringDraftQuestionsInput,
  HiringDraftQuestionsOutput
>(
  { id: "hiring-kit.draft_questions", toolId: "hiring-kit", fallback: fallbackDraftQuestions },
  () => import("./hiring-kit").then((m) => m.hiringDraftQuestionsTask)
);

/* ── review_questions ──────────────────────────────────────────────── */

/** The review's input: the role and each question's id and words, never interviewers. */
export function reviewQuestionsInput(
  plan: Pick<HiringPlan, "role" | "questions">
): HiringReviewQuestionsInput {
  return {
    role: cut(oneLine(plan.role), HIRING_AI_CAPS.role),
    questions: plan.questions
      .slice(0, HIRING_AI_CAPS.existing)
      .map((q) => ({ id: q.id, text: cut(q.text, HIRING_AI_CAPS.text) })),
  };
}

function checkedReview(i: HiringReviewQuestionsInput): HiringReviewQuestionsInput {
  const ok =
    isText(i?.role, 1, HIRING_AI_CAPS.role) &&
    Array.isArray(i.questions) &&
    i.questions.length >= 1 &&
    i.questions.length <= HIRING_AI_CAPS.existing &&
    i.questions.every(
      (q) =>
        typeof q === "object" &&
        q !== null &&
        isText(q.id, 1, HIRING_AI_CAPS.id) &&
        isText(q.text, 1, HIRING_AI_CAPS.text)
    );
  if (!ok) throw new Error("The Hiring Kit's review needs a role and at least one question.");
  return i;
}

/** When a question has more issues than a review lists, the ones kept first. */
const ISSUE_PRIORITY: readonly HiringQuestionFlag[] = [
  "not-about-work",
  "leading",
  "closed",
  "two-in-one",
  "vague",
];

/** A question's issues, the most important first, at most 4. */
function topIssues(flags: readonly HiringQuestionFlag[]): HiringQuestionFlag[] {
  return ISSUE_PRIORITY.filter((f) => flags.includes(f)).slice(0, HIRING_AI_CAPS.issues);
}

/** The review without AI: each question the checks flag, with its flags and no rewrite, at most 20. */
export function fallbackReviewQuestions(
  input: HiringReviewQuestionsInput
): HiringReviewQuestionsOutput {
  const i = checkedReview(input);
  const reviews: HiringReviewQuestionsOutput["reviews"] = [];
  for (const q of i.questions) {
    const issues = topIssues(questionFlags(q.text));
    if (issues.length > 0) reviews.push({ id: q.id, issues });
    if (reviews.length >= HIRING_AI_CAPS.reviews) break;
  }
  return { reviews };
}

/** One review, as the page shows it. */
export type QuestionReview = HiringReviewQuestionsOutput["reviews"][number];

/**
 * A review's answer as the page shows it: reviews of questions the input
 * held only (an unknown id is dropped), once each, issues known and in
 * order, at most 20; a rewrite that is empty, the same words, or about
 * something that isn't the work is left off.
 */
export function reviewsFor(
  input: HiringReviewQuestionsInput,
  output: HiringReviewQuestionsOutput
): QuestionReview[] {
  const texts = new Map(input.questions.map((q) => [q.id, q.text]));
  const seen = new Set<string>();
  const out: QuestionReview[] = [];
  for (const r of output.reviews) {
    const text = texts.get(r.id);
    if (text === undefined || seen.has(r.id)) continue;
    seen.add(r.id);
    const issues = topIssues(
      HIRING_QUESTION_FLAGS.filter((f) => (r.issues as readonly string[]).includes(f))
    );
    if (issues.length === 0) continue;
    const rewrite = r.rewrite ? cut(oneLine(r.rewrite), HIRING_AI_CAPS.text) : "";
    const keep =
      rewrite !== "" &&
      key(rewrite) !== key(text) &&
      !questionFlags(rewrite).includes("not-about-work");
    out.push({ id: r.id, issues, ...(keep ? { rewrite } : {}) });
    if (out.length >= HIRING_AI_CAPS.reviews) break;
  }
  return out;
}

export const hiringReviewQuestionsTask = lazyAiTask<
  HiringReviewQuestionsInput,
  HiringReviewQuestionsOutput
>(
  { id: "hiring-kit.review_questions", toolId: "hiring-kit", fallback: fallbackReviewQuestions },
  () => import("./hiring-kit").then((m) => m.hiringReviewQuestionsTask)
);
