/**
 * Drafted questions the owner reviews before any can play: from AI (Quiz's
 * `quiz.draft` task), or the no-AI template.
 *
 * Every draft arrives unchecked (`checked: false`) with where it came from
 * (`source`), so the live quiz and practice refuse it until someone marks
 * it as checked on the page. Drafts that repeat a question already in the
 * quiz, or each other, by prompt (case and spaces don't count), or that
 * aren't well formed, are dropped, and so is anything past the quiz's room.
 *
 * The template's questions hold "[brackets]" to fill in, so even a checked
 * one can't play until they're gone. Its words are our own.
 *
 * Pure and server-safe: no zod, no React, no AI client.
 */

import type { QuizBank, QuizItem } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import {
  TRUE_FALSE_OPTIONS,
  lineKey,
  newQuizItemId,
  questionProblems,
  questionRoomLeft,
} from "./bank";
import type { QuizItemKind } from "./limits";

/** Caps on what a draft asks for: the topic, how many, and the quiz's questions sent along. */
export const QUIZ_DRAFT_MAX = { topic: 200, count: 10, existing: 40 } as const;

/** A drafted question as the task or the template gives it. */
export interface DraftedQuestion {
  kind: QuizItemKind;
  prompt: string;
  options: string[];
  answer: number[];
  explain?: string;
}

export interface DraftedQuestions {
  /** New ids, `checked: false`, the given `source`; in the drafts' order. */
  questions: QuizItem[];
  /** Every draft left out: repeated, not well formed, or past the quiz's room. */
  dropped: number;
  /** Of those, the well-formed new ones that didn't fit. */
  noRoom: number;
}

const tidy = (text: unknown): string =>
  typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";

/** A draft as a question with a new id, or null when it can't be one. */
function draftItem(d: DraftedQuestion, source: NonNullable<QuizItem["source"]>): QuizItem | null {
  if (!d || typeof d !== "object") return null;
  if (!Array.isArray(d.options) || !Array.isArray(d.answer)) return null;
  const item: QuizItem = {
    id: newQuizItemId(),
    kind: d.kind,
    prompt: tidy(d.prompt),
    options: d.options.map(tidy),
    answer: d.answer.slice(),
    checked: false,
    source,
  };
  const explain = tidy(d.explain);
  if (explain) item.explain = explain;
  return questionProblems(item).length === 0 ? item : null;
}

/**
 * The drafts that may join this quiz, as unchecked questions: new ids,
 * `checked: false`, `source` ("ai" unless the caller says otherwise).
 */
export function draftQuestionsFor(
  bank: Pick<QuizBank, "questions">,
  drafted: readonly DraftedQuestion[],
  opts: { source?: NonNullable<QuizItem["source"]> } = {}
): DraftedQuestions {
  const source = opts.source ?? "ai";
  const seen = new Set(bank.questions.map((q) => lineKey(q.prompt)));
  let room = questionRoomLeft(bank);
  const questions: QuizItem[] = [];
  let dropped = 0;
  let noRoom = 0;
  for (const d of Array.isArray(drafted) ? drafted : []) {
    const item = draftItem(d, source);
    const key = item ? lineKey(item.prompt) : "";
    if (!item || seen.has(key)) {
      dropped++;
      continue;
    }
    seen.add(key);
    if (room <= 0) {
      dropped++;
      noRoom++;
      continue;
    }
    room--;
    questions.push(item);
  }
  return { questions, dropped, noRoom };
}

/**
 * The quiz with these accepted drafts added at the end, unchecked. A draft
 * that now repeats a question (by id or prompt) or no longer fits is left
 * out; `added` is what went in, for `removeDraftQuestions` (its Undo). The
 * page stamps `updatedAt`.
 */
export function addDraftQuestions<B extends Pick<QuizBank, "questions">>(
  bank: B,
  accepted: readonly QuizItem[]
): { bank: B; added: QuizItem[] } {
  const ids = new Set(bank.questions.map((q) => q.id));
  const prompts = new Set(bank.questions.map((q) => lineKey(q.prompt)));
  let room = questionRoomLeft(bank);
  const added: QuizItem[] = [];
  for (const q of accepted) {
    const key = lineKey(q.prompt);
    if (room <= 0 || ids.has(q.id) || prompts.has(key)) continue;
    if (questionProblems(q).length > 0) continue;
    ids.add(q.id);
    prompts.add(key);
    room--;
    added.push({ ...q, checked: false });
  }
  if (added.length === 0) return { bank, added };
  return { bank: { ...bank, questions: [...bank.questions, ...added] }, added };
}

/** The quiz without these added drafts (the Undo of `addDraftQuestions`). */
export function removeDraftQuestions<B extends Pick<QuizBank, "questions">>(
  bank: B,
  added: readonly Pick<QuizItem, "id">[]
): B {
  const gone = new Set(added.map((q) => q.id));
  if (!bank.questions.some((q) => gone.has(q.id))) return bank;
  return { ...bank, questions: bank.questions.filter((q) => !gone.has(q.id)) };
}

/* ── The no-AI template ──────────────────────────────────────────────── */

type Template = (topic: string) => Omit<DraftedQuestion, "kind">;

/** Three of each kind, so a template never repeats a prompt. Our own words. */
const TEMPLATES: Readonly<Record<Exclude<QuizItemKind, "poll">, readonly Template[]>> = {
  single: [
    (t) => ({
      prompt: `Which statement about ${t} is right?`,
      options: ["[The right statement]", "[A wrong statement]", "[Another wrong statement]"],
      answer: [0],
      explain: "[Why the right statement is right]",
    }),
    (t) => ({
      prompt: `What is ${t} mainly for?`,
      options: ["[Its main purpose]", "[A common mix-up]", "[Something it isn't for]"],
      answer: [0],
      explain: "[Where this comes from]",
    }),
    (t) => ({
      prompt: `When ${t} comes up, what should the team do first?`,
      options: ["[The best first step]", "[A step that comes later]", "[A step to avoid]"],
      answer: [0],
      explain: "[Why that step comes first]",
    }),
  ],
  multi: [
    (t) => ({
      prompt: `Which of these are part of ${t}? Pick every one that is.`,
      options: ["[One that is]", "[Another that is]", "[One that isn't]", "[Another that isn't]"],
      answer: [0, 1],
    }),
    (t) => ({
      prompt: `Which of these help with ${t}? Pick every one that does.`,
      options: [
        "[One that helps]",
        "[Another that helps]",
        "[One that doesn't]",
        "[Another that doesn't]",
      ],
      answer: [0, 1],
    }),
    (t) => ({
      prompt: `Which of these are signs that ${t} is going well? Pick every one.`,
      options: [
        "[A good sign]",
        "[Another good sign]",
        "[A warning sign]",
        "[Another warning sign]",
      ],
      answer: [0, 1],
    }),
  ],
  truefalse: [
    (t) => ({
      prompt: `True or false: [a statement about ${t}]`,
      options: [...TRUE_FALSE_OPTIONS],
      answer: [0],
      explain: "[Why it is true]",
    }),
    (t) => ({
      prompt: `True or false: [a common belief about ${t}]`,
      options: [...TRUE_FALSE_OPTIONS],
      answer: [1],
      explain: "[Why it is false]",
    }),
    (t) => ({
      prompt: `True or false: [a rule people often forget about ${t}]`,
      options: [...TRUE_FALSE_OPTIONS],
      answer: [0],
      explain: "[Where the rule comes from]",
    }),
  ],
  order: [
    (t) => ({
      prompt: `Put these steps of ${t} in order, first to last.`,
      options: ["[First step]", "[Second step]", "[Third step]", "[Last step]"],
      answer: [0, 1, 2, 3],
    }),
    (t) => ({
      prompt: `Put these parts of ${t} in the order they happen.`,
      options: ["[What happens first]", "[What happens next]", "[What happens last]"],
      answer: [0, 1, 2],
    }),
    (t) => ({
      prompt: `Rank these for ${t}, most important first.`,
      options: ["[The most important]", "[The next most important]", "[The least important]"],
      answer: [0, 1, 2],
    }),
  ],
};

/** The topic as it goes into a template prompt: one line, cut so every prompt fits its cap. */
function templateTopic(topic: string): string {
  const t = tidy(topic);
  return t ? cutText(t, 160).trim() : "[the topic]";
}

/**
 * The no-AI answer to a draft: three questions on the topic, cycling
 * through the kinds asked for (single when none; a poll is never drafted),
 * each with "[brackets]" to fill in before it can play.
 */
export function quizDraftTemplate(
  topic: string,
  kinds: readonly QuizItemKind[]
): DraftedQuestion[] {
  const picked = kinds.filter(
    (k): k is Exclude<QuizItemKind, "poll"> => k !== "poll" && k in TEMPLATES
  );
  const use = picked.length > 0 ? picked : (["single"] as const);
  const t = templateTopic(topic);
  const used: Partial<Record<Exclude<QuizItemKind, "poll">, number>> = {};
  const out: DraftedQuestion[] = [];
  for (let i = 0; i < 3; i++) {
    const kind = use[i % use.length];
    const n = used[kind] ?? 0;
    used[kind] = n + 1;
    out.push({ kind, ...TEMPLATES[kind][n % TEMPLATES[kind].length](t) });
  }
  return out;
}
