/**
 * The live quiz open on the page, for Amr's room verbs (`tool.quiz.*`, and
 * the same verbs on Know Each Other's and Ice Breaker's pages).
 *
 * A quiz room lives in the host's page (its keys, its channel, who
 * answered what), so an action can't reach it through a store. While a
 * room is live, the host registers a small controller here; the actions
 * call it and get "No live quiz is open on this page." when there is none.
 *
 * Its status is counts only: the quiz's title (the host's own words), where
 * the game is, how many answered and how many are here. Never a player's
 * name, a prompt, an option or a pick, because an action's answer may go to
 * an AI service. `liveQuizStatus` is the one place a status is made, and it
 * copies nothing else.
 *
 * Plain module, modelled on lib/audience-wall/live.ts: no React, no
 * realtime import, no AI.
 */

import { cutText } from "@/lib/utils/cut-text";
import {
  QUIZ_BOARD_MODES,
  QUIZ_CAPS,
  QUIZ_DEFAULT_BOARD,
  type QuizBoardMode,
  type QuizPhase,
} from "./limits";

/** What Amr's verbs answer when no quiz room is live on the page. */
export const NO_LIVE_QUIZ = "No live quiz is open on this page.";

const PHASES: readonly QuizPhase[] = ["lobby", "question", "closed", "reveal", "board", "done"];

export interface LiveQuizStatus {
  /** The quiz's title, the host's own text. */
  title: string;
  phase: QuizPhase;
  /** 1-based; 0 in the lobby. */
  question: number;
  of: number;
  /** Answers to the question open now. */
  answered: number;
  /** People in the room, the host included. */
  people: number;
  /** Seconds left on the question's timer, or null with no timer running. */
  secondsLeft: number | null;
  board: QuizBoardMode;
  /** Results that would be lost: the game ended and they aren't saved yet. */
  unsaved: boolean;
}

export interface LiveQuizControl {
  /** The page's tool: "quiz", "know-each-other" or "icebreaker". */
  kind: string;
  status(): LiveQuizStatus;
  /** Each command returns null when done, or a sentence saying why not. */
  next(): string | null;
  reveal(): string | null;
  openBoard(): string | null;
  closeQuestion(): string | null;
  addSeconds(seconds: number): string | null;
}

const whole = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;

/**
 * A status from the host's view, copying only the fields above (counts, the
 * phase, the board mode and the title cut to its cap). Anything else the
 * view holds (players, names, the question, picks) is left behind.
 */
export function liveQuizStatus(view: {
  title: unknown;
  phase: unknown;
  question: unknown;
  of: unknown;
  answered: unknown;
  people: unknown;
  secondsLeft: unknown;
  board: unknown;
  unsaved: unknown;
}): LiveQuizStatus {
  const of = whole(view.of);
  const phase = PHASES.includes(view.phase as QuizPhase) ? (view.phase as QuizPhase) : "lobby";
  return {
    title: typeof view.title === "string" ? cutText(view.title, QUIZ_CAPS.title) : "",
    phase,
    question: phase === "lobby" ? 0 : Math.min(whole(view.question), of),
    of,
    answered: whole(view.answered),
    people: whole(view.people),
    secondsLeft:
      view.secondsLeft === null || view.secondsLeft === undefined ? null : whole(view.secondsLeft),
    board: (QUIZ_BOARD_MODES as readonly unknown[]).includes(view.board)
      ? (view.board as QuizBoardMode)
      : QUIZ_DEFAULT_BOARD,
    unsaved: view.unsaved === true,
  };
}

let current: LiveQuizControl | null = null;

/** The host registers its live quiz (and the returned function unregisters it). */
export function registerLiveQuiz(control: LiveQuizControl): () => void {
  current = control;
  return () => {
    if (current === control) current = null;
  };
}

/** The live quiz on the page, or null. */
export function liveQuiz(): LiveQuizControl | null {
  return current;
}
