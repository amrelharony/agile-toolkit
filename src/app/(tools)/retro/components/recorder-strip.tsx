import type { ReactNode } from "react";
import { MoodFace } from "@/components/ink/mood-face";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { BAND_LANE, type MoodPoint, type Placement } from "@/lib/retro/seismograph";

/**
 * The recorder the seismograph's charts are drawn on: a strip of its paper under
 * the cards, the trace its needle left from day to day, and the needle itself at
 * the last day anybody wrote about. All decorative, and laid under the marks: the
 * chart, its table and its sentence carry the data.
 *
 * The charts keep their own plot at fixed edges (seismograph-chart), and these
 * lines are placed by the same ones, so the trace runs through the dots. Paper
 * scales the chart to the sheet and not these, so they stay on the screen.
 */
export const CARDS_PLOT = { left: 56, right: 8, top: 10, bottom: 190, height: 220 } as const;
export const MOOD_PLOT = { left: 56, right: 8, top: 8, bottom: 90, height: 120 } as const;

export interface TracePoint {
  day: number;
  /** The middle of the day's lanes: Lows 1, Steady 2, Highs 3. */
  lane: number;
}

/** Each day with a card, and the average of the lanes its cards are in. */
export function dayTrace(placement: Pick<Placement, "placed">): TracePoint[] {
  const days = new Map<number, number[]>();
  for (const m of placement.placed) {
    days.set(m.day, [...(days.get(m.day) ?? []), BAND_LANE[m.band]]);
  }
  return Array.from(days, ([day, lanes]) => ({
    day,
    lane: lanes.reduce((sum, lane) => sum + lane, 0) / lanes.length,
  })).sort((a, b) => a.day - b.day);
}

/** How far across the plot a day sits, 0 to 1. */
export const acrossAt = (day: number, lastDay: number) => day / Math.max(1, lastDay);
/** How far down the plot a lane sits, 0 to 1: the lanes' scale runs from 0.5 to 3.5. */
export const downAt = (lane: number) => (3.5 - lane) / 3;

const at = (n: number) => Math.round(n * 1000) / 10;

/** The trace on a 100 by 100 plot: inked between days in a row, dotted over days without a card. */
export function traceLines(
  points: readonly TracePoint[],
  lastDay: number
): { inked: string; dotted: string } {
  let inked = "";
  let dotted = "";
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const line = `M${at(acrossAt(a.day, lastDay))} ${at(downAt(a.lane))}L${at(acrossAt(b.day, lastDay))} ${at(downAt(b.lane))}`;
    if (b.day - a.day === 1) inked += line;
    else dotted += line;
  }
  return { inked, dotted };
}

/** The paper's torn ends, on a strip 8 units wide and 100 tall. */
const TORN_LEFT =
  "M8 0.6L2.6 5L6 11L1.6 18L5.4 25L2 33L6.2 41L2.4 50L5.6 58L1.8 66L6 75L2.6 83L5.2 91L2 96L8 99.4";
const TORN_RIGHT =
  "M0 0.6L5.4 6L2 13L6.4 20L2.6 28L6 36L1.8 45L5.6 53L2.2 62L6.2 70L2.4 79L5.8 87L2 94L5 97L0 99.4";

function Paper() {
  const paint = { opacity: 0.16 };
  return (
    <>
      {/* Three pieces, so the torn ends keep their shape at any width. */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-y-0 left-2 right-2 h-full w-[calc(100%-1rem)]"
      >
        <path className="ink-tint ink-fill-warning" style={paint} d="M-0.5 0.6H100.5V99.4H-0.5Z" />
        <path
          className="ink-rule ink-tone-sub"
          d="M-0.5 0.6H100.5M-0.5 99.4H100.5"
          strokeWidth={1.4}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {[TORN_LEFT, TORN_RIGHT].map((d, i) => (
        <svg
          key={d}
          viewBox="0 0 8 100"
          preserveAspectRatio="none"
          className={`absolute inset-y-0 h-full w-2 ${i === 0 ? "left-0" : "right-0"}`}
        >
          <path className="ink-tint ink-fill-warning" style={paint} d={`${d}Z`} />
          <path
            className="ink-rule ink-tone-sub"
            d={d}
            strokeWidth={1.4}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}
    </>
  );
}

const PIVOT = {
  hub: disc(16, 16, 9),
  rim: nib(ring(16, 16, 9, 9, -2.2, 0.3), 2.2, 3),
  pin: disc(16, 16, 2.6),
};

/** The cards' chart on its strip, its trace under the marks and the needle at the trace's end. */
export function RecorderStrip({
  trace,
  lastDay,
  children,
}: {
  trace: readonly TracePoint[];
  lastDay: number;
  children: ReactNode;
}) {
  const { inked, dotted } = traceLines(trace, lastDay);
  const end = trace.length > 0 ? trace[trace.length - 1] : null;
  const { left, right, top, bottom } = CARDS_PLOT;
  return (
    <div className="relative h-full sm:pr-12 print:pr-0">
      <div
        className="absolute inset-0 print:hidden sm:right-12"
        aria-hidden="true"
        data-recorder=""
      >
        <div
          className="absolute"
          style={{ left: left - 6, right: right - 8, top: top - 8, height: bottom - top + 14 }}
        >
          <Paper />
        </div>
        <div className="absolute" style={{ left, right, top, height: bottom - top }}>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            focusable="false"
          >
            {dotted && (
              <path
                className="ink-rule ink-tone-sub"
                d={dotted}
                strokeWidth={1.6}
                strokeDasharray="1 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {inked && (
              <path
                className="ink-rule ink-tone-ink"
                d={inked}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {end && (
            // The needle, an arm from its hub beside the paper to where it last wrote.
            <div
              className="absolute inset-y-0 hidden sm:block"
              style={{ left: `${at(acrossAt(end.day, lastDay))}%`, right: -34 }}
              data-needle={`${end.day}:${Math.round(end.lane * 100) / 100}`}
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="h-full w-full overflow-visible"
                focusable="false"
              >
                {[
                  { className: "ink-paint ink-fill-paper" },
                  { className: "ink-paint ink-fill-accent" },
                  { className: "ink-rule ink-tone-ink", strokeWidth: 1.4 },
                ].map((look) => (
                  <path
                    key={look.className}
                    {...look}
                    d={`M0 ${at(downAt(end.lane))}L100 47.4V52.6Z`}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            </div>
          )}
          {end && (
            <svg
              viewBox="0 0 32 32"
              className="absolute top-1/2 hidden h-8 w-8 -translate-y-1/2 sm:block"
              style={{ right: -50 }}
              focusable="false"
            >
              <path className="ink-paint ink-fill-paper" d={PIVOT.hub} />
              <path className="ink-paint ink-fill-accent" d={PIVOT.hub} />
              <path className="ink-fill-ink" d={PIVOT.rim} />
              <path className="ink-fill-ink" d={PIVOT.pin} />
            </svg>
          )}
        </div>
      </div>
      <div className="relative h-full">{children}</div>
    </div>
  );
}

/** The day the team felt worst, when one stands under the others. */
export function lowestDay(mood: readonly MoodPoint[]): MoodPoint | null {
  if (mood.length < 2) return null;
  const least = Math.min(...mood.map((p) => p.average));
  const days = mood.filter((p) => p.average === least);
  return days.length === 1 ? days[0] : null;
}

/** Where a mood of 1 to 5 sits down the strip's plot, 0 to 1. */
export const moodDownAt = (average: number) => (5 - average) / 4;

const LOWEST = nib(ring(16, 16, 12.6, 12, -2.2, 0.5), 2, 6);

/** The mood's chart with a face at 1, 3 and 5 on its scale, and a pen ring round its lowest day. */
export function MoodStrip({
  mood,
  lastDay,
  children,
}: {
  mood: readonly MoodPoint[];
  lastDay: number;
  children: ReactNode;
}) {
  const lowest = lowestDay(mood);
  const { left, right, top, bottom } = MOOD_PLOT;
  return (
    <div className="relative h-full sm:pr-12 print:pr-0">
      <div className="absolute inset-0 print:hidden sm:right-12" aria-hidden="true">
        {([5, 3, 1] as const).map((level) => (
          <span
            key={level}
            className="absolute left-3 -translate-y-1/2"
            style={{ top: top + moodDownAt(level) * (bottom - top) }}
          >
            <MoodFace level={level} className="block h-6 w-6" />
          </span>
        ))}
        {lowest && (
          <div className="absolute" style={{ left, right, top, height: bottom - top }}>
            <svg
              viewBox="0 0 32 32"
              className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${at(acrossAt(lowest.day, lastDay))}%`,
                top: `${at(moodDownAt(lowest.average))}%`,
              }}
              focusable="false"
              data-lowest={lowest.day}
            >
              <path className="ink-fill-ink" d={LOWEST} />
            </svg>
          </div>
        )}
      </div>
      <div className="relative h-full">{children}</div>
    </div>
  );
}
