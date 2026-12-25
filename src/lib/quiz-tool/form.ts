/**
 * Quiz's forms: a quiz (its title and about text) and a question (its kind,
 * words, options and right answer), checked before anything is saved.
 *
 * The question check is the engine's `questionProblems`, worded for people
 * by `questionProblemText` and placed on the field it is about, plus one
 * rule of the page's own: a "[…]" left to fill in is refused ("Fill in [the
 * brackets] first."), because such a question could never be played.
 *
 * Pure: no React, no store.
 */

import type { QuizItem } from "@/lib/stores/workspace-types";
import {
  TRUE_FALSE_OPTIONS,
  hasPlaceholder,
  lineKey,
  questionProblemText,
  questionProblems,
  type QuizQuestionProblem,
} from "@/lib/quiz/bank";
import { QUIZ_CAPS, QUIZ_ITEM_KINDS, type QuizItemKind } from "@/lib/quiz/limits";
import type { Validation } from "@/lib/utils/form";
import { latinCommas } from "@/lib/utils/typed-list";

/** How each kind of question reads on the page (never its raw key). */
export const QUIZ_KIND_LABEL: Readonly<Record<QuizItemKind, string>> = {
  single: "One right answer",
  multi: "Several right answers",
  truefalse: "True or false",
  order: "Put in order",
  poll: "Poll (no right answer)",
};

/** The kinds in the order the form offers them. */
export const QUIZ_FORM_KINDS: readonly QuizItemKind[] = QUIZ_ITEM_KINDS;

/* ── A quiz ──────────────────────────────────────────────────────────── */

export interface QuizDraft {
  title: string;
  about: string;
}

export interface QuizValues {
  title: string;
  about?: string;
}

export function validateQuiz(d: QuizDraft): Validation<QuizValues, keyof QuizDraft> {
  const title = d.title.replace(/\s+/g, " ").trim();
  const about = d.about.trim();
  const errors: Partial<Record<keyof QuizDraft, string>> = {};
  if (!title) errors.title = "Give the quiz a title.";
  else if (title.length > QUIZ_CAPS.title)
    errors.title = `Keep the title to ${QUIZ_CAPS.title} characters.`;
  if (about.length > QUIZ_CAPS.about)
    errors.about = `Keep the about text to ${QUIZ_CAPS.about.toLocaleString("en-GB")} characters.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { title, ...(about ? { about } : {}) } };
}

/* ── A question ──────────────────────────────────────────────────────── */

export interface QuestionDraft {
  kind: QuizItemKind;
  prompt: string;
  /** For true or false, ignored: its options are always "True" and "False". */
  options: string[];
  /** Option indexes: the right one, or the right ones (an order question's order is the options'). */
  answer: number[];
  explain: string;
  /** Comma-separated. */
  tags: string;
}

export type QuestionField = "kind" | "prompt" | "options" | "answer" | "explain" | "tags";

/** A question's words and answer, ready to save. */
export type QuestionValues = Pick<QuizItem, "kind" | "prompt" | "options" | "answer"> &
  Partial<Pick<QuizItem, "explain" | "tags">>;

/** What the form starts with for a new question. */
export function blankQuestion(kind: QuizItemKind = "single"): QuestionDraft {
  return {
    kind,
    prompt: "",
    options: kind === "truefalse" ? [...TRUE_FALSE_OPTIONS] : ["", "", ""],
    answer: [],
    explain: "",
    tags: "",
  };
}

/**
 * A question's options in their right order: for an order question, the
 * order its answer gives (the engine, the AI drafts and Amr's verbs take
 * any order as its answer, so the stored order isn't always the right
 * one); for any other kind, the options as stored.
 */
export function rightOrder(q: Pick<QuizItem, "kind" | "options" | "answer">): string[] {
  if (q.kind !== "order") return q.options.slice();
  const out = q.answer.map((i) => q.options[i]);
  return out.length === q.options.length && out.every((o): o is string => typeof o === "string")
    ? out
    : q.options.slice();
}

/** A stored question in the form (an order question's options in their right order). */
export function draftOf(q: QuizItem): QuestionDraft {
  return {
    kind: q.kind,
    prompt: q.prompt,
    options: rightOrder(q),
    answer: q.kind === "order" ? [] : q.answer.slice(),
    explain: q.explain ?? "",
    tags: (q.tags ?? []).join(", "),
  };
}

/** Tags as typed: split on commas, trimmed, blanks and repeats dropped. */
export function tagsFrom(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of latinCommas(text).split(",")) {
    const tag = raw.replace(/\s+/g, " ").trim();
    const key = lineKey(tag);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

const FIELD_OF: Readonly<Record<QuizQuestionProblem, QuestionField | null>> = {
  kind: "kind",
  "prompt-empty": "prompt",
  "prompt-long": "prompt",
  "options-few": "options",
  "options-many": "options",
  "option-empty": "options",
  "option-long": "options",
  "options-same": "options",
  "truefalse-options": "options",
  "answer-none": "answer",
  "answer-one": "answer",
  "answer-bad": "answer",
  "answer-all": "answer",
  "answer-order": "answer",
  "answer-poll": "answer",
  "explain-long": "explain",
  "tags-many": "tags",
  "tag-bad": "tags",
  seconds: null,
};

/** The refusal for a "[…]" left in a question. */
export const FILL_BRACKETS_FIRST = "Fill in [the brackets] first.";

/** The question as it would be saved: options trimmed, the answer settled for its kind. */
export function questionValues(d: QuestionDraft): QuestionValues {
  const options = d.kind === "truefalse" ? [...TRUE_FALSE_OPTIONS] : d.options.map((o) => o.trim());
  const answer =
    d.kind === "poll"
      ? []
      : d.kind === "order"
        ? options.map((_, i) => i)
        : Array.from(new Set(d.answer))
            .filter((i) => Number.isInteger(i))
            .sort((a, b) => a - b);
  const explain = d.explain.trim();
  const tags = tagsFrom(d.tags);
  return {
    kind: d.kind,
    prompt: d.prompt.replace(/\s+/g, " ").trim(),
    options,
    answer,
    ...(explain ? { explain } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };
}

/** Check a question: the engine's rules on the field each is about, then the brackets. */
export function validateQuizQuestion(d: QuestionDraft): Validation<QuestionValues, QuestionField> {
  const values = questionValues(d);
  const errors: Partial<Record<QuestionField, string>> = {};
  for (const p of questionProblems(values)) {
    const field = FIELD_OF[p];
    if (field && !errors[field]) errors[field] = questionProblemText(p);
  }
  if (Object.keys(errors).length === 0) {
    if (hasPlaceholder(values.prompt)) errors.prompt = FILL_BRACKETS_FIRST;
    else if (values.options.some((o) => hasPlaceholder(o))) errors.options = FILL_BRACKETS_FIRST;
    else if (values.explain && hasPlaceholder(values.explain)) errors.explain = FILL_BRACKETS_FIRST;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values };
}

/** A question's options and answer as one comparable text: an order question's by its right order. */
const answerKey = (q: Pick<QuizItem, "kind" | "options" | "answer">): string =>
  JSON.stringify(q.kind === "order" ? rightOrder(q) : [q.options, q.answer]);

/**
 * Whether a question's words or answer differ from the stored one's (what
 * makes a draft need checking again). An order question saved from the
 * form is stored in its right order, which alone isn't a change.
 */
export function questionChanged(next: QuestionValues, was: QuizItem): boolean {
  return next.prompt !== was.prompt || answerKey(next) !== answerKey(was);
}
