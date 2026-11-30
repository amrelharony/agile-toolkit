/**
 * Practice: one person (or a group round one screen) plays a game, with
 * feedback after each answer. `PracticeRunner` drives it.
 *
 * A pure reducer on the local clock: every action that needs the time
 * carries `now`, so the same actions give the same state. Answers are
 * scored with the room's own `scoreAnswer`. Practice is untimed unless the
 * person turns the timer on; then a question with a time limit can run out
 * ("timeout"), and speed points count only if the game has speed on.
 *
 * Nothing here is stored: a page keeps what it wants from the summary or
 * the result.
 *
 * Pure: no React, no realtime code, no AI.
 */

import { QUIZ_POLL_MIN_ANSWERS } from "./limits";
import { answerSentence, bankPick, type QuizGame, type QuizPlayQuestion } from "./game";
import { scoreAnswer } from "./score";
import type { QuizResultQuestion, QuizRoundResult } from "./result";

export type PracticePhase = "ready" | "question" | "answered" | "done";

/** One answered (or timed-out) question. */
export interface PracticeAnswer {
  /** The question's id. */
  id: string;
  /** Bank indexes; [] when time ran out. */
  pick: number[];
  fraction: number;
  right: boolean;
  points: number;
  timedOut?: true;
}

export interface PracticeState {
  game: QuizGame;
  timed: boolean;
  phase: PracticePhase;
  /** The question on screen (0-based). */
  index: number;
  /** When the question on screen opened, on the local clock (ms). */
  openedAt: number | null;
  /** In the order they were answered. */
  answers: PracticeAnswer[];
}

export type PracticeAction =
  | { type: "start"; now: number }
  /** A pick in display indexes. */
  | { type: "answer"; pick: readonly number[]; now: number }
  | { type: "timeout"; now: number }
  | { type: "next"; now: number }
  | { type: "finish" };

export interface PracticeSummary {
  /** Graded questions fully right. */
  right: number;
  /** Graded questions answered or timed out (polls don't count). */
  of: number;
  points: number;
  /** Ids of graded questions not fully right, in the order played. */
  missed: string[];
  /** Questions never reached (the person finished early). */
  left: number;
}

/** A practice game, ready to start. */
export function practiceInit(game: QuizGame, opts: { timed?: boolean } = {}): PracticeState {
  return {
    game,
    timed: Boolean(opts.timed),
    phase: "ready",
    index: 0,
    openedAt: null,
    answers: [],
  };
}

/** The question on screen, or null before the start and after the end. */
export function practiceQuestion(s: PracticeState): QuizPlayQuestion | null {
  return s.phase === "question" || s.phase === "answered"
    ? (s.game.questions[s.index] ?? null)
    : null;
}

/** The answer to the question on screen, once given. */
export function practiceAnswerOf(s: PracticeState): PracticeAnswer | null {
  const q = practiceQuestion(s);
  return q && s.phase === "answered" ? (s.answers.find((a) => a.id === q.id) ?? null) : null;
}

/** Seconds the question on screen allows: 0 when untimed or it has no limit. */
export function practiceLimit(s: PracticeState): number {
  const q = practiceQuestion(s);
  return s.timed && q ? q.seconds : 0;
}

/**
 * The next state. An action that doesn't fit the phase (an answer after
 * the answer, a pick the question can't take, "next" before answering)
 * changes nothing.
 */
export function practiceReducer(s: PracticeState, a: PracticeAction): PracticeState {
  switch (a.type) {
    case "start":
      if (s.phase !== "ready") return s;
      return { ...s, phase: "question", index: 0, openedAt: a.now, answers: [] };
    case "answer": {
      const q = practiceQuestion(s);
      if (!q || s.phase !== "question") return s;
      const pick = bankPick(q, a.pick);
      if (!pick) return s;
      const limitMs = practiceLimit(s) * 1000;
      const score = scoreAnswer(q, pick, {
        speed: s.game.speed && limitMs > 0,
        elapsedMs: Math.max(0, a.now - (s.openedAt ?? a.now)),
        limitMs,
      });
      return { ...s, phase: "answered", answers: [...s.answers, { id: q.id, pick, ...score }] };
    }
    case "timeout": {
      const q = practiceQuestion(s);
      if (!q || s.phase !== "question" || practiceLimit(s) === 0) return s;
      const answer: PracticeAnswer = {
        id: q.id,
        pick: [],
        fraction: 0,
        right: false,
        points: 0,
        timedOut: true,
      };
      return { ...s, phase: "answered", answers: [...s.answers, answer] };
    }
    case "next":
      if (s.phase !== "answered") return s;
      if (s.index + 1 >= s.game.questions.length) return { ...s, phase: "done", openedAt: null };
      return { ...s, phase: "question", index: s.index + 1, openedAt: a.now };
    case "finish":
      if (s.phase === "done") return s;
      return { ...s, phase: "done", openedAt: null };
    default:
      return s;
  }
}

/**
 * What practice says after an answer: "Right. Plus 1,000 points.", "Partly
 * right. Plus 500 points. The right answers were A and C.", "Not quite. The
 * answer was B, …", "Time's up. The answer was …", or for a poll "Thanks. A
 * poll has no right answer."
 */
export function practiceFeedback(q: QuizPlayQuestion, a: PracticeAnswer): string {
  if (q.kind === "poll") {
    return a.timedOut
      ? "Time's up. A poll has no right answer."
      : "Thanks. A poll has no right answer.";
  }
  const points =
    a.points > 0
      ? ` Plus ${a.points.toLocaleString("en-GB")} ${a.points === 1 ? "point" : "points"}.`
      : "";
  if (a.right) return `Right.${points}`;
  const lead = a.timedOut ? "Time's up." : a.fraction > 0 ? "Partly right." : "Not quite.";
  return `${lead}${points} ${answerSentence(q)}`;
}

/** The score so far (or at the end). */
export function practiceSummary(s: PracticeState): PracticeSummary {
  const kinds = new Map(s.game.questions.map((q) => [q.id, q.kind]));
  const graded = s.answers.filter((a) => kinds.get(a.id) !== "poll");
  return {
    right: graded.filter((a) => a.right).length,
    of: graded.length,
    points: s.answers.reduce((sum, a) => sum + a.points, 0),
    missed: graded.filter((a) => !a.right).map((a) => a.id),
    left: Math.max(0, s.game.questions.length - s.answers.length),
  };
}

/**
 * A finished practice as a result (tool "practice", one player), for a page
 * that keeps results: per question, answered and right as 0 or 1, and its
 * pick as counts; a question never reached reads as skipped.
 */
export function practiceResult(s: PracticeState, closedAt: string): QuizRoundResult {
  const byId = new Map(s.answers.map((a) => [a.id, a]));
  const questions: QuizResultQuestion[] = s.game.questions.map((q) => {
    const a = byId.get(q.id);
    const base = {
      prompt: q.prompt,
      kind: q.kind,
      options: q.options.slice(),
      answer: q.answer.slice(),
    };
    if (!a) return { ...base, answered: 0, right: 0, counts: null, skipped: true };
    const answered = a.timedOut ? 0 : 1;
    let counts: number[] | null = q.options.map((_, b) =>
      q.kind === "order" ? (a.pick[q.answer.indexOf(b)] === b ? 1 : 0) : a.pick.includes(b) ? 1 : 0
    );
    if (q.kind === "poll" && answered < QUIZ_POLL_MIN_ANSWERS) counts = null;
    return { ...base, answered, right: a.right ? 1 : 0, counts };
  });
  return {
    gameId: s.game.id,
    tool: "practice",
    title: s.game.title,
    closedAt,
    players: 1,
    questions,
  };
}
