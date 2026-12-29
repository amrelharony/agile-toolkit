import { memo } from "react";
import { lanePaint } from "@/components/boards/board-art";
import { DayStrip, StripHours } from "@/components/ink/day-strip";
import { Meter } from "@/components/ink/meter";
import { nib } from "@/lib/ink/draft";
import { disc, dot } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { minutesOf } from "@/lib/open-space/model";
import type { OpenSpaceSlot, OpenSpaceSpace } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * What the event's rooms, people and hours are drawn with. A room keeps one paint on
 * every tab, so a session's paper shows where it is. All decorative: the names, places
 * and numbers are written beside them.
 */

/** Each room's paint, by its place in the event's list. */
export function roomPaints(spaces: readonly OpenSpaceSpace[]): ReadonlyMap<string, InkTone> {
  return new Map(spaces.map((s, i) => [s.id, lanePaint(i)]));
}

const DOOR = "M4.2 22.2L4 3.4Q4 2.1 5.4 2.1L14.8 2Q16 2 16 3.4L16.2 22.1Z";
const PLATE = "M7.2 6.2L12.9 6L13 9.4L7.3 9.6Z";
const DOOR_LINES = [
  nib(DOOR, 1.8, 3),
  nib("M1.4 22.4L18.8 22.2", 1.9, 5),
  nib(PLATE, 1.1, 2),
] as const;
const KNOB = dot(13.1, 13.6);

/** A room's door, in its paint. */
export function RoomDoor({ tone, className }: { tone?: InkTone; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 24"
      className={cn("pointer-events-none h-6 w-5 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-room={tone}
    >
      <path className="ink-paint ink-fill-paper" d={DOOR} />
      {tone && <path className={`ink-paint ink-fill-${tone}`} d={DOOR} />}
      <path className="ink-paint ink-fill-paper" d={PLATE} style={{ opacity: 1 }} />
      {DOOR_LINES.map((d) => (
        <path key={d} className="ink-fill-ink" d={d} />
      ))}
      <path className="ink-rule ink-tone-ink" d={KNOB} strokeWidth={2} />
    </svg>
  );
}

/* ── How many are going ──────────────────────────────────────────── */

/** Heads in a row, so a longer row is a session more people want. */
const ROW = 20;
/** More than two rows is a crowd nobody counts: a bar compares those. */
export const CROWD_MAX = 2 * ROW;

const HEADS = new Map<number, string>();
/** `n` people side by side, ten units each. */
function headsOf(n: number): string {
  const known = HEADS.get(n);
  if (known) return known;
  let d = "";
  for (let i = 0; i < n; i += 1) {
    const x = (i % ROW) * 10;
    const y = Math.floor(i / ROW) * 13;
    const at = (dx: number, dy: number) => `${r1(x + dx)} ${r1(y + dy)}`;
    d += `${disc(x + 5, y + 3.8, 2.5)}M${at(1, 11.3)}Q${at(1.2, 7.1)} ${at(5, 7)}Q${at(8.8, 7.1)} ${at(9, 11.3)}Z`;
  }
  HEADS.set(n, d);
  return d;
}

/**
 * The people who'd go to a session: a head each, or once any session of the event
 * draws more than two rows of them, a bar against the most wanted one.
 */
export const Crowd = memo(function Crowd({
  going,
  most,
  tone,
  className,
}: {
  going: number;
  /** The most anyone's session draws, so the whole list is drawn one way. */
  most: number;
  tone?: InkTone;
  className?: string;
}) {
  if (going <= 0) return null;
  if (most > CROWD_MAX) {
    return <Meter small value={going} max={most} className={cn("max-w-60", className)} />;
  }
  const across = Math.min(ROW, going);
  const high = Math.ceil(going / ROW) * 13 - 1;
  return (
    <svg
      viewBox={`0 0 ${across * 10} ${high}`}
      className={cn("pointer-events-none block h-auto max-w-full", className)}
      style={{ width: `${r1(across * 0.72)}rem` }}
      aria-hidden="true"
      focusable="false"
      data-heads={going}
    >
      <path
        className={cn("ink-paint", tone ? `ink-fill-${tone}` : "ink-fill-paper")}
        d={headsOf(going)}
      />
      <path className="ink-rule ink-tone-ink" d={headsOf(going)} strokeWidth={1.2} />
    </svg>
  );
});

/* ── The day ─────────────────────────────────────────────────────── */

export interface SlotRun {
  id: string;
  /** In minutes after midnight. */
  from: number;
  to: number;
}

/**
 * When each slot with a start runs, by the rule `nowAndNext` goes by: for its own
 * minutes, or until the next one starts, or for an hour.
 */
export function slotRuns(slots: readonly OpenSpaceSlot[]): SlotRun[] {
  return slots
    .filter((s): s is OpenSpaceSlot & { start: string } => Boolean(s.start))
    .map((s) => ({ id: s.id, from: minutesOf(s.start), minutes: s.minutes }))
    .sort((a, b) => a.from - b.from)
    .map((s, i, all) => ({
      id: s.id,
      from: s.from,
      to: s.minutes ? s.from + s.minutes : (all[i + 1]?.from ?? s.from + 60),
    }));
}

/**
 * The whole hours a strip of the day covers, and how far apart its numbers stand (five
 * of them at most, for a phone). It opens at the clock when the first slot is no more
 * than two hours off.
 */
export function dayHours(runs: readonly SlotRun[], minute: number) {
  const first = Math.min(...runs.map((r) => r.from));
  const last = Math.max(...runs.map((r) => r.to));
  const start = Math.floor((minute < first && first - minute <= 120 ? minute : first) / 60);
  const end = Math.max(start + 1, Math.ceil(last / 60));
  return { start, end, step: Math.ceil((end - start) / 4) };
}

/** The day's slots on a ruled strip, with a pole where the clock is now. */
export function DayLine({
  slots,
  minute,
  now,
  className,
}: {
  slots: readonly OpenSpaceSlot[];
  /** The clock, in minutes after midnight. */
  minute: number;
  /** The slot that is on. */
  now: string | null;
  className?: string;
}) {
  const runs = slotRuns(slots);
  if (runs.length === 0) return null;
  const { start, end, step } = dayHours(runs, minute);
  return (
    <div className={className} data-day-line="">
      <StripHours start={start} end={end} step={step} />
      <DayStrip
        start={start}
        end={end}
        now={minute / 60}
        spans={runs
          .filter((r) => r.to > r.from)
          .map((r) => ({
            from: r.from / 60,
            to: r.to / 60,
            className:
              r.id === now ? "bg-accent/40" : r.to <= minute ? "bg-text/15" : "bg-surface-deep",
          }))}
        className="mt-1 h-9"
      />
    </div>
  );
}
