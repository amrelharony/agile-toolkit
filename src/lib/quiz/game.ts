/**
 * A game: questions picked from a quiz (or built in memory, as Know Each
 * Other's Guess the teammate is), each with its options in the order the
 * players see them and its time limit settled.
 *
 * Two orders matter. A question's `options` and `answer` stay in bank
 * order, as stored; `order` maps each display position to its bank index.
 * Players pick display indexes; `bankPick` turns a pick into bank indexes
 * before it is scored, and `displayAnswer` turns the answer into display
 * indexes for a reveal. True or false is never shuffled. An order question
 * is always shuffled, and never shown already in its right order.
 *
 * Only playable questions join a game (`isPlayable`: never a draft that
 * hasn't been checked, never one with "[…]" to fill in).
 *
 * Pure: no React, no realtime code, no AI.
 */

import type { QuizItem } from "@/lib/stores/workspace-types";
import { createRng, shuffle, type Rng } from "@/lib/utils/random";
import { cutText } from "@/lib/utils/cut-text";
import { isPlayable } from "./bank";
import {
  QUIZ_CAPS,
  QUIZ_DEFAULT_BOARD,
  QUIZ_DEFAULT_SECONDS,
  type QuizBoardMode,
  type QuizItemKind,
} from "./limits";

/** A question in play: a quiz question with its display order and time limit. */
export type QuizPlayQuestion = Omit<QuizItem, "seconds"> & {
  /** Display index → bank index, a permutation of every option index. */
  order: number[];
  /** Seconds to answer; 0 is no time limit. */
  seconds: number;
};

export interface QuizGame {
  id: string;
  /** At most QUIZ_CAPS.title. */
  title: string;
  /** 1 to QUIZ_CAPS.gameItems. */
  questions: QuizPlayQuestion[];
  /** Faster answers score more (live, with a time limit only). */
  speed: boolean;
  board: QuizBoardMode;
  /** Close and reveal a timed question when its time is up. */
  autoReveal: boolean;
}

export interface GameOptions {
  id: string;
  title: string;
  /** The same seed gives the same game, so "Try again" can repeat it. None: a fresh one. */
  seed?: number | string;
  shuffleQuestions?: boolean;
  /** Shuffle single, multi and poll options. True or false never moves; order always does. */
  shuffleOptions?: boolean;
  /** The quiz's time limit for a question that sets none; absent: QUIZ_DEFAULT_SECONDS. */
  defaultSeconds?: number;
  speed?: boolean;
  board?: QuizBoardMode;
  autoReveal?: boolean;
  /** The most questions to play, 1 to QUIZ_CAPS.gameItems (the default). */
  max?: number;
}

/** The letters options are shown with, A to F. */
export const QUIZ_OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

/** An option's letter by its display index ("A" for 0). */
export function optionLetter(displayIndex: number): string {
  return QUIZ_OPTION_LETTERS[displayIndex] ?? String(displayIndex + 1);
}

const identity = (n: number) => Array.from({ length: n }, (_, i) => i);

const isSameOrder = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** A display order for an order question: shuffled, and never the right order itself. */
function orderQuestionOrder(answer: readonly number[], rng: Rng): number[] {
  let order = shuffle(answer, rng);
  for (let tries = 1; tries < 5 && isSameOrder(order, answer); tries++)
    order = shuffle(answer, rng);
  if (isSameOrder(order, answer)) order = [...answer.slice(1), answer[0]];
  return order;
}

function displayOrder(q: QuizItem, rng: Rng, shuffleOptions: boolean): number[] {
  const n = q.options.length;
  if (q.kind === "order") return n < 2 ? identity(n) : orderQuestionOrder(q.answer, rng);
  if (q.kind === "truefalse" || !shuffleOptions) return identity(n);
  return shuffle(identity(n), rng);
}

function playSeconds(q: QuizItem, defaultSeconds: number | undefined): number {
  const s = q.seconds ?? defaultSeconds ?? QUIZ_DEFAULT_SECONDS;
  return Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
}

/**
 * A game from these questions: the playable ones only (a repeated id plays
 * once), shuffled when asked, cut to `max`. Null when none can be played.
 */
export function gameFromQuestions(
  questions: readonly QuizItem[],
  opts: GameOptions
): QuizGame | null {
  const rng = createRng(opts.seed);
  const ids = new Set<string>();
  const playable = questions.filter((q) => {
    if (ids.has(q.id) || !isPlayable(q)) return false;
    ids.add(q.id);
    return true;
  });
  const max = Math.min(
    QUIZ_CAPS.gameItems,
    Math.max(1, Math.floor(Number.isFinite(opts.max) ? (opts.max as number) : QUIZ_CAPS.gameItems))
  );
  const picked = (opts.shuffleQuestions ? shuffle(playable, rng) : playable).slice(0, max);
  if (picked.length === 0) return null;
  return {
    id: opts.id,
    title: cutText(opts.title, QUIZ_CAPS.title),
    questions: picked.map((q) => ({
      ...q,
      order: displayOrder(q, rng, opts.shuffleOptions ?? false),
      seconds: playSeconds(q, opts.defaultSeconds),
    })),
    speed: opts.speed ?? false,
    board: opts.board ?? QUIZ_DEFAULT_BOARD,
    autoReveal: opts.autoReveal ?? true,
  };
}

/** A question's options in display order. */
export function displayOptions(q: Pick<QuizPlayQuestion, "options" | "order">): string[] {
  return q.order.map((b) => q.options[b]);
}

/**
 * The right answer in display indexes: the right options, lowest first, or
 * for an order question the right order; a poll has none.
 */
export function displayAnswer(q: Pick<QuizPlayQuestion, "kind" | "answer" | "order">): number[] {
  if (q.kind === "poll") return [];
  const shown = q.answer.map((b) => q.order.indexOf(b));
  return q.kind === "order" ? shown : shown.sort((a, b) => a - b);
}

/** The most options a player may pick: 1, all but one for a multi (at least one is wrong), all for an order. */
export function pickMaxOf(q: Pick<QuizPlayQuestion, "kind" | "options">): number {
  if (q.kind === "multi") return Math.max(1, q.options.length - 1);
  if (q.kind === "order") return q.options.length;
  return 1;
}

/**
 * Whether a player's pick (display indexes) fits the question: whole
 * numbers, each an option, none twice; one option for single, true or
 * false and a poll, 1 to `pickMaxOf` for a multi, every option for an order.
 */
export function isValidPick(
  q: Pick<QuizPlayQuestion, "kind" | "options">,
  pick: readonly number[]
): boolean {
  const n = q.options.length;
  if (!Array.isArray(pick) || pick.length === 0) return false;
  if (!pick.every((d) => Number.isInteger(d) && d >= 0 && d < n)) return false;
  if (new Set(pick).size !== pick.length) return false;
  if (q.kind === "order") return pick.length === n;
  if (q.kind === "multi") return pick.length <= pickMaxOf(q);
  return pick.length === 1;
}

/**
 * A pick in bank indexes, ready for `scoreAnswer`, or null when it doesn't
 * fit the question (`isValidPick`). Order is kept for an order question;
 * otherwise the indexes come lowest first.
 */
export function bankPick(
  q: Pick<QuizPlayQuestion, "kind" | "options" | "order">,
  displayPick: readonly number[]
): number[] | null {
  if (!isValidPick(q, displayPick)) return null;
  const bank = displayPick.map((d) => q.order[d]);
  return q.kind === "order" ? bank : bank.sort((a, b) => a - b);
}

/** A pick in display indexes, from bank indexes (`bankPick` the other way round). */
export function shownPick(
  q: Pick<QuizPlayQuestion, "kind" | "order">,
  bankIndexes: readonly number[]
): number[] {
  const shown = bankIndexes.map((b) => q.order.indexOf(b)).filter((d) => d >= 0);
  return q.kind === "order" ? shown : shown.sort((a, b) => a - b);
}

/**
 * A question as a player sees it: its options in display order, never its
 * answer. The quiz room's `QuizQuestionWire` has this shape; `QuizAnswerForm`
 * and `QuizQuestionView` take it.
 */
export interface QuizShownQuestion {
  id: string;
  /** 1-based. */
  n: number;
  of: number;
  kind: QuizItemKind;
  prompt: string;
  /** Display order. */
  options: string[];
  /** Multi only: the most options a player may pick. */
  pickMax?: number;
}

/** "A", "A and C", "C, A and B". */
function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The right answer in words, by its display letters: "The answer was B,
 * Sprint Goal.", "The right answers were A and C.", "The right order is C,
 * A, B and D." Empty for a poll (it has none).
 */
export function answerSentence(
  q: Pick<QuizPlayQuestion, "kind" | "answer" | "order" | "options">
): string {
  if (q.kind === "poll") return "";
  const shown = displayAnswer(q);
  if (q.kind === "order") return `The right order is ${andList(shown.map(optionLetter))}.`;
  if (shown.length === 1) {
    const d = shown[0];
    return `The answer was ${optionLetter(d)}, ${q.options[q.order[d]]}.`;
  }
  return `The right answers were ${andList(shown.map(optionLetter))}.`;
}

/** The shown form of a question in play: question `n` (1-based) of `of`. */
export function shownQuestion(q: QuizPlayQuestion, n: number, of: number): QuizShownQuestion {
  return {
    id: q.id,
    n,
    of,
    kind: q.kind,
    prompt: q.prompt,
    options: displayOptions(q),
    ...(q.kind === "multi" ? { pickMax: pickMaxOf(q) } : {}),
  };
}
