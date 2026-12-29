"use client";

import { useMemo } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { PoleFlag } from "@/components/ink/ruler";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftBox, draftHatch, draftHead, draftLine } from "@/lib/ink/draft";
import {
  HAND_POINTS,
  NOTE_PINNED,
  NOTE_TICKED,
  TABLE_FOR_TWO,
  TALKED_OVER,
} from "@/lib/ink/drawings/options/one-on-one";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { isIsoDay, type AgendaStatus, type ReportCadence } from "./model";
import { layoutRhythm, TIMELINE_DAYS, type RhythmLane } from "./rhythm";

export const STATUS_ART: Record<AgendaStatus, InkDrawing> = {
  open: NOTE_PINNED,
  discussed: TALKED_OVER,
  action_required: HAND_POINTS,
  done: NOTE_TICKED,
};

/** The slip a point on the agenda is written on, in its status's paint. */
export const STATUS_SLIP: Record<AgendaStatus, string> = {
  open: "ink-note [--note:var(--pigment-warning)]",
  discussed: "ink-note [--note:var(--pigment-success)]",
  action_required: "ink-note [--note:var(--pigment-accent)]",
  done: "ink-note [--note:var(--card)]",
};

/** The two of them across a table, and the day. */
export function AtTheTable({
  manager,
  report,
  date,
}: {
  manager: string;
  report: string;
  date: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1" aria-hidden="true">
      {isIsoDay(date) && <CalendarLeaf date={date} className="mr-2" />}
      <PersonBadge name={manager} className="h-10 w-10 text-sm" />
      <InkArt drawing={TABLE_FOR_TWO} still rich className="h-14 w-14 shrink-0" />
      <PersonBadge name={report} className="h-10 w-10 text-sm" />
    </div>
  );
}

/** Two people as one: the report over the shoulder of who runs the 1:1. */
export function Pair({ manager, report }: { manager: string; report: string }) {
  return (
    <span className="hidden shrink-0 items-center @md:flex" aria-hidden="true">
      <PersonBadge name={manager} className="h-8 w-8" />
      <PersonBadge name={report} className="-ml-2 h-8 w-8" />
    </span>
  );
}

/** The days since the last 1:1 filling up to the cadence, and over it. */
export function SinceMeter({ row }: { row: ReportCadence }) {
  if (row.daysSince === null || row.targetDays === null) return null;
  return (
    <Meter
      small
      value={row.daysSince}
      max={row.targetDays}
      fill={row.overdueBy !== null ? "bg-danger" : "bg-success"}
      flag={row.overdueBy === null ? row.targetDays : undefined}
      flagColor="var(--success)"
      // Room under it for what runs over.
      className={cn("w-full max-w-[14rem]", row.overdueBy !== null ? "mb-3" : "mb-1")}
    />
  );
}

const LANE = 30;
/** Clear of the ends, so that a dot on the last day is whole. */
const PAD = 7;

function Lane({
  lane,
  y,
  width,
  dot,
}: {
  lane: RhythmLane;
  y: number;
  width: number;
  /** A dot's radius. */
  dot: number;
}) {
  const xOf = (share: number) => PAD + share * (width - 2 * PAD);
  const mid = y + LANE / 2;
  const lapse = lane.lapse && {
    x: xOf(lane.lapse.from),
    w: Math.max(3, xOf(lane.lapse.to) - xOf(lane.lapse.from)),
  };
  return (
    <g data-lane={lane.name} data-lapse={lapse ? "" : undefined}>
      {lapse && (
        <>
          <path
            className="ink-paint ink-fill-danger"
            d={draftBox(lapse.x, mid - 7, lapse.w, 14, { seed: 3, r: 3, bow: 0.4 })}
            style={{ opacity: 0.45 }}
          />
          <path
            className="ink-rule ink-tone-danger"
            d={draftHatch(lapse.x, mid - 7, lapse.w, 14, { gap: 6, seed: 4 })}
            strokeWidth={1.4}
          />
        </>
      )}
      <path
        className="ink-rule ink-tone-sub"
        d={draftLine(0, mid, width, mid, { seed: 3 + (Math.round(y) % 7), bow: 0.8 })}
        strokeWidth={1.8}
      />
      {lane.dots.map((at) => (
        <circle
          key={at}
          cx={xOf(at)}
          cy={mid}
          r={dot}
          fill="var(--accent)"
          stroke="var(--card)"
          strokeWidth={1.2}
          data-dot=""
        />
      ))}
      {lane.next?.beyond && (
        <path
          className="ink-rule ink-tone-ink"
          d={draftHead(width, mid, 0, 7, 2)}
          strokeWidth={2.2}
        />
      )}
    </g>
  );
}

/**
 * A lane for each report over the last 26 weeks, ruled every fourth week: a dot on the day
 * of each 1:1, a hatched stretch since one was due, and a flag at the next. An even rhythm
 * reads as even dots. Its figure holds the summary and the table.
 */
export function RhythmLanes({ rows, today }: { rows: readonly ReportCadence[]; today: string }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const rhythm = useMemo(() => layoutRhythm(rows, today), [rows, today]);
  const height = rows.length * LANE + 4;
  const xOf = (share: number) => PAD + share * (width - 2 * PAD);
  // Weekly 1:1s still stand apart on a phone.
  const week = ((xOf(rhythm.today) - PAD) * 7) / (TIMELINE_DAYS - 1);
  const dot = Math.max(2.6, Math.min(4.6, week * 0.45));
  return (
    <div className="@container text-xs">
      <div className="flex gap-2">
        <div className="w-20 shrink-0 @sm:w-28 @lg:w-36">
          {rhythm.lanes.map((l) => (
            <div key={l.key} className="flex items-center gap-1.5" style={{ height: LANE }}>
              <PersonBadge name={l.name} className="h-7 w-7" />
              {/* dir="auto": an Arabic name is cut at its end, not at its start. */}
              <span dir="auto" className="min-w-0 truncate text-text" title={l.name}>
                {l.name}
              </span>
            </div>
          ))}
        </div>
        <div ref={box} className="relative min-w-0 flex-1" style={{ height }}>
          {width > 0 && (
            <>
              <svg
                width={width}
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                // On paper, which is narrower, each lane stays beside its name.
                preserveAspectRatio="none"
                className="pointer-events-none block max-w-full overflow-visible"
                aria-hidden="true"
                focusable="false"
              >
                {rhythm.ticks.map((t) => (
                  <path
                    key={t}
                    d={`M${xOf(t)} 0V${height}`}
                    stroke="var(--border)"
                    strokeOpacity={0.4}
                  />
                ))}
                {rhythm.lanes.map((l, i) => (
                  <Lane key={l.key} lane={l} y={i * LANE} width={width} dot={dot} />
                ))}
                <path
                  className="ink-rule ink-tone-ink"
                  d={draftLine(xOf(rhythm.today), 0, xOf(rhythm.today), height, {
                    seed: 8,
                    bow: 0.8,
                  })}
                  strokeWidth={2.2}
                />
              </svg>
              {rhythm.lanes.map(
                (l, i) =>
                  l.next && (
                    <PoleFlag
                      key={l.key}
                      className="absolute"
                      style={{
                        left: `calc(${(xOf(l.next.at) / width) * 100}% - ${l.next.beyond ? 16 : 2.5}px)`,
                        top: i * LANE + LANE / 2 - 22,
                      }}
                    />
                  )
              )}
            </>
          )}
        </div>
      </div>
      <div className="flex gap-2 text-sub">
        <span className="w-20 shrink-0 @sm:w-28 @lg:w-36" />
        <span className="relative flex min-w-0 flex-1">
          <span>26 weeks ago</span>
          <span
            className="absolute font-semibold text-text"
            style={{
              right: `max(0px, calc(${(1 - rhythm.today) * 100}% - 1.1rem))`,
            }}
          >
            Today
          </span>
        </span>
      </div>
    </div>
  );
}
