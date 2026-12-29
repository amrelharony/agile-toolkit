"use client";

/**
 * The verdict as a picture, for Burndown and Burnup: the sprint's points as a
 * hill and the team as a ball on it. Burndown's ball rolls down from what was
 * planned, beside the dashed ideal; Burnup's climbs to the scope, a ledge with
 * a step on each day it moved. The flag is the sprint's last day, and the pale
 * part of the hill is where the pace so far leads. Every place is the burn's
 * own number; the sentence beside it says the same in words.
 */

import { useMemo } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { nib, type Point } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import type { BurnSeries, BurnStatus } from "@/lib/sprints/burn";

export const HILL = { width: 168, height: 72, left: 8, right: 160, ground: 65 } as const;
/** Room over the top: for the ball, or for the flag on Burnup's ledge. */
const TOP = { down: 15, up: 26 } as const;
/** The picture ends this far past the last day, so a late finish shows as one. */
const ROOM = 1.2;
const R = 5;

export type HillWay = "down" | "up";

export interface BurnHillShape {
  /** What was left, or done, day by day so far. */
  sofar: Point[];
  /** The team, today; null when the sentence can't tell where it is. */
  ball: Point | null;
  /** From the ball to where this pace ends, cut at the picture's edge. */
  ahead: Point[];
  /** Burndown's ideal line, or Burnup's scope. */
  guide: Point[];
  flag: Point;
  /** Everything is done, or it will be late: the flag's colour. */
  end: "done" | "late" | "open";
}

export function burnHill(burn: BurnSeries, status: BurnStatus, way: HillWay): BurnHillShape {
  const down = way === "down";
  const length = Math.max(1, burn.lengthDays);
  const last = length * ROOM;
  const top = Math.max(
    burn.base,
    burn.scopeNow,
    ...burn.days.map((d) => Math.max(d.remaining ?? 0, d.done ?? 0, d.scope ?? 0))
  );
  const x = (day: number) =>
    HILL.left + (Math.max(0, Math.min(last, day)) / last) * (HILL.right - HILL.left);
  const y = (points: number) =>
    HILL.ground - (top > 0 ? Math.max(0, Math.min(1, points / top)) : 0) * (HILL.ground - TOP[way]);

  const read = burn.days.flatMap((d) => {
    const value = down ? d.remaining : d.done;
    return value === null || burn.lastDay === null || d.day > burn.lastDay
      ? []
      : [{ day: d.day, value }];
  });
  const now = read[read.length - 1];
  const told = !status.cantTell && !(status.settled && status.willFinishOnTime === null);
  const start = down ? burn.base || burn.scopeNow : 0;
  const ball: Point | null = !told
    ? null
    : now
      ? [x(now.day), y(now.value)]
      : burn.phase === "before" && top > 0
        ? [x(0), y(start)]
        : null;

  const target = down ? 0 : burn.scopeNow;
  const day = down ? status.projectedFinishDay : status.projectedMeetDay;
  const ahead: Point[] = [];
  if (ball && now && day !== null && day > now.day) {
    // Past the edge the line is cut where it leaves, not bent down to the ground.
    const share = Math.min(1, (last - now.day) / (day - now.day));
    ahead.push(ball, [x(day), y(now.value + (target - now.value) * share)]);
  }

  const guide: Point[] = [];
  if (down) {
    if (top > 0) for (const d of burn.days) guide.push([x(d.day), y(d.ideal)]);
  } else if (top > 0) {
    let level = burn.lastDay === null ? burn.scopeNow : burn.initialScope;
    guide.push([x(0), y(level)]);
    for (const d of burn.days) {
      if (burn.lastDay === null || d.day > burn.lastDay || d.scope === null) continue;
      if (d.scope !== level) guide.push([x(d.day), y(level)], [x(d.day), y(d.scope)]);
      level = d.scope;
    }
    guide.push([x(last), y(level)]);
  }

  const met = now !== undefined && told && (burn.remaining ?? 1) <= 0;
  return {
    sofar: read.map((r): Point => [x(r.day), y(r.value)]),
    ball,
    ahead,
    guide,
    flag: [x(length), down ? HILL.ground : y(target)],
    end: met
      ? "done"
      : (down ? status.willFinishOnTime : status.willMeetOnTime) === false
        ? "late"
        : "open",
  };
}

const path = (points: readonly Point[]) =>
  points.map(([px, py], i) => `${i ? "L" : "M"}${r1(px)} ${r1(py)}`).join("");
/** The ground under a stretch of the hill, as the shape its paint fills. */
const under = (points: readonly Point[]) =>
  `${path(points)}L${r1(points[points.length - 1][0])} ${HILL.ground}L${r1(points[0][0])} ${HILL.ground}Z`;

const FLAG_COLOR = { done: "var(--success)", late: "var(--warning)", open: "var(--accent)" };
const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };
const GROUND = nib(`M2 ${HILL.ground}Q84 ${HILL.ground + 1} 166 ${HILL.ground}`, 1.8, 4);
const along = (x: number) => `${(x / HILL.width) * 100}%`;
const up = (y: number) => `${(1 - y / HILL.height) * 100}%`;
const BALL = disc(0, 0, R);
const BALL_LINE = nib(ring(0, 0, R, R, -2.2, 0.3), 1.9, 3);

export function BurnHill({
  burn,
  status,
  way,
}: {
  burn: BurnSeries;
  status: BurnStatus;
  way: HillWay;
}) {
  const art = useMemo(() => {
    const hill = burnHill(burn, status, way);
    const some = hill.sofar.length > 1;
    return {
      ...hill,
      paint: some ? under(hill.sofar) : null,
      line: some ? nib(path(hill.sofar), 2.4, 2) : null,
      pale: hill.ahead.length ? under(hill.ahead) : null,
    };
  }, [burn, status, way]);
  return (
    <span
      className="relative block h-14 w-[8.1667rem] shrink-0 sm:h-[4.5rem] sm:w-[10.5rem]"
      aria-hidden="true"
      data-burn-hill={art.end}
    >
      <svg
        viewBox={`0 0 ${HILL.width} ${HILL.height}`}
        className="pointer-events-none absolute inset-0 h-full w-full"
        focusable="false"
      >
        {art.pale && (
          <>
            <path className="ink-tint" d={art.pale} style={TOOL_PAINT} />
            <path className="ink-rule ink-tone-sub" d={path(art.ahead)} strokeWidth={1.5} />
          </>
        )}
        {art.paint && <path className="ink-paint" d={art.paint} style={TOOL_PAINT} />}
        {art.guide.length > 0 && (
          <path
            className="ink-rule ink-tone-ink"
            d={path(art.guide)}
            strokeWidth={way === "down" ? 1.4 : 2.2}
            strokeDasharray={way === "down" ? "3.2 3.4" : undefined}
          />
        )}
        <path className="ink-fill-ink" d={GROUND} />
        {art.line && <path className="ink-fill-ink" d={art.line} />}
      </svg>
      <PoleFlag
        color={FLAG_COLOR[art.end]}
        className="absolute"
        style={{ left: `calc(${along(art.flag[0])} - 2.5px)`, bottom: up(art.flag[1]) }}
      />
      {/* In front of the flag, for a team that is at it. */}
      {art.ball && (
        <svg
          viewBox="-7 -7 14 14"
          className="pointer-events-none absolute h-3.5 w-3.5"
          // Its lowest point, two units over the box's edge, touches the hill.
          style={{
            left: `calc(${along(art.ball[0])} - 7px)`,
            bottom: `calc(${up(art.ball[1])} - 2px)`,
          }}
          focusable="false"
        >
          <path className="ink-paint ink-fill-paper" d={BALL} />
          <path className="ink-paint ink-fill-accent2" d={BALL} style={{ opacity: 0.85 }} />
          <path className="ink-fill-ink" d={BALL_LINE} />
        </svg>
      )}
    </span>
  );
}
