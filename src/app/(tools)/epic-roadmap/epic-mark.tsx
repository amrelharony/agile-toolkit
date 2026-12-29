import { nib } from "@/lib/ink/draft";
import { colorVar, type EpicColorKey } from "@/lib/roadmap/palette";
import type { EpicSchedule } from "@/lib/roadmap/rollup";
import { cn } from "@/lib/utils";
import type { EpicView } from "./view";

/*
 * An epic's flag, in its own colour: it stands at the end of the epic's bar, on
 * the hills of the board and inside its ring. Ticked once the epic is done, torn
 * once its end quarter has gone by. Decorative: the page says both in words.
 */

const CLOTH =
  "M4.2 3Q9.4 0.6 13 2.4Q16.6 4 20.6 2.8L18.2 8.2L20.8 13.4Q16.6 14.8 12.8 13.2Q9 11.8 4.4 14Z";
const TORN =
  "M4.2 3Q9.4 0.6 13 2.2L20.8 1.6L16 4.8L20.4 7L13.8 8.2L19.2 11.4L14.4 11.2L15.6 14.4Q9.4 12 4.4 14Z";
const CLOTH_LINE = nib(CLOTH, 1.7, 4);
const TORN_LINE = nib(TORN, 1.7, 4);
const TICK = nib("M8 7.6Q9.8 8.8 11 10.8Q12.8 6.6 16.4 4.6", 2.5, 5);
const POLE = nib("M4.4 29L4 1.4", 2.4, 3);
const LONG_POLE = nib("M4.4 39.4L4 1.4", 2.8, 3);

export function EpicFlag({
  color,
  schedule,
  atEnd = false,
  className,
}: {
  color: EpicColorKey;
  schedule?: EpicSchedule;
  /** On the end of a bar: the pole as tall as the row, the cloth flying back over the bar. */
  atEnd?: boolean;
  className?: string;
}) {
  const torn = schedule === "overdue";
  return (
    <svg
      viewBox={atEnd ? "0 0 22 40" : "0 0 22 30"}
      className={cn("pointer-events-none shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-flag={schedule === "done" ? "done" : torn ? "torn" : "ahead"}
    >
      <g transform={atEnd ? "matrix(-1 0 0 1 22 0)" : undefined}>
        <path d={torn ? TORN : CLOTH} style={{ fill: colorVar(color) }} />
        <path className="ink-fill-ink" d={torn ? TORN_LINE : CLOTH_LINE} />
        <path className="ink-fill-ink" d={atEnd ? LONG_POLE : POLE} />
      </g>
      {schedule === "done" && (
        <path
          className="ink-fill-paper"
          d={TICK}
          transform={atEnd ? "translate(-2.4 0)" : undefined}
        />
      )}
    </svg>
  );
}

const RADIUS = 19.4;

/**
 * How far an epic is, as a ring filled from the top, with its flag inside. A typed
 * figure is only the outline of its share: nothing was counted.
 */
export function EpicMark({
  view: { color, rollup, schedule },
  className,
}: {
  view: Pick<EpicView, "color" | "rollup" | "schedule">;
  className?: string;
}) {
  const { pct, source } = rollup;
  const share = { cx: 24, cy: 24, r: RADIUS, fill: "none", pathLength: 100 } as const;
  return (
    <span className={cn("relative block h-12 w-12 shrink-0", className)} aria-hidden="true">
      <svg viewBox="0 0 48 48" className="h-full w-full" focusable="false">
        <circle cx={24} cy={24} r={RADIUS} className="fill-card stroke-border" strokeWidth={7} />
        <circle cx={24} cy={24} r={RADIUS} fill="none" className="stroke-card" strokeWidth={4.6} />
        {pct > 0 && (
          <g transform="rotate(-90 24 24)">
            <circle
              {...share}
              data-share={pct}
              strokeWidth={7}
              strokeDasharray={pct < 100 ? `${pct} 100` : undefined}
              style={{ stroke: colorVar(color) }}
            />
            {source === "typed" && pct > 4 && (
              <circle
                {...share}
                className="stroke-card"
                strokeWidth={3.6}
                strokeDasharray={pct < 100 ? `0 1.4 ${pct - 2.8} 100` : undefined}
              />
            )}
          </g>
        )}
      </svg>
      <EpicFlag
        color={color}
        schedule={schedule}
        className="absolute left-1/2 top-1/2 h-[54%] w-[40%] -translate-x-[44%] -translate-y-1/2"
      />
    </span>
  );
}
