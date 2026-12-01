/**
 * Quiz's AI task, the lite half the draft panel imports (no zod; the def,
 * with its schemas, is `quiz.ts` and loads on first AI use). Only
 * `quiz/draft-panel.tsx` imports this module, and the panel loads on
 * "Draft questions", so the two built-in sets the fallback reads ride with
 * the panel, never with the page.
 *
 * The input is a topic, a level, the kinds wanted, how many, and the
 * prompts already in the quiz (so the drafts don't repeat them): no name,
 * no answer, no result. Without AI, the fallback offers up to `count`
 * built-in questions (The Scrum Guide and Scrum patterns sets) whose words
 * share two or more stems with the topic, then the engine's template with
 * "[brackets]" to fill in. Every draft arrives unchecked on the page.
 */

import { lazyAiTask } from "../task-ref";
import type { QuizDraftInput, QuizDraftOutput } from "./quiz";
import { QUIZ_DRAFT_MAX, quizDraftTemplate, type DraftedQuestion } from "@/lib/quiz/drafts";
import { lineKey } from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { set as guideSet } from "@/lib/quiz/banks/scrum-guide";
import { set as patternSet } from "@/lib/quiz/banks/scrum-patterns";
import type { BuiltInQuestion } from "@/lib/quiz/banks";
import { cardWords, stem } from "@/app/(tools)/retro/themes";
import { cutText } from "@/lib/utils/cut-text";
export type { QuizDraftInput, QuizDraftOutput } from "./quiz";

/** The draft's levels: new to Scrum, practised, or expert. */
export const QUIZ_DRAFT_LEVELS = ["new", "practised", "expert"] as const;
export type QuizDraftLevel = (typeof QUIZ_DRAFT_LEVELS)[number];

/** How each level reads on the page. */
export const QUIZ_DRAFT_LEVEL_LABEL: Readonly<Record<QuizDraftLevel, string>> = {
  new: "New",
  practised: "Practised",
  expert: "Expert",
};

/** The kinds a draft may ask for: every graded kind (a poll is never drafted). */
export const QUIZ_DRAFT_KINDS = ["single", "multi", "truefalse", "order"] as const;
export type QuizDraftKind = (typeof QUIZ_DRAFT_KINDS)[number];

/** The input's caps: the topic, how many, and the quiz's prompts sent along (each a prompt). */
export const QUIZ_DRAFT_TOPIC_MAX = QUIZ_DRAFT_MAX.topic;
export const QUIZ_DRAFT_COUNT_MAX = QUIZ_DRAFT_MAX.count;
export const QUIZ_DRAFT_EXISTING_MAX = QUIZ_DRAFT_MAX.existing;
export const QUIZ_DRAFT_PROMPT_MAX = QUIZ_CAPS.prompt;

/** How many stems a built-in question must share with the topic to be offered without AI. */
export const QUIZ_MATCH_MIN_STEMS = 2;

const stems = (text: string) => new Set(cardWords(text).map(stem));

/** The built-in questions the fallback can offer, from the sets with Guide parts and patterns. */
const FALLBACK_POOL: readonly BuiltInQuestion[] = [...guideSet.questions, ...patternSet.questions];

/**
 * Built-in questions on the topic: of the kinds asked, not already in the
 * quiz (by prompt), sharing at least two stems with the topic, best match
 * first, at most `count`.
 */
export function builtInMatches(
  topic: string,
  kinds: readonly string[],
  existing: readonly string[],
  count: number
): BuiltInQuestion[] {
  const want = stems(topic);
  if (want.size < QUIZ_MATCH_MIN_STEMS || count <= 0) return [];
  const have = new Set(existing.map(lineKey));
  const scored: { q: BuiltInQuestion; shared: number }[] = [];
  for (const q of FALLBACK_POOL) {
    if (kinds.length > 0 && !kinds.includes(q.kind)) continue;
    if (have.has(lineKey(q.prompt))) continue;
    const words = stems([q.prompt, ...q.options, q.explain ?? "", q.topic].join(" "));
    let shared = 0;
    want.forEach((w) => {
      if (words.has(w)) shared++;
    });
    if (shared >= QUIZ_MATCH_MIN_STEMS) scored.push({ q, shared });
  }
  return scored
    .sort((a, b) => b.shared - a.shared)
    .slice(0, count)
    .map((x) => x.q);
}

const isDraftKind = (k: unknown): k is QuizDraftKind =>
  typeof k === "string" && (QUIZ_DRAFT_KINDS as readonly string[]).includes(k);

const asDrafted = (q: BuiltInQuestion): DraftedQuestion => ({
  kind: q.kind,
  prompt: q.prompt,
  options: q.options.slice(),
  answer: q.answer.slice(),
  ...(q.explain ? { explain: q.explain } : {}),
});

/**
 * Drafts without AI: matching built-in questions first, then the engine's
 * three template questions (with "[brackets]"), none repeating the quiz,
 * at most `QUIZ_DRAFT_COUNT_MAX`. Throws on a blank topic, which the
 * input's schema refuses too.
 */
export function quizDraftFallback(input: QuizDraftInput): QuizDraftOutput {
  const topic = typeof input.topic === "string" ? input.topic.trim() : "";
  if (!topic) throw new Error("A draft needs a topic.");
  const kinds = (Array.isArray(input.kinds) ? input.kinds : []).filter(isDraftKind);
  const existing = Array.isArray(input.existing) ? input.existing : [];
  const count = Math.min(QUIZ_DRAFT_COUNT_MAX, Math.max(1, Math.floor(Number(input.count) || 1)));
  const have = new Set(existing.map(lineKey));
  const matches = builtInMatches(topic, kinds, existing, count).map(asDrafted);
  const all = quizDraftTemplate(topic, kinds);
  const fresh = all.filter((d) => !have.has(lineKey(d.prompt)));
  // Never an empty answer: when the quiz holds every template already, the
  // page's draftQuestionsFor drops the repeats and says nothing was new.
  const template = matches.length + fresh.length > 0 ? fresh : all;
  return {
    questions: [...matches, ...template]
      .filter((d): d is DraftedQuestion & { kind: QuizDraftKind } => isDraftKind(d.kind))
      .slice(0, QUIZ_DRAFT_COUNT_MAX),
  };
}

/** The draft's input from the page: the quiz's last prompts (at most 40) go along so nothing repeats. */
export function quizDraftInputFor(
  prompts: readonly string[],
  ask: { topic: string; level: QuizDraftLevel; kinds: readonly QuizDraftKind[]; count: number }
): QuizDraftInput {
  return {
    topic: cutText(ask.topic.replace(/\s+/g, " ").trim(), QUIZ_DRAFT_TOPIC_MAX),
    level: ask.level,
    kinds: ask.kinds.length > 0 ? [...ask.kinds] : ["single"],
    count: Math.min(QUIZ_DRAFT_COUNT_MAX, Math.max(1, Math.floor(ask.count))),
    existing: prompts.slice(-QUIZ_DRAFT_EXISTING_MAX).map((p) => cutText(p, QUIZ_DRAFT_PROMPT_MAX)),
  };
}

export const quizDraftTask = lazyAiTask<QuizDraftInput, QuizDraftOutput>(
  { id: "quiz.draft", toolId: "quiz", fallback: quizDraftFallback },
  () => import("./quiz").then((m) => m.quizDraftTask)
);
