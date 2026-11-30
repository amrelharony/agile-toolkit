/**
 * Quiz — the live quiz room's verbs (the base's; Quiz's chain owns this file
 * after the pin and adds its own verbs beside these, keeping them).
 *
 * Category: Performance & Career (tools plan, phase 3)
 * Agent surface: tool.quiz.* (on Quiz's page through its own group, and on
 * Know Each Other's and Ice Breaker's pages through PAGE_ACTIONS)
 * Backing store: none. A live quiz lives in the host's tab (its keys, its
 *   channel, who picked what), so these reach it through the controller the
 *   host's room registers (lib/quiz/live), and only in that browser.
 *
 *   1. room_status     — the live quiz in counts: where the game is, how
 *                        many answered and are here, the time left.
 *   2. next            — start the game, or open the next question after an
 *                        answer or the leaderboard, or finish after the last.
 *   3. reveal          — close the open question and show its answer.
 *   4. open_board      — show the leaderboard after an answer ("after each
 *                        question" quizzes only).
 *   5. close_question  — stop taking answers to the open question.
 *   6. add_time        — more seconds on the open question's timer.
 *
 * They reach other people's screens, so they're closed to visitors
 * (`visitor: false`), and they hand out counts only: never a player's name,
 * a question, an option or a pick, because Amr's chat goes to an AI service
 * (`liveQuizStatus`). Every answer is `{ ok: true, tool, ...status }` or
 * `{ ok: false, reason }`. Over MCP there is no page, so they say the quiz
 * runs in the host's browser tab.
 *
 * This file reaches no client module and no realtime code: only the plain
 * lib/quiz/live module and zod.
 */

import { z } from "zod";
import { registry } from "../registry";
import { NO_LIVE_QUIZ, liveQuiz, type LiveQuizControl } from "@/lib/quiz/live";

const TOOL = "tool.quiz";

/** A room verb's answer: `ok`, and the status or why not. */
type Answer = Record<string, unknown>;

/** What every verb answers over MCP: the room lives in a browser tab. */
export const QUIZ_BROWSER_ONLY =
  "A live quiz runs in the host's browser tab, so Amr can run it only on that page.";

const browserOnly = async (): Promise<Answer> => ({
  ok: false as const,
  reason: QUIZ_BROWSER_ONLY,
});

/** The live quiz's status after `move` (null: done), or why not. */
function withQuiz(move: (q: LiveQuizControl) => string | null): Answer {
  const quiz = typeof window === "undefined" ? null : liveQuiz();
  if (!quiz) return { ok: false as const, reason: NO_LIVE_QUIZ };
  const why = move(quiz);
  if (why !== null) return { ok: false as const, reason: why };
  return { ok: true as const, tool: quiz.kind, ...quiz.status() };
}

// ──────── tool.quiz.room_status ────────
registry.register({
  id: `${TOOL}.room_status`,
  toolId: TOOL,
  name: "room_status",
  category: "read",
  visitor: false,
  description:
    "Live quiz room on the page (Quiz, Know Each Other's Guess the teammate or an Ice Breaker game), in counts only: the quiz's title, where the game is (lobby, question, closed, reveal, board, done), which question of how many, how many answered and how many people are in the room, the seconds left, when the leaderboard shows and whether the results are unsaved. Never a name, a question, an option or a pick.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz(() => null),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.next ────────
registry.register({
  id: `${TOOL}.next`,
  toolId: TOOL,
  name: "next",
  category: "write",
  visitor: false,
  confirmLabel: "Move the live quiz on",
  description:
    "Live quiz: in the lobby, start the game with the host's choices on the page; after a question's answer or the leaderboard, open the next question, or finish after the last. Refused while a question is open or closed but not revealed (reveal it first, or the host skips it on the page), and after the game while its results aren't saved.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.next()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.reveal ────────
registry.register({
  id: `${TOOL}.reveal`,
  toolId: TOOL,
  name: "reveal",
  category: "write",
  visitor: false,
  confirmLabel: "Show the answer",
  description:
    "Live quiz: stop taking answers to the open question (if it still takes them), score them, and show its answer and how many picked each option on everyone's screen. A poll answered by fewer than 3 shows no picks.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.reveal()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.open_board ────────
registry.register({
  id: `${TOOL}.open_board`,
  toolId: TOOL,
  name: "open_board",
  category: "write",
  visitor: false,
  confirmLabel: "Show the leaderboard",
  description:
    "Live quiz: show the leaderboard (everyone's names and points) after a question's answer. Only in a quiz whose host picked \"After each question\"; one that shows it at the end, or never, refuses.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.openBoard()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.close_question ────────
registry.register({
  id: `${TOOL}.close_question`,
  toolId: TOOL,
  name: "close_question",
  category: "write",
  visitor: false,
  confirmLabel: "Close the question",
  description:
    "Live quiz: stop taking answers to the open question now. Its answer stays hidden until reveal.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.closeQuestion()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.add_time ────────
registry.register({
  id: `${TOOL}.add_time`,
  toolId: TOOL,
  name: "add_time",
  category: "write",
  visitor: false,
  confirmLabel: ({ seconds }) => `Add ${seconds ?? 10} seconds`,
  description:
    "Live quiz: more seconds on the open question's timer (10 unless given, at most 120). Refused for a question with no time limit or once it has closed.",
  paramsSchema: z.object({
    seconds: z.number().int().min(1).max(120).optional().describe("Seconds to add (default 10)."),
  }),
  handler: async (params): Promise<Answer> => withQuiz((q) => q.addSeconds(params.seconds ?? 10)),
  mcpHandler: browserOnly,
});
