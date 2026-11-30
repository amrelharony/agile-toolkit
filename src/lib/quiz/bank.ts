/**
 * A quiz's questions (`QuizBank`, `QuizItem` in workspace-types): what makes
 * a question well formed, which questions may be played, and the reader
 * every stored quiz goes through.
 *
 * A question is one of five kinds (`QUIZ_ITEM_KINDS`): one right option, a
 * few right options, true or false, a right order, or a poll with no right
 * answer. Its `answer` holds option indexes in the order the options are
 * stored ("bank order"); a game shows them in its own order (game.ts).
 *
 * A question drafted by AI, by Amr or copied from a built-in set arrives
 * with `checked: false`, and only the page's "Mark as checked" clears it.
 * Nothing unchecked is ever played (`isPlayable`), and neither is a
 * question with a "[placeholder]" left in it, such as the no-AI template's.
 *
 * Pure and server-safe: no zod, no React, no realtime code. The
 * `workspace.quiz_bank` CRUD imports this module and limits.ts only, so
 * `lineKey` and the placeholder test are copied here (one line each) rather
 * than imported from the 21 KB sectioned model; a test checks they agree.
 * The quiz room's views reach this module through game.ts, and `/join`
 * never loads workspace-types.ts, so only its types are imported here.
 */

import { nanoid } from "nanoid";
import type { HandoffRef, QuizBank, QuizBankToolId, QuizItem } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import {
  QUIZ_BOARD_MODES,
  QUIZ_CAPS,
  QUIZ_ITEM_KINDS,
  QUIZ_SECONDS_CHOICES,
  type QuizBoardMode,
  type QuizItemKind,
  type QuizSeconds,
} from "./limits";

/* ── Ids and small helpers ───────────────────────────────────────────── */

/**
 * The tools that keep quizzes: workspace-types' `QUIZ_BANK_TOOL_IDS`, repeated
 * here so nothing in lib/quiz loads workspace-types.ts at run time (a test
 * pins the two equal).
 */
export const QUIZ_BANK_TOOLS = ["icebreaker", "quiz"] as const satisfies readonly QuizBankToolId[];

/** A true-or-false question's options, exactly these two in this order. */
export const TRUE_FALSE_OPTIONS = ["True", "False"] as const;

/** A quiz's or a question's id: up to 64 letters, digits, ':', '_' or '-'. */
export const QUIZ_ID_RE = /^[A-Za-z0-9:_-]{1,64}$/;

/** The most characters a question's `ref` (the built-in question it was copied from) may have. */
export const QUIZ_REF_MAX = 80;

/** A new question's id: "qq_" + nanoid(8). */
export function newQuizItemId(): string {
  return `qq_${nanoid(8)}`;
}

/** A line's text for comparing: case and spaces don't count (lib/sectioned/model.ts `lineKey`, copied). */
export function lineKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Brackets around at least one letter or digit, on one line ("[who]", not "[ ]"); lib/sectioned's rule, copied. */
const PLACEHOLDER = new RegExp("\\[[^\\[\\]\\r\\n]*[\\p{L}\\p{N}][^\\[\\]\\r\\n]*\\]", "u");

/** A "[…]" still to fill in, as the no-AI template leaves them. */
export function hasPlaceholder(text: string): boolean {
  return PLACEHOLDER.test(text);
}

/** Whether a question still has a "[…]" to fill in: in its prompt, an option or its explanation. */
export function questionHasPlaceholder(
  q: Pick<QuizItem, "prompt" | "options"> & { explain?: string }
): boolean {
  return (
    hasPlaceholder(q.prompt) ||
    q.options.some((o) => hasPlaceholder(o)) ||
    (typeof q.explain === "string" && hasPlaceholder(q.explain))
  );
}

export function isQuizItemKind(v: unknown): v is QuizItemKind {
  return typeof v === "string" && (QUIZ_ITEM_KINDS as readonly string[]).includes(v);
}

export function isQuizBankToolId(v: unknown): v is QuizBankToolId {
  return typeof v === "string" && (QUIZ_BANK_TOOLS as readonly string[]).includes(v);
}

export function isQuizSeconds(v: unknown): v is QuizSeconds {
  return typeof v === "number" && (QUIZ_SECONDS_CHOICES as readonly number[]).includes(v);
}

export function isQuizBoardMode(v: unknown): v is QuizBoardMode {
  return typeof v === "string" && (QUIZ_BOARD_MODES as readonly string[]).includes(v);
}

/* ── What makes a question well formed ───────────────────────────────── */

/** The fields `questionProblems` checks: a question's own words and answer. */
export type QuizQuestionFields = Pick<QuizItem, "kind" | "prompt" | "options" | "answer"> &
  Partial<Pick<QuizItem, "explain" | "tags" | "seconds">>;

/**
 * Each thing that can be wrong with a question. A page words them for
 * people with `questionProblemText`; the CRUD refuses a row with any.
 */
export const QUIZ_QUESTION_PROBLEMS = [
  "kind",
  "prompt-empty",
  "prompt-long",
  "options-few",
  "options-many",
  "option-empty",
  "option-long",
  "options-same",
  "truefalse-options",
  "answer-none",
  "answer-one",
  "answer-bad",
  "answer-all",
  "answer-order",
  "answer-poll",
  "explain-long",
  "tags-many",
  "tag-bad",
  "seconds",
] as const;
export type QuizQuestionProblem = (typeof QUIZ_QUESTION_PROBLEMS)[number];

const PROBLEM_TEXT: Readonly<Record<QuizQuestionProblem, string>> = {
  kind: "Pick a kind of question.",
  "prompt-empty": "Write the question.",
  "prompt-long": `Keep the question to ${QUIZ_CAPS.prompt} characters.`,
  "options-few": `Give at least ${QUIZ_CAPS.minOptions} options.`,
  "options-many": `Give at most ${QUIZ_CAPS.maxOptions} options.`,
  "option-empty": "Fill in every option, or remove the empty one.",
  "option-long": `Keep each option to ${QUIZ_CAPS.option} characters.`,
  "options-same": "Two options are the same.",
  "truefalse-options": 'A true-or-false question has the options "True" and "False".',
  "answer-none": "Pick the right answer.",
  "answer-one": "Pick only one right answer.",
  "answer-bad": "The right answer isn't one of the options.",
  "answer-all": "Leave at least one option wrong.",
  "answer-order": "Put every option in its right place once.",
  "answer-poll": "A poll has no right answer.",
  "explain-long": `Keep the explanation to ${QUIZ_CAPS.explain} characters.`,
  "tags-many": `Use at most ${QUIZ_CAPS.tags} tags.`,
  "tag-bad": `Keep each tag to ${QUIZ_CAPS.tag} characters, and none empty.`,
  seconds: "Pick a time limit from the list.",
};

/** A problem in plain words, for a form or a refusal. */
export function questionProblemText(p: QuizQuestionProblem): string {
  return PROBLEM_TEXT[p];
}

const isIndex = (v: unknown, n: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n;

/** What's wrong with the answer for its kind, if anything. */
function answerProblem(
  kind: QuizItemKind,
  answer: readonly unknown[],
  n: number
): QuizQuestionProblem | null {
  if (kind === "poll") return answer.length === 0 ? null : "answer-poll";
  if (answer.length === 0) return "answer-none";
  if (!answer.every((a) => isIndex(a, n))) return "answer-bad";
  if (new Set(answer).size !== answer.length) {
    return kind === "order" ? "answer-order" : "answer-bad";
  }
  if (kind === "single" || kind === "truefalse") return answer.length === 1 ? null : "answer-one";
  if (kind === "multi") return answer.length < n ? null : "answer-all";
  // order: a permutation of every index.
  return answer.length === n ? null : "answer-order";
}

/**
 * Everything wrong with a question, in a fixed order; empty when it is well
 * formed. A "[placeholder]" isn't a problem (a template may be saved), but
 * it keeps the question out of play (`isPlayable`).
 */
export function questionProblems(q: QuizQuestionFields): QuizQuestionProblem[] {
  const out: QuizQuestionProblem[] = [];
  if (!isQuizItemKind(q.kind)) out.push("kind");

  const prompt = typeof q.prompt === "string" ? q.prompt : "";
  if (!prompt.trim()) out.push("prompt-empty");
  else if (prompt.length > QUIZ_CAPS.prompt) out.push("prompt-long");

  const options: unknown[] = Array.isArray(q.options) ? q.options : [];
  if (options.length < QUIZ_CAPS.minOptions) out.push("options-few");
  else if (options.length > QUIZ_CAPS.maxOptions) out.push("options-many");
  if (options.some((o) => typeof o !== "string" || !o.trim())) out.push("option-empty");
  if (options.some((o) => typeof o === "string" && o.length > QUIZ_CAPS.option))
    out.push("option-long");
  const keys = options
    .filter((o): o is string => typeof o === "string" && o.trim() !== "")
    .map(lineKey);
  if (new Set(keys).size !== keys.length) out.push("options-same");
  if (
    q.kind === "truefalse" &&
    (options.length !== TRUE_FALSE_OPTIONS.length ||
      options.some((o, i) => o !== TRUE_FALSE_OPTIONS[i]))
  ) {
    out.push("truefalse-options");
  }

  if (isQuizItemKind(q.kind)) {
    const answer: unknown[] = Array.isArray(q.answer) ? q.answer : [];
    const problem = answerProblem(q.kind, answer, options.length);
    if (problem) out.push(problem);
  }

  if (
    q.explain !== undefined &&
    (typeof q.explain !== "string" || q.explain.length > QUIZ_CAPS.explain)
  ) {
    out.push("explain-long");
  }
  if (q.tags !== undefined) {
    const tags: unknown[] = Array.isArray(q.tags) ? q.tags : [];
    if (!Array.isArray(q.tags) || tags.length > QUIZ_CAPS.tags) out.push("tags-many");
    if (tags.some((t) => typeof t !== "string" || !t.trim() || t.length > QUIZ_CAPS.tag))
      out.push("tag-bad");
  }
  if (q.seconds !== undefined && !isQuizSeconds(q.seconds)) out.push("seconds");
  return out;
}

/**
 * Whether a question may be played (practice, a live quiz, one screen):
 * checked or typed by hand, well formed, and with no "[…]" left to fill in.
 */
export function isPlayable(q: QuizItem): boolean {
  return q.checked !== false && questionProblems(q).length === 0 && !questionHasPlaceholder(q);
}

/** A quiz's questions that may be played, in its order. */
export function playableQuestions(bank: Pick<QuizBank, "questions">): QuizItem[] {
  return bank.questions.filter(isPlayable);
}

/** How many more questions a quiz takes (`QUIZ_CAPS.bankItems` in all). */
export function questionRoomLeft(bank: Pick<QuizBank, "questions">): number {
  return Math.max(0, QUIZ_CAPS.bankItems - bank.questions.length);
}

/* ── The reader ──────────────────────────────────────────────────────── */

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function readRef(raw: unknown): HandoffRef | undefined {
  const o = obj(raw);
  if (!o || typeof o.tool !== "string" || !o.tool || typeof o.id !== "string" || !o.id)
    return undefined;
  return { tool: o.tool, id: o.id, ...(typeof o.doc === "string" && o.doc ? { doc: o.doc } : {}) };
}

function readTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of raw) {
    if (out.length >= QUIZ_CAPS.tags) break;
    if (typeof t !== "string" || !t.trim()) continue;
    const tag = cutText(t, QUIZ_CAPS.tag);
    const key = lineKey(tag);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.length > 0 ? out : undefined;
}

/**
 * One stored question made safe to read, or null when it can't be played
 * or saved as it is (an unknown kind, options or an answer that aren't
 * lists, or anything `questionProblems` finds once text is cut to its caps).
 * Text is kept as typed (never trimmed), so a question read and written back
 * doesn't count as changed. A `checked` that isn't `true` reads as false
 * (unchecked), so a malformed flag never lets a draft play.
 */
export function readQuizItem(raw: unknown): QuizItem | null {
  const o = obj(raw);
  if (!o || typeof o.id !== "string" || !QUIZ_ID_RE.test(o.id)) return null;
  if (!isQuizItemKind(o.kind) || typeof o.prompt !== "string") return null;
  if (!Array.isArray(o.options) || !o.options.every((x) => typeof x === "string")) return null;
  if (!Array.isArray(o.answer) || !o.answer.every((x) => typeof x === "number")) return null;

  const item: QuizItem = {
    id: o.id,
    kind: o.kind,
    prompt: cutText(o.prompt, QUIZ_CAPS.prompt),
    options: (o.options as string[]).map((x) => cutText(x, QUIZ_CAPS.option)),
    answer: (o.answer as number[]).slice(),
  };
  if (typeof o.explain === "string" && o.explain.trim())
    item.explain = cutText(o.explain, QUIZ_CAPS.explain);
  const tags = readTags(o.tags);
  if (tags) item.tags = tags;
  if (isQuizSeconds(o.seconds)) item.seconds = o.seconds;
  if ("checked" in o && o.checked !== undefined) item.checked = o.checked === true;
  if (o.source === "ai" || o.source === "bank" || o.source === "typed") item.source = o.source;
  if (typeof o.ref === "string" && o.ref && o.ref.length <= QUIZ_REF_MAX) item.ref = o.ref;
  const sourceRef = readRef(o.sourceRef);
  if (sourceRef) item.sourceRef = sourceRef;
  return questionProblems(item).length === 0 ? item : null;
}

/**
 * A stored quiz made safe to read, or null when it isn't one: no id, or a
 * `toolId` outside the quiz tools (`QUIZ_BANK_TOOLS`), so another tool's game
 * never reads as a quiz. Bad questions are dropped, a repeated question id keeps its
 * first question, the list is cut to `QUIZ_CAPS.bankItems`, and the title
 * and about text to their caps. Every reader of `workspace.quizBanks` (the
 * pages, Amr's verbs, next steps, deep links) goes through this.
 */
export function readQuizBank(raw: unknown): QuizBank | null {
  const o = obj(raw);
  if (!o || typeof o.id !== "string" || !QUIZ_ID_RE.test(o.id)) return null;
  if (!isQuizBankToolId(o.toolId)) return null;

  const questions: QuizItem[] = [];
  const ids = new Set<string>();
  for (const q of Array.isArray(o.questions) ? o.questions : []) {
    if (questions.length >= QUIZ_CAPS.bankItems) break;
    const item = readQuizItem(q);
    if (!item || ids.has(item.id)) continue;
    ids.add(item.id);
    questions.push(item);
  }

  const title =
    typeof o.title === "string" && o.title.trim()
      ? cutText(o.title, QUIZ_CAPS.title)
      : "Untitled quiz";
  const updatedAt = typeof o.updatedAt === "string" ? o.updatedAt : "";
  const bank: QuizBank = {
    id: o.id,
    toolId: o.toolId,
    title,
    questions,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : updatedAt,
    updatedAt,
  };
  if (typeof o.about === "string" && o.about.trim()) bank.about = cutText(o.about, QUIZ_CAPS.about);
  if (isQuizSeconds(o.defaultSeconds)) bank.defaultSeconds = o.defaultSeconds;
  if (typeof o.speed === "boolean") bank.speed = o.speed;
  if (isQuizBoardMode(o.board)) bank.board = o.board;
  return bank;
}

/**
 * One tool's stored quizzes, read through `readQuizBank`: anything that
 * isn't a quiz, another tool's quizzes and a repeated id are left out.
 */
export function readQuizBanks(raw: unknown, toolId: QuizBankToolId): QuizBank[] {
  if (!Array.isArray(raw)) return [];
  const out: QuizBank[] = [];
  const ids = new Set<string>();
  for (const row of raw) {
    const bank = readQuizBank(row);
    if (!bank || bank.toolId !== toolId || ids.has(bank.id)) continue;
    ids.add(bank.id);
    out.push(bank);
  }
  return out;
}
