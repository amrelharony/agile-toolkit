/**
 * Quiz's Markdown: a quiz (its playable questions, lettered, with the
 * answers and why when asked), and the results (a table of runs and the
 * weak topics). Counts only in the results: never a name.
 */

import type { QuizBank, QuizRun } from "@/lib/stores/workspace-types";
import { isPlayable } from "@/lib/quiz/bank";
import { optionLetter } from "@/lib/quiz/game";
import { dayText, percentText, plural } from "@/lib/quiz-tool/format";
import { rightOrder } from "@/lib/quiz-tool/form";
import {
  QUIZ_RUN_MODE_LABEL,
  answerTotals,
  isExampleRun,
  practiceScore,
  weakTopics,
} from "@/lib/quiz-tool/runs";

/** Text safe in one Markdown line. */
function md(text: string): string {
  return text
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/([\\`*_[\]|<>#])/g, "\\$1")
    .trim();
}

/**
 * A quiz as Markdown: its title and about, then each playable question with
 * its options lettered. With `answers`, the right option is marked
 * "(answer)" and the explanation follows; an order question lists its
 * options in the right order then (its answer's, which isn't always the
 * stored order), and in A to Z order without answers (so
 * the export never gives the order away). Questions that can't be played
 * yet are left out, and the end says how many wait to be checked.
 */
export function quizToMarkdown(bank: QuizBank | null, opts: { answers: boolean }): string {
  if (!bank) return "# Quiz\n\nNo quiz yet.\n";
  const lines: string[] = [`# ${md(bank.title) || "Quiz"}`, ""];
  if (bank.about) lines.push(md(bank.about), "");
  const playable = bank.questions.filter(isPlayable);
  playable.forEach((q, i) => {
    lines.push(`## ${i + 1}. ${md(q.prompt)}`, "");
    const right = new Set(q.answer);
    const shown =
      q.kind !== "order"
        ? q.options
        : opts.answers
          ? rightOrder(q)
          : q.options.slice().sort((a, b) => a.localeCompare(b));
    shown.forEach((text, d) => {
      const mark =
        opts.answers && q.kind !== "order" && q.kind !== "poll" && right.has(d) ? " (answer)" : "";
      lines.push(`${optionLetter(d)}. ${md(text)}${mark}`);
    });
    lines.push("");
    if (q.kind === "poll") lines.push("A poll: no right answer.", "");
    else if (q.kind === "order" && opts.answers)
      lines.push("The options are in the right order.", "");
    if (opts.answers && q.explain) lines.push(`Why: ${md(q.explain)}`, "");
  });
  if (playable.length === 0) lines.push("No question can be played yet.", "");
  const toCheck = bank.questions.length - playable.length;
  if (toCheck > 0) lines.push(`${plural(toCheck, "question")} still to check.`, "");
  return lines.join("\n").trimEnd() + "\n";
}

/** "7 of 10 right", "12 players, 64% right" or "4 teams, 70% right". */
export function runScoreText(run: QuizRun): string {
  if (run.mode === "practice") {
    const s = practiceScore(run);
    return `${s.right} of ${s.of} right`;
  }
  const t = answerTotals(run);
  const who = run.players ? plural(run.players, run.mode === "screen" ? "team" : "player") : "";
  const share = `${percentText(t.right, t.answered)} right`;
  return who ? `${who}, ${share}` : share;
}

/**
 * The results as Markdown: when it was exported, a table of runs (newest
 * first), then the weak topics. Example runs count towards weak topics
 * only when there is nothing else, as on the page.
 */
export function quizRunsToMarkdown(runs: readonly QuizRun[], opts: { today: string }): string {
  const lines: string[] = ["# Quiz results", ""];
  const day = dayText(opts.today);
  if (day) lines.push(`Exported ${day}.`, "");
  if (runs.length === 0) {
    lines.push("No results yet.");
    return lines.join("\n") + "\n";
  }
  lines.push("| Date | Quiz | Mode | Questions | Score or players |", "|---|---|---|---|---|");
  for (const r of runs) {
    const asked = r.questions.filter((q) => !q.skipped).length;
    lines.push(
      `| ${dayText(r.day) || r.day} | ${md(r.title)} | ${QUIZ_RUN_MODE_LABEL[r.mode]} | ${asked} | ${runScoreText(r)} |`
    );
  }
  lines.push("");
  const onlyExamples = runs.every(isExampleRun);
  const weak = weakTopics(runs, { includeExamples: onlyExamples });
  lines.push("## Weak topics", "");
  if (weak.length === 0) lines.push("None: no topic in recent practice is under 60% right.");
  for (const t of weak) lines.push(`- ${md(t.topic)}: ${t.right} of ${t.asked} right`);
  return lines.join("\n").trimEnd() + "\n";
}
