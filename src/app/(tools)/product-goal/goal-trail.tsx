"use client";

import { useMemo } from "react";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftCurve, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { ProductGoal } from "@/lib/stores/workspace-types";
import { savedDay } from "@/lib/utils/formatters";

/*
 * The way to the goal's target date: from the day it was written to the flag on
 * its hill, the days behind walked in ink, the days ahead still dotted, today
 * where it falls between them. Hidden from readers: the line under it says the
 * date and the days left.
 */

const HEIGHT = 92;
const GROUND = 78;
/** The hill's top, and how far it runs out on each side. */
const RISE = 30;
const SLOPE = 54;
/** Room at the two ends: for the first post, and for the flag and its hill. */
const LEFT = 12;
const RIGHT = 58;

const DAY = 86_400_000;
const tenth = (n: number) => Math.round(n * 10) / 10;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;

export interface Trail {
  /** Shares of the way, 0 to 1: the day it was written, today and the target. */
  start: number;
  today: number;
  target: number;
  /** The firsts of the months between, or of the years on a long way. */
  posts: number[];
}

/** Where the days fall on the trail, or null without a target, or with all of them on one day. */
export function trailOf(
  goal: Pick<ProductGoal, "createdAt" | "targetDate">,
  today: string
): Trail | null {
  if (!goal.targetDate) return null;
  const days = [savedDay(goal.createdAt), today, goal.targetDate].map(dayNumber);
  const [from, to] = [Math.min(...days), Math.max(...days)];
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
  const share = (n: number) => (n - from) / (to - from);
  const step = to - from > 800 ? 12 : 1;
  const posts: number[] = [];
  const first = new Date(from * DAY);
  for (let m = step === 12 ? 12 - first.getUTCMonth() : 1; posts.length < 40; m += step) {
    const n = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m, 1) / DAY;
    if (n >= to) break;
    posts.push(share(n));
  }
  return { start: share(days[0]), today: share(days[1]), target: share(days[2]), posts };
}

/** How high the ground is at `x`: a few low rolls, and the hill round the flag. */
function groundAt(x: number, flag: number): number {
  const off = Math.min(1, Math.abs(x - flag) / SLOPE);
  const hill = RISE * (0.5 + 0.5 * Math.cos(Math.PI * off));
  return tenth(GROUND - hill - (1 + Math.sin(x / 41)) * 2.2 * off);
}

const pathBetween = (from: number, to: number, flag: number): string => {
  const steps = Math.max(1, Math.round((to - from) / 9));
  const points = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const x = tenth(from + ((to - from) * i) / steps);
    return [x, groundAt(x, flag)];
  });
  return draftCurve(points);
};

export function GoalTrail({ goal, today }: { goal: ProductGoal; today: string }) {
  const [ref, measured] = useBoxWidth<HTMLDivElement>();
  const width = measured || 640;
  const { createdAt, targetDate } = goal;
  const trail = useMemo(
    () => trailOf({ createdAt, targetDate }, today),
    [createdAt, targetDate, today]
  );
  const art = useMemo(() => {
    if (!trail) return null;
    const place = (share: number) => tenth(LEFT + share * (width - LEFT - RIGHT));
    const [start, now, flag] = [trail.start, trail.today, trail.target].map(place);
    const on = (x: number) => groundAt(x, flag);
    const [hillFrom, hillTo] = [Math.max(0, flag - SLOPE), Math.min(width, flag + SLOPE)];
    const top = on(flag);
    const cloth = `M${flag} ${top - 38}Q${flag + 12} ${top - 35} ${flag + 26} ${top - 31}Q${flag + 13} ${top - 26} ${flag} ${top - 21}Z`;
    return {
      hill: `${pathBetween(hillFrom, hillTo, flag)}Q${flag} ${GROUND + 13} ${hillFrom} ${on(hillFrom)}Z`,
      walked: now > start ? nib(pathBetween(start, now, flag), 3.4, 4) : "",
      // Still ahead; or, for a goal written after its own day, the days nobody walked.
      ahead:
        flag > now
          ? pathBetween(now, flag, flag)
          : start > hillTo
            ? pathBetween(hillTo, start, flag)
            : "",
      // Past its day, the way that went on from the flag.
      late: now > flag ? nib(pathBetween(Math.max(flag, start), now, flag), 3.4, 6) : "",
      posts: trail.posts
        .map(place)
        // On the hill a post would stand in its side.
        .filter((x) => Math.abs(x - flag) > SLOPE - 10 && Math.abs(x - now) > 11)
        .map((x) => `M${x} ${tenth(on(x) + 5)}L${x} ${tenth(on(x) + 11)}`)
        .join(""),
      first: {
        paint: disc(start, on(start), 5),
        line: nib(ring(start, on(start), 5, 5, -2, 0.3), 2, 3),
      },
      now: { paint: disc(now, on(now), 8), line: nib(ring(now, on(now), 8, 8, -2, 0.3), 2.2, 5) },
      // The hill's far side: the way up it is the near one's line.
      slope: nib(pathBetween(flag, hillTo, flag), 2, 8),
      pole: nib(`M${flag} ${top}L${tenth(flag - 0.4)} ${top - 40}`, 2.6, 2),
      cloth,
      clothLine: nib(cloth, 2, 7),
    };
  }, [trail, width]);
  if (!trail || !art) return null;
  const late = trail.today > trail.target;
  return (
    <div ref={ref} className="pointer-events-none" aria-hidden="true" data-trail="">
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="block h-auto w-full"
        style={{ minHeight: measured ? undefined : HEIGHT }}
        focusable="false"
      >
        <path className="ink-paint ink-fill-moss" d={art.hill} />
        <path className="ink-fill-ink" d={art.slope} />
        <path className="ink-rule ink-tone-sub" d={art.posts} strokeWidth={1.8} />
        {art.ahead && (
          <path
            className="ink-rule ink-tone-ink"
            d={art.ahead}
            strokeWidth={3}
            strokeDasharray="0.1 7.4"
          />
        )}
        {art.walked && <path className="ink-fill-ink" d={art.walked} />}
        {art.late && <path className="ink-fill-warning" d={art.late} />}
        <path className="ink-paint ink-fill-paper" d={art.first.paint} />
        <path className="ink-fill-ink" d={art.first.line} />
        <path
          className="ink-paint"
          d={art.cloth}
          style={{
            fill: "var(--tool-pigment, var(--pigment-accent))",
            opacity: late ? 0.35 : 0.8,
          }}
        />
        <path className="ink-fill-ink" d={art.clothLine} />
        <path className="ink-fill-ink" d={art.pole} />
        <path className="ink-paint ink-fill-paper" d={art.now.paint} />
        <path className={late ? "ink-fill-warning" : "ink-fill-accent"} d={art.now.paint} />
        <path className="ink-fill-ink" d={art.now.line} />
      </svg>
    </div>
  );
}
