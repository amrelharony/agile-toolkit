/**
 * A finished game's result: per question, how many answered and how many
 * got it right, and how many picked each option. It holds no player names
 * and no member ids, so a host may save it. Its options can still be names
 * (Know Each Other's Guess the teammate), which is why that game saves
 * nothing.
 *
 * Options, answers and counts are in bank order (as the quiz stores them),
 * whatever order the players saw.
 *
 * Pure: no React, no realtime code, no AI.
 */

import { QUIZ_POLL_MIN_ANSWERS, type QuizItemKind } from "./limits";

/**
 * The tools that run a quiz room, or a practice game on one screen. The
 * room's `QUIZ_ROOM_TOOLS` (quiz-room/protocol.ts) holds the first three.
 */
export type QuizResultTool = "know-each-other" | "quiz" | "icebreaker" | "practice";

export interface QuizResultQuestion {
  prompt: string;
  kind: QuizItemKind;
  /** Bank order. */
  options: string[];
  /** Bank indexes, as `QuizItem.answer`; [] for a poll. */
  answer: number[];
  /** Players who answered. */
  answered: number;
  /** Players fully right (0 for a poll). */
  right: number;
  /**
   * Per option, in bank order: how many picked it, or for an order question
   * how many put it in its right place. Null for a poll answered by fewer
   * than QUIZ_POLL_MIN_ANSWERS, so a small room's picks stay hidden.
   */
  counts: number[] | null;
  /** The host skipped it: no scores. */
  skipped?: true;
}

export interface QuizRoundResult {
  gameId: string;
  tool: QuizResultTool;
  /** The game's title (the host's own text). */
  title: string;
  /** ISO time the game ended. */
  closedAt: string;
  /** How many played. */
  players: number;
  /** In the order they were played. */
  questions: QuizResultQuestion[];
}

/** Text safe in one Markdown line. */
function md(text: string): string {
  return text
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/([\\`*_[\]|<>#])/g, "\\$1")
    .trim();
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "30 Nov 2026" for an ISO time, on the reader's own calendar; empty if it isn't one. */
function dayText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function questionLines(q: QuizResultQuestion, i: number): string[] {
  const lines = [`## ${i + 1}. ${md(q.prompt)}`, ""];
  if (q.skipped) {
    lines.push("Skipped.", "");
    return lines;
  }
  const right = new Set(q.answer);
  q.options.forEach((text, b) => {
    const bits: string[] = [];
    if (q.kind === "order") {
      const place = q.answer.indexOf(b);
      if (place >= 0) bits.push(`place ${place + 1}`);
      if (q.counts) bits.push(`${q.counts[b] ?? 0} put it there`);
    } else {
      if (right.has(b)) bits.push("right answer");
      if (q.counts) bits.push(`${q.counts[b] ?? 0} picked it`);
    }
    lines.push(`- ${md(text)}${bits.length ? ` (${bits.join(", ")})` : ""}`);
  });
  lines.push("");
  if (q.kind === "poll") {
    lines.push(
      q.counts
        ? `A poll: ${count(q.answered, "answer")}, no right answer.`
        : `A poll: ${count(q.answered, "answer")}. Fewer than ${QUIZ_POLL_MIN_ANSWERS} answered, so the picks stay hidden.`
    );
  } else {
    lines.push(`${q.answered} answered, ${q.right} fully right.`);
  }
  lines.push("");
  return lines;
}

/**
 * A result as Markdown: the title, when and how many played, then each
 * question with its options (in the order the quiz stores them, so not
 * lettered as any player saw them), the right answer and the counts.
 * Never a name.
 */
export function quizResultMarkdown(r: QuizRoundResult): string {
  const day = dayText(r.closedAt);
  const head = [
    `# ${md(r.title) || "Quiz"}`,
    "",
    `${day ? `${day}. ` : ""}${count(r.players, "player")}, ${count(r.questions.length, "question")}.`,
    "",
  ];
  return [...head, ...r.questions.flatMap(questionLines)].join("\n").trimEnd() + "\n";
}
