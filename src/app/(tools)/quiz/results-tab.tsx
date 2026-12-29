"use client";

/**
 * Results: every run, newest first (its day, quiz, mode and score, and how
 * each question went), each deletable with Undo, and the weak topics from
 * recent practice, each with "Practise … again". A live or one-screen run
 * whose quiz or set is still here offers "Practise the missed ones": the
 * questions under half the team got right. Counts only: never a name.
 * Example runs count towards weak topics only while there are no others.
 */

import { useEffect, useRef } from "react";
import { BarChart3, Target, Trash2 } from "lucide-react";
import { Meter } from "@/components/ink/meter";
import { AnswerWheel, QuestionPip, type MarkedQuestion } from "@/components/quiz/answer-marks";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { Button } from "@/components/ui/button";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { AMR_LEADERBOARD } from "@/lib/mascot/pictures/leaderboard";
import { dayText, percentText } from "@/lib/quiz-tool/format";
import {
  QUIZ_RUN_MODE_LABEL,
  WEAK_TOPIC_BELOW,
  isExampleRun,
  runSourceId,
  weakTopics,
} from "@/lib/quiz-tool/runs";
import { missedPrompts } from "@/lib/quiz-tool/team-runs";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizRun } from "@/lib/stores/workspace-types";
import { removeWithUndo } from "@/lib/utils/undoable";
import { quizRunsToMarkdown, runScoreText } from "./markdown";

/** A run's questions as a line each: practice says right or missed, a team run how many were right. */
function questionResult(run: QuizRun, q: QuizRun["questions"][number]): string {
  if (q.skipped) return "Skipped";
  if (run.mode === "practice")
    return q.answered === 0 ? "Time ran out" : q.right > 0 ? "Right" : "Missed";
  return `${q.right} of ${q.answered} right (${percentText(q.right, q.answered)})`;
}

/** How right a question went: right or not for one person, the share of the answers for a team. */
function runMark(q: QuizRun["questions"][number]): Omit<MarkedQuestion, "id"> {
  if (q.skipped) return { mark: "open", fraction: 0 };
  const fraction = q.answered > 0 ? Math.min(1, q.right / q.answered) : 0;
  return { mark: fraction >= 1 ? "right" : fraction > 0 ? "partly" : "missed", fraction };
}

const runMarks = (run: QuizRun): MarkedQuestion[] =>
  run.questions.map((q, i) => ({ id: String(i), ...runMark(q) }));

export function ResultsTab({
  runs,
  open,
  onOpened,
  today,
  onPractise,
  onPractiseMissed,
  canPractise,
  log,
}: {
  runs: readonly QuizRun[];
  /** A run a link asked to open, and when, until it has been opened. */
  open: { id: string; n: number } | null;
  /** Called with the request's `n` once acted on, so a remount doesn't open it again. */
  onOpened: (n: number) => void;
  today: string;
  onPractise: (source: string, topic: string) => void;
  /** Practise these questions of a quiz or set (the ones most of the team missed). */
  onPractiseMissed: (source: string, prompts: string[]) => void;
  /** Whether a run's quiz or set is still here to practise. */
  canPractise: (source: string) => boolean;
  log: (runId: string) => (action: string, payload: Record<string, unknown>) => void;
}) {
  const refs = useRef(new Map<string, HTMLDetailsElement | null>());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  /** Where focus goes after a delete: the next run's summary, or "list" (the list, or its empty state). */
  const focusAfter = useRef<string | "list" | null>(null);

  useEffect(() => {
    if (!open) return;
    onOpened(open.n);
    const el = refs.current.get(open.id);
    if (!el) return;
    el.open = true;
    el.querySelector<HTMLElement>("summary")?.focus();
  }, [open, onOpened]);

  useEffect(() => {
    const want = focusAfter.current;
    if (!want) return;
    focusAfter.current = null;
    // The last result gone, the heading has gone with the list: the empty state takes focus.
    if (want === "list") (headingRef.current ?? emptyRef.current)?.focus();
    else refs.current.get(want)?.querySelector<HTMLElement>("summary")?.focus();
  });

  const onlyExamples = runs.length > 0 && runs.every(isExampleRun);
  const weak = weakTopics(runs, { includeExamples: onlyExamples });
  const markdown = quizRunsToMarkdown(runs, { today });

  const remove = (run: QuizRun) => {
    const at = runs.findIndex((r) => r.id === run.id);
    const next = runs[at + 1] ?? runs[at - 1];
    removeWithUndo<QuizRun>({
      label: `Deleted the result of “${run.title.length > 40 ? `${run.title.slice(0, 39)}…` : run.title}”`,
      update: (fn) => useWorkspaceStore.setState((s) => ({ quizRuns: fn(s.quizRuns ?? []) })),
      match: (r) => r.id === run.id,
    });
    log(run.id)(QUIZ_ACTIONS.RUN_REMOVED, { runId: run.id });
    focusAfter.current = next ? next.id : "list";
  };

  if (runs.length === 0) {
    return (
      // Focusable, so focus has somewhere to land when the last result is deleted.
      <div
        ref={emptyRef}
        tabIndex={-1}
        className="min-w-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <EmptyState picture={AMR_LEADERBOARD} icon={BarChart3}>
          No results yet. Practise, save a live quiz&apos;s results or play on one screen, and they
          land here.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <section aria-labelledby="quiz-weak" className="min-w-0 space-y-2">
        <h2 id="quiz-weak" className="text-base font-semibold text-text">
          Weak topics
        </h2>
        {weak.length === 0 ? (
          <p className="text-sm text-sub">
            None yet: a topic shows here once recent practice asked it 4 times or more with under
            60% right.
          </p>
        ) : (
          <ul className="min-w-0 space-y-2">
            {weak.map((t) => (
              <li key={t.topic} className="flex min-w-0 flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1 basis-40 space-y-0.5">
                  <span className="block break-words text-sm text-text">
                    <span className="font-medium">{t.topic}</span>: {t.right} of {t.asked} right
                  </span>
                  <Meter
                    small
                    value={t.right}
                    max={t.asked}
                    flag={t.asked * WEAK_TOPIC_BELOW}
                    fill="bg-warning"
                    className="max-w-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto max-w-full gap-1.5 whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto"
                  onClick={() => onPractise(t.practice, t.topic)}
                >
                  <Target aria-hidden="true" />
                  Practise {t.topic} again
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="quiz-runs" className="min-w-0 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2
            id="quiz-runs"
            ref={headingRef}
            tabIndex={-1}
            className="text-base font-semibold text-text outline-none"
          >
            Every result
          </h2>
          <ExportButton filename="quiz-results" markdown={markdown} clipboardText={markdown} />
        </div>
        <ul className="min-w-0 space-y-2">
          {runs.map((run, at) => {
            const day = dayText(run.day) || run.day;
            // Its place in the list keeps the name unique: the same set practised twice
            // in a day can share the title, the day and the score.
            const deleteLabel = `Delete result ${at + 1}: ${run.title}, ${day}, ${runScoreText(run)}`;
            const missed =
              run.mode !== "practice" && canPractise(runSourceId(run)) ? missedPrompts(run) : [];
            return (
              <li key={run.id} className="min-w-0 rounded-lg border border-border bg-card">
                <details
                  ref={(el) => {
                    refs.current.set(run.id, el);
                  }}
                  className="min-w-0"
                >
                  <summary className="flex min-w-0 cursor-pointer items-center gap-3 px-3 py-2 pointer-coarse:min-h-11">
                    <span className="flex h-10 w-10 shrink-0">
                      <AnswerWheel marks={runMarks(run)} className="h-10 w-10" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="min-w-0 flex-1 basis-48 break-words text-sm font-medium text-text">
                        {run.title}
                      </span>
                      <span className="text-xs text-sub">
                        {day} · {QUIZ_RUN_MODE_LABEL[run.mode]} · {runScoreText(run)}
                      </span>
                    </span>
                  </summary>
                  <div className="min-w-0 space-y-2 border-t border-border px-3 py-2">
                    <ol className="min-w-0 space-y-1">
                      {run.questions.map((q, i) => (
                        <li
                          key={i}
                          className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 text-sm"
                        >
                          <span className="flex min-w-0 flex-1 basis-48 items-start gap-2 text-text">
                            <QuestionPip {...runMark(q)} />
                            <span className="min-w-0 break-words">
                              {i + 1}. {q.prompt}
                            </span>
                          </span>
                          <span className="font-data text-xs text-sub">
                            {questionResult(run, q)}
                          </span>
                        </li>
                      ))}
                    </ol>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      {missed.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          aria-label={`Practise the missed ones from result ${at + 1}: ${run.title}, ${day}`}
                          onClick={() => onPractiseMissed(runSourceId(run), missed)}
                        >
                          <Target aria-hidden="true" />
                          Practise the missed ones
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="danger-ghost"
                        size="sm"
                        className="gap-1.5"
                        aria-label={deleteLabel}
                        onClick={() => remove(run)}
                      >
                        <Trash2 aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
