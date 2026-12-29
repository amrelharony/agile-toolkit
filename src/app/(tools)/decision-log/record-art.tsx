import { useMemo, type CSSProperties, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { FistOfFive, ThumbSign } from "@/components/ink/hand-sign";
import { InkArt } from "@/components/ink/ink-art";
import { StepLink, StepMark, type StepState } from "@/components/ink/ink-circle";
import { PoleFlag } from "@/components/ink/ruler";
import { DECISION_STATUS_LABEL } from "@/lib/decisions/templates";
import { isDecided, templateOf } from "@/lib/decisions/model";
import { nib } from "@/lib/ink/draft";
import {
  GAVEL_AND_FIVE,
  GAVEL_COMES_DOWN,
  LETTER_FOR_YOU,
  NEWER_SHEET_OVER,
  RUBBER_STAMP,
  SPANNER_ON_A_NUT,
  STAMP_ACCEPTED,
  STAMP_AWAITED,
  STAMP_FADED,
  STAMP_REJECTED,
  STEERING_WHEEL,
  THIS_WAY,
  WHEEL_AND_FOUR,
  WORDS_OF_ADVICE,
  WRITTEN_RECORD,
} from "@/lib/ink/drawings/options/decision-log";
import type { InkDrawing } from "@/lib/ink/types";
import type {
  Decision,
  DecisionRole,
  DecisionStatus,
  DecisionTemplate,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** The three forms, wherever one is chosen or named. */
export const FORM_ART: Readonly<Record<DecisionTemplate, InkDrawing>> = {
  adr: WRITTEN_RECORD,
  daci: WHEEL_AND_FOUR,
  rapid: GAVEL_AND_FIVE,
};

const STATUS_ART: Readonly<Record<DecisionStatus, InkDrawing>> = {
  proposed: STAMP_AWAITED,
  accepted: STAMP_ACCEPTED,
  rejected: STAMP_REJECTED,
  deprecated: STAMP_FADED,
  superseded: NEWER_SHEET_OVER,
};

/** The same drawing in pencil, its paint left out. */
const inPencil = (d: InkDrawing): InkDrawing => ({
  ...d,
  name: `${d.name}-in-pencil`,
  strokes: d.strokes.map((s) => ({
    ...s,
    tone: s.tone === "paper" ? s.tone : "sub",
    ...(s.fill ? { fill: "paper" as const } : {}),
  })),
});

const STATUS_ART_AT_ZERO: Readonly<Record<DecisionStatus, InkDrawing>> = {
  proposed: inPencil(STAMP_AWAITED),
  accepted: inPencil(STAMP_ACCEPTED),
  rejected: inPencil(STAMP_REJECTED),
  deprecated: inPencil(STAMP_FADED),
  superseded: inPencil(NEWER_SHEET_OVER),
};

/** A status on its tile: inked once a record has it. */
export function statusArt(status: DecisionStatus, count: number): InkDrawing {
  return (count > 0 ? STATUS_ART : STATUS_ART_AT_ZERO)[status];
}

const TICK = nib("M2.6 8.4Q5 10.2 6.4 13.2Q8.8 6.6 13.6 2.8", 2.6, 3);
const CROSS = `${nib("M3 3.2Q8 7.6 13 13", 2.6, 4)}${nib("M12.8 3Q8.2 8 3 12.8", 2.6, 6)}`;
const ONWARD = `${nib("M2.4 8.3Q7 7.6 12 8", 2.4, 5)}${nib("M8.4 3.4Q10.4 6.4 13.6 8Q10.4 9.8 8.6 12.8", 2.4, 7)}`;

/**
 * How each status is stamped. A proposed record has only the dashed place for
 * its stamp, and one that no longer counts has a worn stamp.
 */
const STAMPS: Readonly<Record<DecisionStatus, { look: string; mark?: string }>> = {
  proposed: {
    look: "my-1 inline-block shrink-0 rounded-full border-2 border-dashed border-info bg-card px-2.5 py-px text-xs font-medium leading-5 text-info",
  },
  accepted: { look: "ink-stamp text-success", mark: TICK },
  rejected: { look: "ink-stamp text-danger", mark: CROSS },
  deprecated: { look: "ink-stamp border-dashed text-sub outline-dashed" },
  superseded: { look: "ink-stamp text-sub", mark: ONWARD },
};

/** Where a record is in its life, as the stamp on its sheet. */
export function StatusBadge({ status }: { status: DecisionStatus }) {
  const stamp = STAMPS[status] ?? { look: "ink-stamp text-sub" };
  return (
    <span className={stamp.look}>
      {stamp.mark && (
        <svg
          viewBox="0 0 16 16"
          className="-mt-0.5 mr-1 inline-block h-3 w-3 fill-current align-middle"
          aria-hidden="true"
          focusable="false"
        >
          <path d={stamp.mark} />
        </svg>
      )}
      {DECISION_STATUS_LABEL[status] ?? status}
    </span>
  );
}

/**
 * The paper without its top right corner. Everywhere else the cut stays clear of
 * the edge: on it, a sheet that lies between two pixels lost half its line.
 */
const CORNER_OFF: CSSProperties = {
  clipPath:
    "polygon(-2px -2px, calc(100% - 20px) -2px, calc(100% - 20px) 0, 100% 20px, calc(100% + 4px) 20px, calc(100% + 4px) calc(100% + 4px), -2px calc(100% + 4px))",
};

/**
 * The sheet a record is written on, behind its words: a corner turned down, and
 * the sheet it replaced sticking out from under it. Below the tab, which is 1.5rem.
 */
export function FiledSheet({ inForce, replaces }: { inForce: boolean; replaces: boolean }) {
  return (
    <span
      className="pointer-events-none absolute inset-x-0 bottom-0 top-6 -z-10"
      aria-hidden="true"
    >
      {replaces && (
        <span
          className="absolute inset-0 left-3 translate-x-[5px] translate-y-[6px] rounded-md border-[1.5px] border-sub bg-surface-deep"
          data-older-sheet=""
        />
      )}
      <span
        className={cn("ink-box absolute inset-0", !inForce && "border-sub shadow-none")}
        style={CORNER_OFF}
      />
      <svg viewBox="0 0 20 20" className="absolute right-0 top-0 h-5 w-5" focusable="false">
        <path
          className={cn("fill-surface-deep", inForce ? "stroke-text" : "stroke-sub")}
          d="M0.6 0.9Q1.6 9 1.5 18.4Q10 18.7 19.1 19.4Z"
          strokeWidth={1.75}
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

const TAB =
  "M0 25.3C3.4 25 4.4 21 5.2 5Q5.6 1.3 9.6 1.1L90 1.4Q94 1.4 94.6 5.2C95.6 21 96.6 25 100 25.3";

/** A tab that sticks up from a sheet; it has no lower edge, so it runs on into the paper. */
function Tab({
  under = false,
  className,
  children,
}: {
  /** The tab of the sheet below. */
  under?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "relative isolate inline-flex h-[1.6rem] items-center px-3.5 pt-0.5 font-mono text-xs text-sub",
        className
      )}
      aria-hidden={under || undefined}
    >
      <svg
        viewBox="0 0 100 26"
        preserveAspectRatio="none"
        className="absolute inset-0 -z-10 h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        {/* The front tab's paint goes on past the line's feet, over the sheet's own edge. */}
        <path
          className={under ? "fill-surface-deep" : "fill-card"}
          d={under ? TAB : `${TAB}L97 27L3 27Z`}
        />
        <path
          className={cn("fill-none", under ? "stroke-sub" : "stroke-text")}
          d={TAB}
          strokeWidth={under ? 1.5 : 1.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {children}
    </span>
  );
}

/** The tabs over a record: its own number, and behind it those of the records it replaced. */
export function RecordTabs({ label, replaced }: { label: string; replaced: readonly string[] }) {
  const more = replaced.length - 2;
  return (
    <span className="absolute -top-6 left-2.5 flex items-end">
      <Tab className="z-10">{label}</Tab>
      {/* By place: two old records without a number have the same words. */}
      {replaced.slice(0, 2).map((x, i) => (
        <Tab key={i} under className="-ml-2 mb-0.5 h-[1.3rem]">
          {x}
        </Tab>
      ))}
      {more > 0 && (
        <Tab under className="-ml-2 mb-0.5 h-[1.3rem]">
          +{more}
        </Tab>
      )}
    </span>
  );
}

export interface TrailStopOf {
  state: StepState;
  /** What the record says about it; a stop still ahead has nothing to say. */
  words?: string;
  /** What a stop still ahead is for. The record's stamp says it already: not read aloud. */
  ahead?: string;
  again?: boolean;
}

/** How far a record got: raised, decided, and carried out where its form asks for that. */
export function trailOf(d: Decision): TrailStopOf[] {
  const stops: TrailStopOf[] = [
    { state: "done", words: `Raised ${d.date || "on an unknown day"}` },
  ];
  if (isDecided(d.status)) {
    stops.push({ state: "done", words: d.decidedAt ? `decided ${d.decidedAt}` : undefined });
  }
  if (d.implementedAt) stops.push({ state: "done", words: `carried out ${d.implementedAt}` });
  if (d.status === "proposed") {
    stops.push({
      state: "now",
      words: d.reopenedAt ? `reopened ${d.reopenedAt}` : undefined,
      ahead: "to decide",
      again: Boolean(d.reopenedAt),
    });
  }
  const toDo = d.status === "proposed" || d.status === "accepted";
  if (toDo && !d.implementedAt && templateOf(d) !== "adr") {
    stops.push({ state: d.status === "accepted" ? "now" : "next", ahead: "to carry out" });
  }
  return stops;
}

/** The record's days on the path it takes: ticked as far as it got. */
export function DatesTrail({ decision }: { decision: Decision }) {
  const stops = trailOf(decision);
  return (
    <span className="mt-1 block @container">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub @[24rem]:gap-x-1.5">
        {stops.map((stop, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 sm:gap-1.5"
            data-stop={stop.state}
          >
            <StepMark decorative state={stop.state} seed={i + 1} className="h-5 w-5">
              {stop.again && <RotateCcw className="h-3 w-3" />}
            </StepMark>
            {stop.words && (
              <span>
                {i > 0 && <span className="sr-only"> · </span>}
                {stop.words}
              </span>
            )}
            {!stop.words && stop.ahead && <span aria-hidden="true">{stop.ahead}</span>}
            {/* The path leaves a stop and never starts a row: on the next one it would
              hang from nothing. Where the stops take a row each there is none. */}
            {i < stops.length - 1 && (
              <StepLink
                done={stops[i + 1].state !== "next"}
                className="hidden w-8 min-w-0 flex-none @[24rem]:block"
              />
            )}
          </span>
        ))}
      </span>
    </span>
  );
}

const TICKET =
  "M4.4 2.2L23.8 2.6Q26 2.8 25.8 4.8L25.6 22.6A2.7 2.7 0 0 0 25.4 28L25.6 31.6Q25.6 33.8 23.4 33.8L4.2 33.4Q2.2 33.2 2.4 31.2L2.6 27.8A2.7 2.7 0 0 0 2.4 22.4L2.2 4.6Q2.2 2.4 4.4 2.2Z";
const TICKET_LINE = nib(TICKET, 1.9, 5);
const TICKET_TEAR = nib("M7.2 25.3L10 25.2M13 25.3L15.6 25.2M18.6 25.3L21.2 25.2", 1.5, 6);

/** An option's own ticket: A, B, C, and the tick on the one that was chosen. */
export function OptionTicket({ index, chosen }: { index: number; chosen: boolean }) {
  return (
    <span
      className="relative isolate inline-flex h-9 w-7 shrink-0 justify-center pt-1 font-data text-sm font-semibold text-text"
      aria-hidden="true"
      data-ticket={chosen ? "chosen" : ""}
    >
      <svg
        viewBox="0 0 28 36"
        className="absolute inset-0 -z-10 h-full w-full overflow-visible"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={TICKET} />
        {chosen && (
          <path className="ink-tint ink-fill-success" d={TICKET} style={{ opacity: 0.45 }} />
        )}
        <path className="ink-fill-ink" d={TICKET_LINE} />
        <path className="ink-fill-sub" d={TICKET_TEAR} />
      </svg>
      {index < 26 ? String.fromCharCode(65 + index) : index + 1}
      {chosen && <ChosenTick className="absolute -right-2 -top-1.5 h-[1.1rem] w-[1.1rem]" />}
    </span>
  );
}

const ROLE_ART: Readonly<Record<Exclude<DecisionRole, "agree">, InkDrawing>> = {
  driver: STEERING_WHEEL,
  contributor: WORDS_OF_ADVICE,
  informed: LETTER_FOR_YOU,
  recommend: THIS_WAY,
  perform: SPANNER_ON_A_NUT,
  input: WORDS_OF_ADVICE,
};

/**
 * A role's field with a picture of what the role does. The one with the last
 * word stands on paint of its own, with the stamp or the gavel.
 */
export function RoleSlot({
  role,
  template,
  children,
}: {
  /** Left out for the one who decides. */
  role?: DecisionRole;
  template: DecisionTemplate;
  children: ReactNode;
}) {
  const size = "h-12 w-12 shrink-0";
  return (
    <div
      className={cn("flex min-w-0 items-start gap-3", !role && "ink-note p-2.5")}
      style={
        role
          ? undefined
          : ({ "--note": "var(--tool-pigment, var(--pigment-accent))" } as CSSProperties)
      }
    >
      {role === "agree" ? (
        <ThumbSign thumb="up" className={cn(size, "print:hidden")} />
      ) : (
        <InkArt
          drawing={role ? ROLE_ART[role] : template === "rapid" ? GAVEL_COMES_DOWN : RUBBER_STAMP}
          still
          rich
          className={size}
        />
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const STEPS = [1, 2, 5, 7, 14, 30, 60, 90, 180, 365];

/** Where the line of days ends, and how often it is ticked: six parts at most. */
export function dayScale(longest: number): { step: number; end: number } {
  const step = STEPS.find((s) => longest / s <= 6) ?? Math.ceil(longest / 6 / 365) * 365;
  return { step, end: Math.max(1, Math.ceil(longest / step)) * step };
}

/** A dot for each record over its day, as wide as 1.9% of a line on a desk: one that would cover another goes on top of it. */
export function stackedDays(days: readonly number[], end: number): { at: number; level: number }[] {
  const taken: number[] = [];
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => {
      const at = (d / end) * 100;
      const free = taken.findIndex((x) => at - x >= 1.9);
      const level = free < 0 ? taken.length : free;
      taken[level] = at;
      return { at, level };
    });
}

/**
 * How long each decision took, on a line of days from the hand that raised it
 * to the gavel, with a flag at the median. The sentence over it says the figures.
 */
export function DaysToDecide({ days, median }: { days: readonly number[]; median: number }) {
  const { step, end, dots, rise, height } = useMemo(() => {
    const scale = dayScale(Math.max(0, ...days));
    const stacked = stackedDays(days, scale.end);
    const top = Math.max(0, ...stacked.map((d) => d.level));
    // A pile that would grow past seven dots is pushed together like coins.
    const gap = Math.min(13, 84 / Math.max(1, top));
    return { ...scale, dots: stacked, rise: gap, height: top * gap + 40 };
  }, [days]);
  return (
    <div className="flex items-end gap-3 pt-1" aria-hidden="true" data-days-to-decide="">
      <FistOfFive fingers={5} className="mb-3 h-9 w-9" />
      <div className="min-w-0 max-w-2xl flex-1 px-2">
        <div className="relative border-b-2 border-text" style={{ height }}>
          <span
            className="absolute bottom-0 top-3 w-0.5 -translate-x-1/2 bg-text"
            style={{ left: `${(median / end) * 100}%` }}
          />
          <PoleFlag
            color="var(--tool-pigment, var(--pigment-warning))"
            className="absolute top-0"
            style={{ left: `calc(${(median / end) * 100}% - 2.5px)` }}
          />
          {dots.map((d, i) => (
            <span
              key={i}
              className="ink-dot h-3 w-3 -translate-x-1/2 rounded-full bg-accent"
              style={{ position: "absolute", left: `${d.at}%`, bottom: 2 + d.level * rise }}
              data-day-dot={d.level}
            />
          ))}
        </div>
        <div className="relative h-5 text-xs text-sub">
          {Array.from({ length: end / step + 1 }, (_, i) => (
            <span
              key={i}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: `${((i * step) / end) * 100}%` }}
            >
              <span className="h-1 w-0.5 bg-text" />
              <span className="relative">
                {i * step}
                {i * step === end && <span className="absolute left-full pl-1">days</span>}
              </span>
            </span>
          ))}
        </div>
      </div>
      <InkArt drawing={GAVEL_COMES_DOWN} still className="mb-3 h-9 w-9 shrink-0" />
    </div>
  );
}
