import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PR_MERGED, PR_OPENED, PR_REVIEWED } from "@/lib/ink/drawings/options/code-review-metrics";
import { cn } from "@/lib/utils";
import { hoursText } from "./view";

export interface TrackStop {
  kind: "reviewed" | "merged";
  /** From 0, opened, to 1, the later of the two medians. */
  at: number;
  hours: number;
}

export interface ReviewTrackPlan {
  /** In the order they come. */
  stops: TrackStop[];
  /** How far along the wait for a first review ends; null when that median isn't known. */
  waits: number | null;
  /** Waiting takes more of the way than all that follows it. */
  mostlyWaiting: boolean;
}

/** The two medians, in working hours, laid out from opening. Null without a time to draw. */
export function planReviewTrack(
  review: number | null,
  merge: number | null
): ReviewTrackPlan | null {
  const end = Math.max(review ?? 0, merge ?? 0);
  if (!(end > 0)) return null;
  const stops: TrackStop[] = [];
  if (review !== null) stops.push({ kind: "reviewed", at: review / end, hours: review });
  if (merge !== null) stops.push({ kind: "merged", at: merge / end, hours: merge });
  // Many merged without a review: the merge can come first.
  stops.sort((a, b) => a.at - b.at);
  return {
    stops,
    waits: review === null ? null : review / end,
    mostlyWaiting: review !== null && merge !== null && review * 2 > merge,
  };
}

const STOP = {
  reviewed: { art: PR_REVIEWED, words: "Half reviewed:" },
  merged: { art: PR_MERGED, words: "Half merged:" },
} as const;

function Stretch({
  from,
  to,
  className,
  dashed,
}: {
  from: number;
  to: number;
  className: string;
  dashed?: boolean;
}) {
  if (to <= from) return null;
  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      className="absolute top-1/2 h-2.5 -translate-y-1/2 overflow-visible"
      style={{ left: `${from * 100}%`, width: `${(to - from) * 100}%` }}
      focusable="false"
    >
      <path
        className={cn("ink-rule", className)}
        d="M0 5C30 4.2 68 5.8 100 5"
        strokeWidth={3.5}
        strokeDasharray={dashed ? "7 6" : undefined}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Dot({ at, className }: { at: number; className: string }) {
  return (
    <span
      className={cn(
        "absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-text",
        className
      )}
      style={{ left: `${at * 100}%` }}
      data-dot=""
    />
  );
}

/** The place of a stop, for a class that keeps what hangs on it clear of both ends. */
const placeOf = (at: number) => ({ "--at": `${at * 100}%` }) as CSSProperties;

/**
 * The verdict's two medians as one way from opened to merged, the wait for a
 * first review in dashes. The dots stand at the exact times; a drawing and its
 * words move aside where a dot comes close to an end.
 */
export function ReviewTrack({ plan }: { plan: ReviewTrackPlan }) {
  const { stops, waits, mostlyWaiting } = plan;
  const last = stops.length - 1;
  return (
    <div className="pointer-events-none px-2 text-xs text-sub" aria-hidden="true">
      <div className="ink-slot relative h-11">
        <InkArt drawing={PR_OPENED} still rich className="absolute -left-2 bottom-0 h-11 w-11" />
        {stops.map((s, i) => (
          <span
            key={s.kind}
            className={cn(
              "absolute bottom-0",
              i === last
                ? "-right-2"
                : "left-[clamp(3.75rem,var(--at),calc(100%-3.75rem))] -translate-x-1/2"
            )}
            style={placeOf(s.at)}
          >
            <InkArt drawing={STOP[s.kind].art} still rich className="h-11 w-11" />
          </span>
        ))}
      </div>
      <div className="relative h-5">
        {waits === null ? (
          <Stretch from={0} to={1} className="ink-tone-sub" />
        ) : (
          <>
            <Stretch
              from={0}
              to={waits}
              className={mostlyWaiting ? "ink-tone-warning" : "ink-tone-sub"}
              dashed
            />
            <Stretch from={waits} to={1} className="ink-tone-accent" />
          </>
        )}
        <Dot at={0} className="bg-card" />
        {stops.map((s) => (
          <Dot key={s.kind} at={s.at} className={s.kind === "merged" ? "bg-success" : "bg-info"} />
        ))}
      </div>
      <div className="relative h-8 sm:h-4">
        <span className="absolute -left-2">Opened</span>
        {stops.map((s, i) => (
          // One run of text, on two lines where a phone has no room for one.
          <span
            key={s.kind}
            className={cn(
              "absolute whitespace-pre-line sm:whitespace-nowrap",
              i === last
                ? "-right-2"
                : "left-[clamp(5.75rem,var(--at),calc(100%-7.5rem))] -translate-x-1/2 sm:left-[clamp(7.5rem,var(--at),calc(100%-12.5rem))]",
              s.at < 0.3 ? "text-left" : s.at > 0.6 ? "text-right" : "text-center"
            )}
            style={placeOf(s.at)}
          >
            {`${STOP[s.kind].words}\n${hoursText(s.hours)}`}
          </span>
        ))}
      </div>
    </div>
  );
}
