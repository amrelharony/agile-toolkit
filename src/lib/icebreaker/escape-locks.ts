/**
 * Escape the Release, the host's half: each lock as a quiz question with its
 * options and its answer, the two hints a lock, the game the page plays (on
 * this screen with the quiz's runner, or on everyone's phones in the quiz
 * room), and what a finished run comes to, in counts.
 *
 * Only the host's game chunk loads this file. The play page that shows a
 * player's clues imports ./escape-clues and never this (a test walks its
 * imports), so the answers never reach a phone before the room reveals one.
 *
 * Every word is our own. Pure: no React, no store, no AI.
 */

import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import type { PracticeState } from "@/lib/quiz/practice";
import type { QuizRoundResult } from "@/lib/quiz/result";
import type { QuizItem } from "@/lib/stores/workspace-types";
import {
  ESCAPE_LOCK_IDS,
  escapeChain,
  type EscapeChainId,
  type EscapeLockId,
} from "./escape-clues";

/** What a hint adds to the time "with hints", in seconds. */
export const ESCAPE_HINT_SECONDS = 60;
/** Hints a lock has. */
export const ESCAPE_HINTS_PER_LOCK = 2;

type LockKey = Pick<QuizItem, "kind" | "options" | "answer">;
type ByLock<T> = Readonly<Record<EscapeLockId, T>>;

const STUCK_RELEASE_KEYS: ByLock<LockKey> = {
  // Written in the right order: the room and the runner always shuffle an order question.
  "lock-1": {
    kind: "order",
    options: ["Ana", "Eli", "Ben", "Chloe", "Dev"],
    answer: [0, 1, 2, 3, 4],
  },
  "lock-2": { kind: "single", options: ["0", "1", "2", "3", "4", "5"], answer: [3] },
  "lock-3": {
    kind: "single",
    options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    answer: [2],
  },
  // Mixed by hand, so the answer isn't first; the numbers and the days
  // above keep their natural order (options are never shuffled).
  "lock-4": {
    kind: "single",
    options: ["B3WED", "E2WED", "E3TUE", "E3WED", "A3WED", "E3THU"],
    answer: [3],
  },
};

/** Each lock's options and answer, by chain (the questions come from the clues' meta). */
const LOCK_KEYS: Readonly<Record<EscapeChainId, ByLock<LockKey>>> = {
  "stuck-release": STUCK_RELEASE_KEYS,
};

const STUCK_RELEASE_HINTS: ByLock<readonly [string, string]> = {
  "lock-1": [
    "Start with who spoke first and last.",
    "Three places are left in the middle, and Eli and Ben take two of them side by side.",
  ],
  "lock-2": [
    "Count each column on its own.",
    "A blocked card still takes up a place in its column.",
  ],
  "lock-3": ["Compare each day with the day before.", "Look for the one day the number went up."],
  "lock-4": [
    "Each part of the code comes from a lock you've opened.",
    "Second speaker, then the count, then the day's first three letters.",
  ],
};

/** Each lock's two hints, by chain, gentlest first. */
const HINTS: Readonly<Record<EscapeChainId, ByLock<readonly [string, string]>>> = {
  "stuck-release": STUCK_RELEASE_HINTS,
};

/** A lock's hints. */
export function escapeHints(
  chainId: EscapeChainId,
  lockId: EscapeLockId
): readonly [string, string] {
  return HINTS[chainId][lockId];
}

/** The chain's locks as quiz questions, in the order they open. */
export function escapeLockItems(chainId: EscapeChainId): QuizItem[] {
  const chain = escapeChain(chainId);
  return chain.locks.map((lock) => {
    const key = LOCK_KEYS[chainId][lock.id];
    return {
      id: lock.id,
      kind: key.kind,
      prompt: lock.question,
      options: [...key.options],
      answer: [...key.answer],
    };
  });
}

/**
 * The game: the four locks in order, no time limit (the dock is the clock),
 * no speed points and no leaderboard. Options keep their order, so numbers
 * and days read in order; the quiz engine always shuffles the order
 * question, and the final lock's codes are stored mixed. On everyone's
 * phones the host closes each lock when the team is ready.
 */
export function escapeGame(chainId: EscapeChainId, opts: { id: string; title: string }): QuizGame {
  const game = gameFromQuestions(escapeLockItems(chainId), {
    id: opts.id,
    title: opts.title,
    shuffleQuestions: false,
    shuffleOptions: false,
    defaultSeconds: 0,
    speed: false,
    board: "never",
  });
  // Built-in and checked: every lock is playable, so a game always comes back.
  return game as QuizGame;
}

/** Per lock, in the locks' order: how many answered and how many were right. */
export interface EscapeCounts {
  right: number[];
  answered: number[];
}

const empty = (): EscapeCounts => ({
  right: ESCAPE_LOCK_IDS.map(() => 0),
  answered: ESCAPE_LOCK_IDS.map(() => 0),
});

/**
 * A finished run in counts: from the room's result (each lock found by its
 * question; a skipped lock counts 0), or from the runner's state on this
 * screen (a lock the team answered is 1 answered, and 1 right when right).
 */
export function escapeResultFrom(
  chainId: EscapeChainId,
  from: { room: QuizRoundResult } | { screen: PracticeState }
): EscapeCounts {
  const out = empty();
  const locks = escapeChain(chainId).locks;
  if ("room" in from) {
    locks.forEach((lock, i) => {
      const q = from.room.questions.find((x) => x.prompt === lock.question);
      if (!q || q.skipped) return;
      out.answered[i] = q.answered;
      out.right[i] = Math.min(q.right, q.answered);
    });
    return out;
  }
  locks.forEach((lock, i) => {
    const a = from.screen.answers.find((x) => x.id === lock.id);
    if (!a || a.timedOut) return;
    out.answered[i] = 1;
    out.right[i] = a.right ? 1 : 0;
  });
  return out;
}

/** The talk afterwards, in our words. */
export const ESCAPE_DEBRIEF: readonly string[] = Object.freeze([
  "Who held the piece you needed last, and how did you find out?",
  "What did you do when two clues didn't fit?",
  "What would you change to solve it faster with the same clues?",
]);
