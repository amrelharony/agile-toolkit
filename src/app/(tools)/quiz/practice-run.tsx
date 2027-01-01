"use client";

/**
 * A practice game being played, then its end: loaded with next/dynamic
 * when practice starts, so the engine's runner (and the vote kit's answer
 * forms it uses) never ride with the page.
 *
 * The runner gives feedback after each answer; under it, a built-in
 * question (or a copy of one) links to where to read more: "Read it in the
 * Scrum Guide" or "Read about <pattern>". On finish the runner's own end is
 * swapped for P3.5's: "7 of 10 right", a per-topic table, the missed
 * questions with their links, "Practise the missed ones" and "Try again".
 */

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { RotateCcw, Target } from "lucide-react";
import { PracticeRunner } from "@/components/quiz/practice-runner";
import { AmrBeside } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import type { QuizGame } from "@/lib/quiz/game";
import type { PracticeState, PracticeSummary } from "@/lib/quiz/practice";
import { builtInLink } from "@/lib/quiz-tool/links";
import type { BuiltInQuestion } from "@/lib/quiz/banks";
import { TOUCH_LINK } from "@/components/ui/touch-target";

/** What practice knows about each question it plays: its topic and the built-in question behind it. */
export interface PracticeMeta {
  topic?: string;
  built?: Pick<BuiltInQuestion, "guideRef" | "patternId">;
}

/** One topic's line in the end table. */
export interface TopicRow {
  topic: string;
  right: number;
  of: number;
}

/** Per topic, how many of the graded questions put to the player were right; "Other" for none. */
export function topicRows(
  state: PracticeState,
  meta: (id: string) => PracticeMeta | undefined
): TopicRow[] {
  const kinds = new Map(state.game.questions.map((q) => [q.id, q.kind]));
  const rows = new Map<string, TopicRow>();
  for (const a of state.answers) {
    if (kinds.get(a.id) === "poll") continue;
    const topic = meta(a.id)?.topic?.trim() || "Other";
    const row = rows.get(topic) ?? { topic, right: 0, of: 0 };
    row.of++;
    if (a.right) row.right++;
    rows.set(topic, row);
  }
  return Array.from(rows.values());
}

export interface PracticeEnd {
  summary: PracticeSummary;
  state: PracticeState;
}

export function PracticeRun({
  game,
  timed,
  meta,
  saveLine,
  onFinish,
  onMissed,
  onAgain,
  onDone,
}: {
  game: QuizGame;
  timed: boolean;
  meta: (id: string) => PracticeMeta | undefined;
  /** Whether the run was saved, once it finished ("Saved to Results."), or why not. */
  saveLine: string | null;
  onFinish: (end: PracticeEnd) => void;
  /** Practise only the questions missed. */
  onMissed: (ids: string[]) => void;
  /** The same questions in the same order. */
  onAgain: () => void;
  /** Back to the picker. */
  onDone: () => void;
}) {
  const [end, setEnd] = useState<PracticeEnd | null>(null);
  const endRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (end) endRef.current?.focus();
  }, [end]);

  const link = (id: string) => {
    const built = meta(id)?.built;
    return built ? builtInLink(built) : null;
  };

  if (!end) {
    return (
      <PracticeRunner
        game={game}
        timed={timed}
        headingLevel={3}
        afterAnswer={(q) => {
          const l = link(q.id);
          return l ? (
            <Link
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className={`text-sm text-accent underline underline-offset-2 ${TOUCH_LINK}`}
            >
              {l.label}
              {l.part ? `: ${l.part}` : ""}
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          ) : null;
        }}
        onFinish={(summary, state) => {
          const e = { summary, state };
          setEnd(e);
          onFinish(e);
        }}
      />
    );
  }

  const { summary, state } = end;
  const rows = topicRows(state, meta);
  const missed = state.game.questions.filter((q) => summary.missed.includes(q.id));

  return (
    <section aria-labelledby="quiz-practice-end" className="min-w-0 space-y-4">
      <AmrBeside picture={AMR_WELL_PLAYED} size="md">
        <div className="space-y-2">
          <h3
            ref={endRef}
            id="quiz-practice-end"
            tabIndex={-1}
            className="text-lg font-semibold text-text outline-none"
          >
            {summary.of > 0
              ? `${summary.right} of ${summary.of} right`
              : "Nothing was scored this time"}
          </h3>
          {summary.left > 0 && (
            <p className="text-sm text-sub">
              You finished with {summary.left} {summary.left === 1 ? "question" : "questions"} to
              go.
            </p>
          )}
          {saveLine && <p className="text-sm text-sub">{saveLine}</p>}
        </div>
      </AmrBeside>

      {rows.length > 0 && (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-0 text-left text-sm">
            <caption className="sr-only">Right answers by topic</caption>
            <thead>
              <tr className="border-b border-border text-xs text-sub">
                <th scope="col" className="py-1 pr-3 font-medium">
                  Topic
                </th>
                <th scope="col" className="py-1 pr-3 font-medium">
                  Right
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.topic} className="border-b border-border">
                  <th
                    scope="row"
                    className="py-1.5 pr-3 font-normal text-text [overflow-wrap:anywhere]"
                  >
                    {r.topic}
                  </th>
                  <td className="py-1.5 pr-3 font-data text-text">
                    {r.right} of {r.of}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {missed.length > 0 && (
        <div className="min-w-0 space-y-2">
          <h4 className="text-sm font-semibold text-text">Missed questions</h4>
          <ul className="min-w-0 space-y-2">
            {missed.map((q) => {
              const l = link(q.id);
              return (
                <li key={q.id} className="min-w-0 break-words text-sm text-text">
                  {q.prompt}
                  {l && (
                    <>
                      {" "}
                      <Link
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`text-accent underline underline-offset-2 ${TOUCH_LINK}`}
                      >
                        {l.label}
                        <span className="sr-only">: {q.prompt}</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </Link>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {missed.length > 0 && (
          <Button
            type="button"
            variant="toolkit"
            className="gap-1.5"
            onClick={() => onMissed(missed.map((q) => q.id))}
          >
            <Target aria-hidden="true" />
            Practise the missed ones
          </Button>
        )}
        <Button type="button" variant="outline" className="gap-1.5" onClick={onAgain}>
          <RotateCcw aria-hidden="true" />
          Try again
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Pick other questions
        </Button>
      </div>
    </section>
  );
}
