"use client";

import { SlideX, SLIDE_CURRENT } from "@/components/shared/slide-x";
import { ChartFigure } from "@/components/shared/chart-card";
import type { ChartTable } from "@/lib/charts/chart-text";
import { cn } from "@/lib/utils";
import { colorVar, type EpicColorKey } from "@/lib/roadmap/palette";
import { currentQuarterIndex, normalizeQuarter, quarterIndex } from "@/lib/roadmap/quarters";
import { rollupLabel } from "@/lib/roadmap/rollup";
import { EpicFlag } from "./epic-mark";
import { MapSheet } from "./map-sheet";
import { epicName, inView, type EpicView } from "./view";

/** Column widths in rem: the sticky name column with the margin of the map, then each quarter. */
const NAME_REM = 9.75;
const QUARTER_REM = 4.5;

/** The epic's colour on the paper, so nothing drawn on the map shows through a bar. */
const coat = (color: EpicColorKey, percent: number) =>
  `color-mix(in srgb, ${colorVar(color)} ${percent}%, var(--card))`;

/** How much of its quarter a day has behind it, from 0 up to 1. */
export function quarterShare(now: Date): number {
  const month = Math.floor(now.getMonth() / 3) * 3;
  const first = new Date(now.getFullYear(), month, 1).getTime();
  const next = new Date(now.getFullYear(), month + 3, 1).getTime();
  return (now.getTime() - first) / (next - first);
}

/**
 * Where an epic's bar sits in the view, in quarter columns (0-based), and
 * how much of the visible bar its progress fills. The fill is measured on
 * the whole epic, so a bar cut off by the view still fills to the right
 * point instead of restarting at the view's edge.
 */
export function barGeometry(
  view: Pick<EpicView, "epic" | "rollup">,
  viewStart: number,
  columns: number
): {
  start: number;
  span: number;
  fill: number;
  clippedStart: boolean;
  clippedEnd: boolean;
} | null {
  const s = quarterIndex(view.epic.startQuarter);
  const e = quarterIndex(view.epic.endQuarter);
  if (s === 0 || e === 0 || e < s || columns === 0) return null;
  const viewEnd = viewStart + columns - 1;
  if (e < viewStart || s > viewEnd) return null;
  const visStart = Math.max(s, viewStart);
  const visEnd = Math.min(e, viewEnd);
  const reach = s + (view.rollup.pct / 100) * (e - s + 1);
  const fill = Math.min(1, Math.max(0, (reach - visStart) / (visEnd - visStart + 1)));
  return {
    start: visStart - viewStart,
    span: visEnd - visStart + 1,
    fill: Math.round(fill * 1000) / 10,
    clippedStart: s < viewStart,
    clippedEnd: e > viewEnd,
  };
}

/** The timeline's rows as a table, for "View as table". */
export function timelineTable(views: readonly EpicView[]): ChartTable {
  return {
    caption: "Epics on the roadmap",
    columns: ["Epic", "Start", "End", "Owner", "Progress", "From"],
    rows: views.map((v) => [
      epicName(v.epic),
      normalizeQuarter(v.epic.startQuarter) || "—",
      normalizeQuarter(v.epic.endQuarter) || "—",
      v.epic.owner || "—",
      `${v.rollup.pct}%`,
      rollupLabel(v.rollup),
    ]),
  };
}

/**
 * Epics as bars across quarter columns. Read-only: epics are edited in the
 * list below. The grid keeps a usable width and scrolls sideways inside its
 * own box on a phone, with the epic names pinned on the left.
 */
export function RoadmapTimeline({
  views,
  columns,
  summary,
  now = new Date(),
}: {
  views: readonly EpicView[];
  /** The view's quarters, in order ("2026 Q1", …). */
  columns: readonly string[];
  summary: string;
  now?: Date;
}) {
  const viewStart = quarterIndex(columns[0]);
  const nowCol = currentQuarterIndex(now) - viewStart;
  // Where today falls on the map, in quarters from its left edge.
  const today = nowCol + quarterShare(now);
  const shown = views.filter((v) => inView(v.epic, columns[0], columns[columns.length - 1]));
  const template = `${NAME_REM}rem repeat(${columns.length}, minmax(${QUARTER_REM}rem, 1fr))`;

  return (
    <ChartFigure
      label="Epic timeline"
      summary={summary}
      table={timelineTable(shown)}
      caption="Epics on the roadmap"
    >
      <SlideX current={nowCol} className="py-1">
        <div
          className="relative grid pr-1 [--mark:var(--tool-pigment,var(--pigment-accent))]"
          style={{
            gridTemplateColumns: template,
            minWidth: `${NAME_REM + columns.length * QUARTER_REM}rem`,
          }}
        >
          <div
            className="relative [print-color-adjust:exact]"
            style={{ gridColumn: "2 / -1", gridRow: `1 / span ${shown.length + 2}` }}
          >
            <MapSheet
              panels={columns.length}
              today={nowCol >= 0 && nowCol < columns.length ? today : null}
            />
          </div>
          {/* The map slides under the names, and under the margin above and below them. */}
          <div
            className="sticky left-0 z-10 -mt-1 mr-2 bg-card"
            style={{ gridColumn: 1, gridRow: 1 }}
          />
          <div
            className="sticky left-0 z-10 -mb-1 mr-2 h-5 bg-card"
            style={{ gridColumn: 1, gridRow: shown.length + 2 }}
          />
          {columns.map((c, i) => (
            <div
              key={c}
              {...(i === nowCol ? SLIDE_CURRENT : {})}
              className={cn(
                "relative h-14 px-1 pt-3 text-center font-data text-xs uppercase tracking-wider",
                i === nowCol ? "font-semibold text-accent" : "text-sub"
              )}
              style={{ gridColumn: i + 2, gridRow: 1 }}
            >
              {c}
            </div>
          ))}
          {shown.map((v, row) => {
            const bar = barGeometry(v, viewStart, columns.length);
            if (!bar) return null;
            const color = v.color;
            const end = bar.start + bar.span;
            const typed = v.rollup.source === "typed";
            return (
              <div key={v.epic.id} className="contents">
                <div
                  className="sticky left-0 z-10 mr-2 flex min-w-0 items-end bg-card px-1 text-sm text-text"
                  style={{ gridColumn: 1, gridRow: row + 2 }}
                >
                  <div className="flex min-h-7 min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: colorVar(color) }}
                    />
                    {/* Two lines: on one, a plain "Usage-based billing" lost its end at every width. */}
                    <span
                      className="line-clamp-2 min-w-0 leading-tight [overflow-wrap:anywhere]"
                      title={epicName(v.epic)}
                    >
                      {epicName(v.epic)}
                    </span>
                  </div>
                </div>
                {v.schedule === "overdue" && !bar.clippedEnd && end < today && (
                  // Still on its way: from the flag it missed to today.
                  <div className="relative" style={{ gridColumn: "2 / -1", gridRow: row + 2 }}>
                    <span
                      className="absolute bottom-3 border-t-2 border-dotted border-danger"
                      style={{
                        left: `${(end / columns.length) * 100}%`,
                        right: `${(1 - Math.min(today, columns.length) / columns.length) * 100}%`,
                      }}
                      data-late=""
                    />
                  </div>
                )}
                <div
                  className="relative mx-0.5 flex h-12 items-end"
                  style={{ gridColumn: `${bar.start + 2} / span ${bar.span}`, gridRow: row + 2 }}
                >
                  <div
                    // `isolate` keeps the label's z-index inside the bar, so
                    // scrolled sideways on a phone the percentage slides under
                    // the pinned names (both were z-10, and the label won).
                    className={cn(
                      "relative isolate flex h-7 w-full items-center overflow-hidden border-y",
                      !bar.clippedStart && "rounded-l-md",
                      !bar.clippedEnd && "rounded-r-sm"
                    )}
                    style={{
                      background: coat(color, 12),
                      borderColor: colorVar(color),
                      borderLeftWidth: bar.clippedStart ? 0 : 3,
                    }}
                  >
                    {bar.fill > 0 && (
                      <div
                        className={cn(
                          "absolute inset-y-0 left-0 border-b-4",
                          typed && "border-dotted"
                        )}
                        // Any stronger and the figure on it falls under 4.5:1 in the dark theme.
                        style={{
                          width: `${bar.fill}%`,
                          background: coat(color, 30),
                          borderColor: colorVar(color),
                        }}
                      />
                    )}
                    <span className="relative z-10 flex w-full items-center justify-between px-1.5 font-data text-xs text-text">
                      <span>{bar.clippedStart ? "‹" : ""}</span>
                      <span>{v.rollup.pct}%</span>
                      <span>{bar.clippedEnd ? "›" : ""}</span>
                    </span>
                  </div>
                  {!bar.clippedEnd && (
                    <EpicFlag
                      atEnd
                      color={color}
                      schedule={v.schedule}
                      className="absolute -right-[5px] bottom-0 h-12 w-[26.4px]"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </SlideX>
    </ChartFigure>
  );
}
