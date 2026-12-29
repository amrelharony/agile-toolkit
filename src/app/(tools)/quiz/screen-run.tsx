"use client";

/**
 * A game played together on one screen, then its end: loaded with
 * next/dynamic when the game starts, so the engine's runner (and the vote
 * kit's answer forms it uses) never ride with the page.
 *
 * The group agrees on an answer and locks it in. Under the feedback, a
 * built-in question links to where to read more, and with team scores the
 * host marks the teams that got it right ("Which teams got it right?",
 * 1,000 points each, as the runner scores a right answer), with the board
 * below, between questions. On finish the
 * runner's own end is swapped for this one: the final board (or "7 of 10
 * right" without teams), whether it was saved, "Play again" and "Done".
 *
 * Team names live in this component's memory only and are never saved.
 * Nothing here reaches the AI kit or a live room.
 */

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Check, RotateCcw } from "lucide-react";
import { RankMark } from "@/components/ink/ink-circle";
import { Meter } from "@/components/ink/meter";
import { PlaceMark } from "@/components/ink/place-mark";
import { AnswerWheel, questionMarks } from "@/components/quiz/answer-marks";
import { PracticeRunner } from "@/components/quiz/practice-runner";
import { AmrBeside } from "@/components/shared/amr-still";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import { Button } from "@/components/ui/button";
import { AMR_LEADERBOARD } from "@/lib/mascot/pictures/leaderboard";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import type { QuizGame } from "@/lib/quiz/game";
import type { PracticeState, PracticeSummary } from "@/lib/quiz/practice";
import { plural } from "@/lib/quiz-tool/format";
import { builtInLink } from "@/lib/quiz-tool/links";
import { TEAM_POINTS, teamBoard, type TeamRow } from "@/lib/quiz-tool/team-runs";
import type { PracticeMeta } from "./practice-run";

/** Per question id, the teams (by their place in the list) marked right. */
export type TeamMarks = ReadonlyMap<string, ReadonlySet<number>>;

export interface ScreenEnd {
  summary: PracticeSummary;
  state: PracticeState;
  marks: TeamMarks;
}

const pointsText = (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "point" : "points"}`;

/**
 * The board's table: each team's right answers and points, most points first.
 * A team's place is a circled number once it has points, and a medal at the end
 * (teams level on points share one); its points lie in a tube that every question right
 * would fill.
 */
function Board({
  rows,
  full,
  caption,
  hideCaption = false,
}: {
  rows: readonly TeamRow[];
  /** The points a team would have with every question of the game right. */
  full: number;
  caption: string;
  /** The heading above already names it. */
  hideCaption?: boolean;
}) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-0 text-left text-sm">
        <caption
          className={hideCaption ? "sr-only" : "pb-1 text-left text-sm font-medium text-text"}
        >
          {caption}
        </caption>
        <thead>
          <tr className="border-b border-border text-xs text-sub">
            <th scope="col" className="py-1 pr-3 font-medium">
              Team
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              Right
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              Points
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const place = rows.filter((o) => o.points > r.points).length + 1;
            return (
              <tr key={r.team} className="border-b border-border">
                <th
                  scope="row"
                  className="py-1.5 pr-3 font-normal text-text [overflow-wrap:anywhere]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-9 w-8 shrink-0 items-center justify-center"
                      aria-hidden="true"
                    >
                      {r.points > 0 &&
                        (hideCaption ? (
                          <PlaceMark place={place} />
                        ) : (
                          <RankMark rank={place} decorative />
                        ))}
                    </span>
                    <span className="min-w-0">{r.name}</span>
                  </span>
                </th>
                <td className="py-1.5 pr-3 font-data text-text">{r.right}</td>
                <td className="py-1.5 pr-3 font-data text-text">
                  {r.points.toLocaleString("en-GB")}
                  <Meter small value={r.points} max={full} className="mt-1 w-24 sm:w-48" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Who leads the final board: "Team 2 won with 4,000 points." or a tie. */
export function winnerLine(rows: readonly TeamRow[]): string {
  const top = rows[0];
  if (!top || top.points === 0) return "No team scored this time.";
  const tied = rows.filter((r) => r.points === top.points);
  if (tied.length === 1) return `${top.name} won with ${pointsText(top.points)}.`;
  return `A tie for first at ${pointsText(top.points)}: ${tied.map((r) => r.name).join(", ")}.`;
}

export function ScreenRun({
  game,
  teams,
  meta,
  saveLine,
  onFinish,
  onAgain,
  onDone,
}: {
  game: QuizGame;
  /** The teams keeping score, in the order typed; empty without team scores. */
  teams: readonly string[];
  meta: (id: string) => PracticeMeta | undefined;
  /** Whether the game was saved, once it finished ("Saved to Results."), or why not. */
  saveLine: string | null;
  onFinish: (end: ScreenEnd) => void;
  /** The same questions again. */
  onAgain: () => void;
  /** Back to the Live quiz tab's choices. */
  onDone: () => void;
}) {
  const [marks, setMarks] = useState<Map<string, Set<number>>>(() => new Map());
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const [end, setEnd] = useState<ScreenEnd | null>(null);
  const endRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (end) endRef.current?.focus();
  }, [end]);

  // A poll has no right answer, but the host may mark a team on it all the same.
  const full = TEAM_POINTS * game.questions.length;

  const toggle = (questionId: string, team: number) =>
    setMarks((prev) => {
      const next = new Map(prev);
      const set = new Set(next.get(questionId) ?? []);
      if (set.has(team)) set.delete(team);
      else set.add(team);
      next.set(questionId, set);
      return next;
    });

  if (!end) {
    return (
      <PracticeRunner
        game={game}
        headingLevel={3}
        afterAnswer={(q) => {
          const built = meta(q.id)?.built;
          const l = built ? builtInLink(built) : null;
          const marked = marks.get(q.id) ?? new Set<number>();
          return (
            <div className="min-w-0 space-y-3">
              {l && (
                <Link
                  href={l.href}
                  className={`text-sm text-accent underline underline-offset-2 ${TOUCH_LINK}`}
                >
                  {l.label}
                  {l.part ? `: ${l.part}` : ""}
                </Link>
              )}
              {teams.length > 0 && (
                <>
                  <fieldset className="min-w-0 space-y-2">
                    <legend className="text-sm font-medium text-text">
                      Which teams got it right?
                    </legend>
                    <div className="flex min-w-0 flex-wrap gap-2">
                      {teams.map((name, t) => {
                        const on = marked.has(t);
                        return (
                          <Button
                            key={t}
                            type="button"
                            size="sm"
                            variant={on ? "toolkit" : "outline"}
                            aria-pressed={on}
                            className="h-auto min-w-0 max-w-full gap-1.5 whitespace-normal py-1 [overflow-wrap:anywhere] md-fine:h-auto"
                            onClick={() => toggle(q.id, t)}
                          >
                            {on && <Check aria-hidden="true" />}
                            {name}
                          </Button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-sub">
                      {pointsText(TEAM_POINTS)} for each team marked.
                    </p>
                  </fieldset>
                  <Board rows={teamBoard(teams, marks)} full={full} caption="Scores so far" />
                </>
              )}
            </div>
          );
        }}
        onFinish={(summary, state) => {
          const e = { summary, state, marks: marksRef.current };
          setEnd(e);
          onFinish(e);
        }}
      />
    );
  }

  const { summary } = end;
  const rows = teams.length > 0 ? teamBoard(teams, end.marks) : [];

  return (
    <section aria-labelledby="quiz-screen-end" className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3">
        <AmrBeside picture={teams.length > 0 ? AMR_LEADERBOARD : AMR_WELL_PLAYED} size="md">
          <div className="space-y-2">
            <h3
              ref={endRef}
              id="quiz-screen-end"
              tabIndex={-1}
              className="text-lg font-semibold text-text outline-none"
            >
              {teams.length > 0
                ? "Final scores"
                : summary.of > 0
                  ? `${summary.right} of ${summary.of} right`
                  : "Nothing was scored this time"}
            </h3>
            {teams.length > 0 && <p className="text-sm text-text">{winnerLine(rows)}</p>}
            {summary.left > 0 && (
              <p className="text-sm text-sub">
                You finished with {plural(summary.left, "question")} to go.
              </p>
            )}
            {saveLine && <p className="text-sm text-sub">{saveLine}</p>}
          </div>
        </AmrBeside>
        {teams.length === 0 && (
          <AnswerWheel marks={questionMarks(end.state)} className="h-28 w-28" />
        )}
      </div>
      {rows.length > 0 && <Board rows={rows} full={full} caption="Final scores" hideCaption />}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button type="button" variant="toolkit" className="gap-1.5" onClick={onAgain}>
          <RotateCcw aria-hidden="true" />
          Play again
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    </section>
  );
}
