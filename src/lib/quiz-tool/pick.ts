/**
 * Which questions Quiz plays and copies: the practice picker's pool (a
 * built-in set or one of the person's quizzes, by topic), its game, and
 * copies from a built-in set into a quiz.
 *
 * Only the engine's `isPlayable` decides what plays (never a draft that
 * hasn't been checked, never one with "[…]" left). Polls play only live,
 * so practice leaves them out. A copy keeps the built-in question's words
 * and answer under a new id, with `source: "bank"` and `ref` (the built-in
 * id); the page's copies the person picks arrive checked, Amr's unchecked.
 *
 * Pure and server-safe: no React, no store, no zod. The built-in sets
 * themselves load through lib/quiz/banks' `loadBuiltInSet`.
 */

import type { QuizBank, QuizItem } from "@/lib/stores/workspace-types";
import type { BuiltInQuestion } from "@/lib/quiz/banks";
import {
  isPlayable,
  lineKey,
  newQuizItemId,
  playableQuestions,
  questionProblems,
  questionRoomLeft,
} from "@/lib/quiz/bank";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import { plural } from "./format";

/** How many questions a practice plays: 5, 10, 20, or all of them (0). */
export const PRACTICE_COUNTS = [5, 10, 20, 0] as const;
export type PracticeCount = (typeof PRACTICE_COUNTS)[number];

/** A practice timer: off (0), 30 or 60 seconds a question. */
export const PRACTICE_TIMERS = [0, 30, 60] as const;
export type PracticeTimer = (typeof PRACTICE_TIMERS)[number];

/** The most built-in questions copied into a quiz at once. */
export const COPY_AT_ONCE = 20;

/** A question as practice plays it: a quiz's own, or a built-in one with its topic. */
export type PracticeQuestion = QuizItem & Partial<Pick<BuiltInQuestion, "topic">>;

/** A question's topics: a built-in question's topic, or a quiz question's tags. */
export function questionTopics(q: PracticeQuestion): string[] {
  if (typeof q.topic === "string" && q.topic.trim()) return [q.topic];
  return q.tags ?? [];
}

/** Use the topic that put the question into this practice run, if supplied. */
export function topicOf(q: PracticeQuestion, selected?: string | null): string | undefined {
  const topics = questionTopics(q);
  return (selected && topics.find((t) => lineKey(t) === lineKey(selected))) || topics[0];
}

/** The topics a pool's playable, non-poll questions name, each once, in the order they appear. */
export function topicsOf(questions: readonly PracticeQuestion[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const q of questions) {
    if (q.kind === "poll" || !isPlayable(q)) continue;
    for (const t of questionTopics(q)) {
      const key = lineKey(t);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

/** Whether a question is about this topic (case and spaces don't count); every question is, with no topic. */
export function hasTopic(q: PracticeQuestion, topic: string | null | undefined): boolean {
  const want = lineKey(topic ?? "");
  if (!want) return true;
  return questionTopics(q).some((t) => lineKey(t) === want);
}

/** What practice can play: the playable questions that aren't polls, on the topic if one is picked. */
export function practicePool(
  questions: readonly PracticeQuestion[],
  topic?: string | null
): PracticeQuestion[] {
  return questions.filter((q) => q.kind !== "poll" && isPlayable(q) && hasTopic(q, topic));
}

/**
 * A practice game: the pool shuffled with the seed (the same seed gives the
 * same game, for "Try again"), options shuffled, cut to `count` (0: all,
 * up to the engine's cap). With a timer every question gets that limit;
 * without one the runner doesn't count down. A poll never plays (polls
 * play only live). Null when nothing can play.
 */
export function practiceGame(
  pool: readonly PracticeQuestion[],
  opts: { id: string; title: string; seed: number; count: PracticeCount; timer: PracticeTimer }
): QuizGame | null {
  const graded = pool.filter((q) => q.kind !== "poll");
  const questions =
    opts.timer > 0
      ? graded.map((q) => {
          const copy = { ...q };
          delete copy.seconds;
          return copy;
        })
      : graded;
  return gameFromQuestions(questions, {
    id: opts.id,
    title: opts.title,
    seed: opts.seed,
    shuffleQuestions: true,
    shuffleOptions: true,
    defaultSeconds: opts.timer > 0 ? opts.timer : undefined,
    speed: false,
    ...(opts.count > 0 ? { max: opts.count } : {}),
  });
}

/** "3 of 8 questions are ready" for a quiz with drafts or brackets; "" when every question is ready. */
export function readyLine(bank: Pick<QuizBank, "questions">): string {
  const total = bank.questions.length;
  const ready = playableQuestions(bank).length;
  if (total === 0 || ready === total) return "";
  return `${ready} of ${plural(total, "question")} ${ready === 1 ? "is" : "are"} ready`;
}

/** How many of a quiz's questions wait for "Mark as checked". */
export function toCheckCount(bank: Pick<QuizBank, "questions">): number {
  return bank.questions.filter((q) => q.checked === false).length;
}

/* ── Copies from a built-in set ──────────────────────────────────────── */

/** Whether a quiz already holds this built-in question: copied from it, or the same prompt. */
export function holdsBuiltIn(bank: Pick<QuizBank, "questions">, q: BuiltInQuestion): boolean {
  const key = lineKey(q.prompt);
  return bank.questions.some((x) => x.ref === q.id || lineKey(x.prompt) === key);
}

/** A built-in question as a quiz question: a new id, `source: "bank"`, its built-in id as `ref`. */
export function builtInCopy(q: BuiltInQuestion, opts: { checked: boolean; id?: string }): QuizItem {
  const item: QuizItem = {
    id: opts.id ?? newQuizItemId(),
    kind: q.kind,
    prompt: q.prompt,
    options: q.options.slice(),
    answer: q.answer.slice(),
    checked: opts.checked,
    source: "bank",
    ref: q.id,
  };
  if (q.explain) item.explain = q.explain;
  if (q.topic?.trim()) item.tags = [q.topic];
  return item;
}

export interface CopyResult<B extends Pick<QuizBank, "questions">> {
  bank: B;
  /** The copies, in the order picked. */
  added: QuizItem[];
  /** Already in the quiz (or picked twice). */
  repeated: number;
  /** Past the quiz's room. */
  noRoom: number;
}

/**
 * The quiz with copies of these built-in questions added at the end: at
 * most `COPY_AT_ONCE`, none it already holds, cut to the room left. The
 * page stamps `updatedAt`.
 */
export function copyIntoQuiz<B extends Pick<QuizBank, "questions">>(
  bank: B,
  picked: readonly BuiltInQuestion[],
  opts: { checked: boolean; makeId?: () => string }
): CopyResult<B> {
  let room = questionRoomLeft(bank);
  const added: QuizItem[] = [];
  const seen = new Set<string>();
  let repeated = 0;
  let noRoom = 0;
  for (const q of picked.slice(0, COPY_AT_ONCE)) {
    if (seen.has(q.id) || holdsBuiltIn(bank, q) || holdsBuiltIn({ questions: added }, q)) {
      repeated++;
      continue;
    }
    seen.add(q.id);
    if (room <= 0) {
      noRoom++;
      continue;
    }
    const copy = builtInCopy(q, { checked: opts.checked, id: opts.makeId?.() });
    if (questionProblems(copy).length > 0) continue;
    room--;
    added.push(copy);
  }
  if (added.length === 0) return { bank, added, repeated, noRoom };
  return { bank: { ...bank, questions: [...bank.questions, ...added] }, added, repeated, noRoom };
}

/** The quiz without these copies (the Undo of `copyIntoQuiz`). */
export function removeQuestions<B extends Pick<QuizBank, "questions">>(
  bank: B,
  ids: readonly string[]
): B {
  const gone = new Set(ids);
  if (!bank.questions.some((q) => gone.has(q.id))) return bank;
  return { ...bank, questions: bank.questions.filter((q) => !gone.has(q.id)) };
}
