/**
 * Quiz's data-aware next steps, in order:
 *  1. a quiz with drafted questions waiting for "Mark as checked";
 *  2. a live or one-screen run in the last 14 days where most of the team
 *     missed a question (3 or more answers, under half right);
 *  3. a weak practice topic (lib/quiz-tool/runs' `weakTopics`).
 *
 * lib/tools/next-steps.ts calls `quizNextSteps` through a lazy rule. Every
 * row goes through the tool's readers, and example quizzes and runs never
 * count. A topic is typed text, so it travels after the "#".
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { readQuizBanks } from "@/lib/quiz/bank";
import { isExampleId } from "@/lib/utils/example-id";
import { plural } from "./format";
import { toCheckCount } from "./pick";
import { isExampleRun, readQuizRuns, teamMisses, weakTopics } from "./runs";

/** What the rule reads from the workspace. */
export interface QuizStepsInput {
  banks: Workspace["quizBanks"];
  runs: Workspace["quizRuns"];
}

/** How far back a team run still asks to be gone over. */
export const TEAM_RUN_DAYS = 14;

/** The day `days` before a YYYY-MM-DD day. */
function daysBefore(day: string, days: number): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t)) return "";
  return new Date(t - days * 86_400_000).toISOString().slice(0, 10);
}

const short = (s: string, max = 60) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Its next steps, given today (YYYY-MM-DD). */
export function quizNextSteps(s: QuizStepsInput, today: string): NextStep[] {
  const steps: NextStep[] = [];

  const quizzes = readQuizBanks(s.banks ?? [], "quiz").filter((b) => !isExampleId(b.id));
  const toCheck = quizzes
    .map((b) => ({ bank: b, n: toCheckCount(b) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.bank.updatedAt.localeCompare(a.bank.updatedAt))[0];
  if (toCheck) {
    steps.push({
      id: "quiz-check-drafts",
      label: `Check ${plural(toCheck.n, "drafted question")} in ${short(toCheck.bank.title)}`,
      detail: "Drafts can't be played until you mark them as checked.",
      href: `/quiz?quiz=${encodeURIComponent(toCheck.bank.id)}`,
    });
  }

  const runs = readQuizRuns(s.runs ?? []).filter((r) => !isExampleRun(r));
  const since = daysBefore(today, TEAM_RUN_DAYS);
  const missed = runs.find(
    (r) =>
      r.mode !== "practice" &&
      since !== "" &&
      r.day >= since &&
      r.day <= today &&
      teamMisses(r).length > 0
  );
  if (missed) {
    const n = teamMisses(missed).length;
    steps.push({
      id: "quiz-team-missed",
      label: "Go over what most of the team missed",
      detail: `In ${short(missed.title)}, most got ${plural(n, "question")} wrong.`,
      href: `/quiz?run=${encodeURIComponent(missed.id)}`,
    });
  }

  const weak = weakTopics(runs, { limit: 1 })[0];
  if (weak) {
    steps.push({
      id: "quiz-weak-topic",
      label: `Practise ${short(weak.topic, 30)} again`,
      detail: `${weak.right} of ${weak.asked} right in recent practice.`,
      href: `/quiz?practice=${encodeURIComponent(weak.practice)}#topic=${encodeURIComponent(weak.topic)}`,
    });
  }

  return steps;
}
