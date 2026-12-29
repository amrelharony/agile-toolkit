"use client";

/**
 * "Just you" (the tools plan's P3.1b): a coach's own views of conflicts,
 * from Levels of conflict, apart from the team's rounds. The list gives
 * each view's situation, day and level, newest first; opening one shows
 * its verdict, how the situation moved since the view before it of the
 * same name, the results, and the "For you" box (the level's meaning, its
 * move and a question to ask yourself), with Export and Delete.
 *
 * A view is one person's: no Send to, no summary, no copyable prompt here,
 * and the page never renders this section while presenting.
 */

import { useId, useMemo, type Ref } from "react";
import { Trash2, UserRound } from "lucide-react";
import { AssessmentResults } from "@/components/assessments/results";
import { ExportButton } from "@/components/shared/export-button";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { CONFLICT_CHECK_NOTE } from "@/lib/site/assessment-disclosure";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import {
  CONFLICT_QUESTIONS,
  conflictLevel,
  conflictScore,
  conflictTrendLine,
  previousView,
} from "@/lib/team-assessments/conflict";
import { verdictLine } from "@/lib/team-assessments/verdict";
import { isExampleId } from "@/lib/utils/example-id";
import { cn } from "@/lib/utils";
import { LevelStair } from "./level-stair";
import { markdownFilename, teamAssessmentMarkdown } from "./markdown";
import { dayText } from "./results-section";

/** A view's level, read as the list shows it. */
function levelOf(inst: AssessmentInstrument, view: AssessmentRound): number | null {
  return conflictLevel(inst, scoreRound(inst, view))?.n ?? null;
}

/** "Level 3", or "No clear level". */
const levelText = (n: number | null) => (n === null ? "No clear level" : `Level ${n}`);

/** What one view reads: its verdict, trend and "For you" lines, and its export. */
export function conflictViewReading(
  inst: AssessmentInstrument,
  view: AssessmentRound,
  views: readonly AssessmentRound[]
) {
  const score = conflictScore(inst, scoreRound(inst, view));
  const verdict = verdictLine(inst, score);
  const level = conflictLevel(inst, score);
  const before = previousView(view, views);
  const trend = before
    ? conflictTrendLine(level?.n ?? null, levelOf(inst, before), before.date)
    : null;
  const dimension = level ? inst.dimensions.find((d) => d.id === level.id) : undefined;
  const next = level ? score.dimensions[level.n - 1]?.band?.next : undefined;
  const question = level ? CONFLICT_QUESTIONS[level.id] : undefined;
  const forYou = level
    ? [dimension?.about, next, question ? `A question for you: ${question}` : undefined].filter(
        (l): l is string => Boolean(l)
      )
    : [];
  const markdown = teamAssessmentMarkdown(view, { inst, score, verdict, trend, forYou });
  return { score, verdict, trend, forYou, markdown };
}

export interface JustYouProps {
  /** The coach's own views, oldest first (`readTeamRounds`, audience "self"). */
  views: readonly AssessmentRound[];
  /** Levels of conflict, loaded (null while it loads). */
  instrument: AssessmentInstrument | null;
  /** The view open, by id. */
  openId: string | null;
  onOpen: (id: string) => void;
  /** Delete a view (the page offers Undo and moves focus). */
  onDelete: (view: AssessmentRound) => void;
  /** Say the check's note here (it isn't already shown beside its form). */
  showNote: boolean;
  headingRef?: Ref<HTMLSpanElement>;
}

export function JustYou({
  views,
  instrument,
  openId,
  onOpen,
  onDelete,
  showNote,
  headingRef,
}: JustYouProps) {
  const newestFirst = useMemo(() => [...views].reverse(), [views]);
  const open = views.find((v) => v.id === openId) ?? null;
  // Each Open button's name: the situation and the day, numbered when two match.
  const names = useMemo(() => {
    const seen = new Map<string, number>();
    return new Map(
      newestFirst.map((v) => {
        const base = `${v.name}, ${dayText(v.date)}`;
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return [v.id, n > 1 ? `${base} (${n})` : base];
      })
    );
  }, [newestFirst]);

  return (
    <SectionCard
      title={
        <span ref={headingRef} tabIndex={-1} className="outline-none">
          Just you
        </span>
      }
      icon={UserRound}
      contentClassName="space-y-4"
    >
      {showNote && <p className="text-sm text-sub">{CONFLICT_CHECK_NOTE}</p>}
      <ul aria-label="Your views of conflicts, newest first" className="min-w-0 space-y-2">
        {newestFirst.map((v) => {
          const selected = v.id === openId;
          return (
            <li key={v.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-pressed={selected}
                aria-label={`Open ${names.get(v.id)}`}
                onClick={() => onOpen(v.id)}
                className={cn(
                  "h-auto min-w-0 max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto",
                  selected && "border-2 border-accent font-semibold"
                )}
              >
                {v.name}
              </Button>
              {instrument && <LevelStair level={levelOf(instrument, v)} />}
              <span className="min-w-0 text-xs text-sub">
                {dayText(v.date)}
                {instrument ? ` · ${levelText(levelOf(instrument, v))}` : ""}
                {isExampleId(v.id) ? " · example" : ""}
              </span>
            </li>
          );
        })}
      </ul>
      {open &&
        (instrument ? (
          <ConflictView
            key={open.id}
            view={open}
            views={views}
            instrument={instrument}
            onDelete={() => onDelete(open)}
          />
        ) : (
          <p role="status" className="text-sm text-sub">
            Loading the check…
          </p>
        ))}
    </SectionCard>
  );
}

function ConflictView({
  view,
  views,
  instrument,
  onDelete,
}: {
  view: AssessmentRound;
  views: readonly AssessmentRound[];
  instrument: AssessmentInstrument;
  onDelete: () => void;
}) {
  const headingId = useId();
  const forYouId = useId();
  const reading = useMemo(
    () => conflictViewReading(instrument, view, views),
    [instrument, view, views]
  );
  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-4 rounded-lg border border-border p-3"
      data-testid="conflict-view"
    >
      <div className="min-w-0 space-y-1">
        <h3 id={headingId} className="break-words text-base font-semibold text-text">
          {view.name}
        </h3>
        <p className="text-sm text-sub">{dayText(view.date)}</p>
        <p className="break-words text-base font-medium text-text" data-testid="conflict-verdict">
          {reading.verdict.text}
        </p>
        {reading.verdict.note && (
          <p className="break-words text-sm text-warning">{reading.verdict.note}</p>
        )}
        {reading.trend && <p className="text-sm text-text">{reading.trend}</p>}
      </div>
      <AssessmentResults instrument={instrument} score={reading.score} label={view.name} self />
      {reading.forYou.length > 0 && (
        <section
          aria-labelledby={forYouId}
          className="min-w-0 space-y-1 rounded-lg border border-border bg-card p-3"
        >
          <h4 id={forYouId} className="text-sm font-semibold text-text">
            For you
          </h4>
          {reading.forYou.map((line) => (
            <p key={line} className="break-words text-sm text-text">
              {line}
            </p>
          ))}
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ExportButton filename={markdownFilename(view)} markdown={reading.markdown} />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1.5 text-sub"
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete this view
        </Button>
      </div>
    </section>
  );
}
