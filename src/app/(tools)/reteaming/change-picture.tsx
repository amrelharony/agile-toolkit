import { lanePaint } from "@/components/boards/board-art";
import { TeamFlow, type FlowPerson } from "@/components/boards/team-flow";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { ChoicePicture, ChosenTick } from "@/components/ink/choice-picture";
import { InkCircle, StepLink, StepMark, type StepState } from "@/components/ink/ink-circle";
import { Tally } from "@/components/ink/tally";
import { nib } from "@/lib/ink/draft";
import { PATTERN_ART } from "@/lib/ink/drawings/options/reteaming";
import type { InkTone } from "@/lib/ink/types";
import {
  NOT_IN_TEAMS,
  STATUS_LABELS,
  checkInDay,
  checkInDue,
  teamKey,
} from "@/lib/reteaming/model";
import { patternOf } from "@/lib/reteaming/patterns";
import type { Reteaming } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * A change in pictures: its pattern, where it stands, who goes where. All
 * decorative: the page says each of them in words.
 */

/** The change's pattern, ticked once it's done. */
export function PatternMark({ r, className }: { r: Reteaming; className?: string }) {
  return (
    <ChoicePicture
      drawing={PATTERN_ART[patternOf(r.pattern).id]}
      chosen={r.status === "done"}
      className={className}
    />
  );
}

/** A team's place among the change's teams, or null when it isn't one of them. */
export function teamPlace(r: Reteaming, team: string | undefined): number | null {
  const at = team ? r.teams.findIndex((t) => teamKey(t) === teamKey(team)) : -1;
  return at < 0 ? null : at;
}

/** A team's paint, the same all over the change's page; none for people from elsewhere. */
export function teamPaint(r: Reteaming, team: string | undefined): InkTone | undefined {
  const at = teamPlace(r, team);
  return at === null ? undefined : lanePaint(at);
}

/** Everybody's team before and after, by its place. */
export const flowOf = (r: Reteaming): FlowPerson[] =>
  r.people.map((p) => ({ from: teamPlace(r, p.from), to: teamPlace(r, p.to) }));

/** The change's people on their way from the teams before to the teams after. */
export function ChangeFlow({ r, className }: { r: Reteaming; className?: string }) {
  const teams = r.teams.map((name, i) => ({ name, tone: lanePaint(i) }));
  return (
    <TeamFlow
      before={teams}
      after={teams}
      people={flowOf(r)}
      outside={{ before: NOT_IN_TEAMS, after: NOT_IN_TEAMS }}
      titles={{ before: "Before", after: "After" }}
      className={className}
    />
  );
}

export interface TrailStep {
  label: string;
  state: StepState;
  /** The day it's on, as a leaf in place of a number. */
  day?: string;
  /** The change goes no further than here. */
  end?: true;
  late?: true;
}

/** The steps of a change, as far as its status says it has come. */
export function trailOf(r: Reteaming, today: string): TrailStep[] {
  const { status } = r;
  if (status === "dropped") {
    return [
      { label: STATUS_LABELS.idea, state: "done" },
      { label: STATUS_LABELS.dropped, state: "now", end: true },
    ];
  }
  const due = checkInDue(r, today);
  const done = status === "done";
  return [
    { label: STATUS_LABELS.idea, state: status === "idea" ? "now" : "done" },
    {
      label: STATUS_LABELS.planned,
      state: done ? "done" : status === "planned" ? "now" : "next",
    },
    { label: STATUS_LABELS.done, state: done ? "done" : "next", day: r.date },
    {
      label: "Check-in",
      state: due ? "now" : "next",
      day: checkInDay(r),
      ...(due ? { late: true as const } : {}),
    },
  ];
}

const CROSS = nib("M12.6 12.4L27.6 27.8M27.2 12.2L12.8 27.4", 3.2, 6);

function StepPicture({ step, index }: { step: TrailStep; index: number }) {
  if (step.day) {
    return (
      <span className="relative inline-flex shrink-0">
        <CalendarLeaf date={step.day} tone={step.late && "warning"} />
        {step.state === "done" && <ChosenTick className="absolute -right-2 -top-1" />}
      </span>
    );
  }
  if (step.end) {
    return (
      <InkCircle seed={index + 1} tone="sub">
        <svg viewBox="0 0 40 40" className="h-full w-full" focusable="false">
          <path className="ink-fill-ink" d={CROSS} />
        </svg>
      </InkCircle>
    );
  }
  return (
    <StepMark state={step.state} seed={index + 1}>
      {index + 1}
    </StepMark>
  );
}

/** Where the change stands: an idea, planned, done on its day, checked in on. */
export function ChangeTrail({
  r,
  today,
  className,
}: {
  r: Reteaming;
  today: string;
  className?: string;
}) {
  const steps = trailOf(r, today);
  return (
    <div
      aria-hidden="true"
      // As tall as a leaf, with a day or without: giving the change one moves nothing.
      className={cn(
        "pointer-events-none grid max-w-lg grid-cols-4 text-center text-xs text-sub",
        className
      )}
      data-trail={r.status}
    >
      {steps.map((s, i) => (
        <span key={s.label} className="flex min-w-0 flex-col items-center gap-0.5">
          <span className="flex h-14 w-full items-center gap-1.5">
            {i > 0 ? <StepLink done={s.state !== "next"} /> : <span className="min-w-3 flex-1" />}
            <StepPicture step={s} index={i} />
            {i < steps.length - 1 ? (
              <StepLink done={steps[i + 1].state !== "next"} />
            ) : (
              <span className="min-w-3 flex-1" />
            )}
          </span>
          <span
            className={cn("max-w-full truncate", s.state === "now" && "font-semibold text-text")}
          >
            {s.label}
          </span>
        </span>
      ))}
    </div>
  );
}

/** Quarters on the row: the sentence beside it names them all. */
const QUARTERS = 6;

/** Changes done by quarter, a card each, the newest quarter last. */
export function QuarterCards({
  quarters,
  className,
}: {
  /** Newest first, as the page lists them. */
  quarters: readonly { quarter: string; count: number }[];
  className?: string;
}) {
  if (quarters.length === 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2",
        className
      )}
      data-quarters={quarters.length}
    >
      {quarters
        .slice(0, QUARTERS)
        .reverse()
        .map((q) => (
          <span key={q.quarter} className="flex min-w-0 flex-col gap-1 text-xs text-sub">
            <span className="border-b-[1.5px] border-text pb-1">
              <Tally
                shape="card"
                count={q.count}
                className="max-w-[7rem]"
                itemClassName="h-4 w-4"
              />
            </span>
            {q.quarter}
          </span>
        ))}
    </span>
  );
}
