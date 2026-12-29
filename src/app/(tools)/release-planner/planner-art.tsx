"use client";

import { Fragment, useMemo } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { Tally } from "@/components/ink/tally";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftBox, draftHead, draftLine, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { blockLabel, type PastForecast } from "@/lib/sprints/forecast-record";
import { cn } from "@/lib/utils";
import {
  RUNS,
  countTop,
  crateLevels,
  fitColumns,
  labelOf,
  layoutLine,
  runsThatMakeIt,
  type LineRow,
} from "./planner-layout";

/** The Release Planner's own pictures. All decorative: the page says each number in words. */

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/* ── The target date ────────────────────────────────────────────────── */

/** The chance as twenty runs, those that make it ticked. */
export function OddsRuns({ chance, className }: { chance: number; className?: string }) {
  return (
    <Tally
      shape="slip"
      count={runsThatMakeIt(chance)}
      of={RUNS}
      tone="success"
      className={cn("inline-grid shrink-0 grid-cols-10 gap-0.5", className)}
      itemClassName="h-5 w-5"
    />
  );
}

const CRATE = { left: 13, right: 83, rim: 14, floor: 74 };
const CRATE_PAPER = `M${CRATE.left} ${CRATE.rim}H${CRATE.right}V${CRATE.floor}H${CRATE.left}Z`;
/** Two posts and the floor between them; the front is open, so what is in it shows. */
const CRATE_WOOD = [
  draftBox(5, 8, 8.6, 72, { seed: 4, r: 2.4 }),
  draftBox(82.4, 7.6, 8.6, 72.4, { seed: 7, r: 2.4 }),
  draftBox(3, 73, 90, 8.4, { seed: 5, r: 2.4 }),
];
const CRATE_LINES = CRATE_WOOD.map((d, i) => nib(d, 2.2, i + 3));
/** Five layers of blocks fill it, laid like bricks: a layer is a fifth of what it holds. */
const LAYERS = [0, 1, 2, 3, 4];
const JOINTS = [
  [1 / 3, 2 / 3],
  [1 / 6, 1 / 2, 5 / 6],
];
/** What no longer fits stands out over the rim. */
const HEAP = nib(
  "M22 14L24 4L37 6L35.6 14M42 14L42.6 2.6L55 3.2L54.8 14M60 14L63.4 5L75.6 7.6L73.4 14",
  2,
  6
);

/**
 * The scope as a crate, filled to what can be committed to; the dotted line is the coin
 * flip's. Its rim is the scope that was asked for.
 */
export function ScopeCrate({
  p85,
  p50,
  scope,
  className,
}: {
  p85: number;
  p50: number;
  scope: number | null;
  className?: string;
}) {
  const level = crateLevels(p85, p50, scope);
  const y = (share: number) => CRATE.floor - share * (CRATE.floor - CRATE.rim);
  return (
    <svg
      viewBox="0 0 96 84"
      className={cn("pointer-events-none h-[5.25rem] w-24 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-crate={level.p85.toFixed(2)}
    >
      <path className="ink-paint ink-fill-paper" d={CRATE_PAPER} />
      <path
        className="ink-paint"
        style={TOOL_PAINT}
        d={`M${CRATE.left} ${y(level.p85)}H${CRATE.right}V${CRATE.floor}H${CRATE.left}Z`}
      />
      {LAYERS.filter((n) => n / 5 < level.p85 - 0.03).map((n) => {
        const foot = y(n / 5);
        const head = y(Math.min(level.p85, (n + 1) / 5));
        return (
          <g key={n} className="ink-rule ink-tone-ink" strokeWidth={1.3}>
            {n > 0 && <path d={draftLine(CRATE.left, foot, CRATE.right, foot, { seed: n })} />}
            {JOINTS[n % 2].map((at) => {
              const x = CRATE.left + at * (CRATE.right - CRATE.left);
              return <path key={at} d={`M${x} ${foot}V${head}`} />;
            })}
          </g>
        );
      })}
      <path
        className="ink-rule ink-tone-ink"
        d={draftLine(CRATE.left, y(level.p85), CRATE.right, y(level.p85), { seed: 3, bow: 0.8 })}
        strokeWidth={2.2}
      />
      {level.p50 > level.p85 && (
        <path
          className="ink-rule ink-tone-ink"
          d={`M${CRATE.left + 3} ${y(level.p50)}H${CRATE.right - 3}`}
          strokeWidth={2}
          strokeDasharray="0.1 5"
        />
      )}
      {level.over && <path className="ink-fill-ink" d={HEAP} />}
      {CRATE_WOOD.map((d, i) => (
        <Fragment key={d}>
          <path className="ink-paint ink-fill-paper" d={d} />
          <path className="ink-paint ink-fill-wood" d={d} />
          <path className="ink-fill-ink" d={CRATE_LINES[i]} />
        </Fragment>
      ))}
    </svg>
  );
}

/* ── The calendar line ──────────────────────────────────────────────── */

const ROW = 18;
const PCT_COLOR: Record<number, string> = {
  50: "text-accent",
  75: "text-accent-green",
  85: "text-warning",
  95: "text-danger",
};

function Pcts({ pcts }: { pcts: readonly number[] }) {
  return (
    <>
      {pcts.map((p, i) => (
        <Fragment key={p}>
          {i > 0 && " · "}
          <tspan className={cn("fill-current", PCT_COLOR[p])}>
            {p}
            {i === pcts.length - 1 && "%"}
          </tspan>
        </Fragment>
      ))}
    </>
  );
}

/**
 * The dates of the table under it on one line of time: a post for each finish date, the
 * commit date's the heaviest, and a flag at the target.
 */
export function FinishLine({
  start,
  rows,
  target,
}: {
  start: string;
  rows: readonly LineRow[];
  target: string | null;
}) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const line = useMemo(() => layoutLine(width, start, rows, target), [width, start, rows, target]);
  const axis = line ? line.rows * ROW + 20 : 0;
  return (
    <div ref={box} className="w-full" aria-hidden="true" data-finish-line="">
      {!line ? (
        <div className="h-20" />
      ) : (
        <svg
          width={width}
          height={axis + 26}
          viewBox={`0 0 ${width} ${axis + 26}`}
          className="pointer-events-none block max-w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={draftLine(8, axis, line.end, axis, { seed: 5, bow: 1.4, over: 3 })}
            strokeWidth={2.2}
          />
          <text className="ink-word ink-word-sub" x={4} y={axis + 20}>
            Start
          </text>
          <path
            className="ink-rule ink-tone-ink"
            d={`M8 ${axis - 6}V${axis + 6}`}
            strokeWidth={2.2}
          />
          {line.months.map((m) => (
            <Fragment key={m.x}>
              <path
                className="ink-rule ink-tone-sub"
                d={`M${m.x} ${axis - 4}V${axis + 5}`}
                strokeWidth={1.6}
              />
              <text className="ink-word ink-word-sub" x={m.x} y={axis + 20} textAnchor="middle">
                {m.label}
              </text>
            </Fragment>
          ))}
          {line.posts.map((p) => {
            const top = axis - 20 - p.row * ROW;
            const commit = p.pcts.includes(85);
            const wanted = p.pcts.length === 0;
            const right = p.side === "before";
            return (
              <g
                key={wanted ? "target" : labelOf(p.pcts)}
                data-post={wanted ? "target" : labelOf(p.pcts)}
              >
                <path
                  className="ink-rule ink-tone-ink"
                  d={draftLine(p.x, axis, p.x, p.side === "middle" ? top + 4 : top - 10, {
                    seed: p.row + 3,
                    bow: 0.8,
                  })}
                  strokeWidth={commit ? 4 : 2.2}
                />
                {wanted ? (
                  <Flag x={p.x} y={top - 10} mirrored={right} />
                ) : (
                  <circle
                    cx={p.x}
                    cy={axis}
                    r={commit ? 6 : 4.4}
                    className={cn("fill-current", PCT_COLOR[p.pcts.includes(85) ? 85 : p.pcts[0]])}
                    stroke="var(--text)"
                    strokeWidth={2}
                  />
                )}
                <text
                  className="ink-word"
                  x={
                    p.side === "middle"
                      ? p.x
                      : right
                        ? p.x - (wanted ? 21 : 5)
                        : p.x + (wanted ? 21 : 5)
                  }
                  y={top}
                  textAnchor={p.side === "middle" ? "middle" : right ? "end" : "start"}
                >
                  {wanted ? "Target" : <Pcts pcts={p.pcts} />}
                </text>
              </g>
            );
          })}
          {line.never.length > 0 && (
            <>
              <path
                className="ink-rule ink-tone-sub"
                d={`M${line.end + 6} ${axis}H${width - 12}`}
                strokeWidth={2}
                strokeDasharray="4 5"
              />
              <path
                className="ink-rule ink-tone-sub"
                d={draftHead(width - 6, axis, 0, 8, 2)}
                strokeWidth={2.2}
              />
              <text className="ink-word" x={width - 6} y={axis - 12} textAnchor="end">
                <Pcts pcts={line.never} />
              </text>
            </>
          )}
        </svg>
      )}
    </div>
  );
}

function Flag({ x, y, mirrored }: { x: number; y: number; mirrored: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${mirrored ? -1 : 1} 1)`}>
      <path d={FLAG} fill="var(--success)" />
      <path className="ink-fill-ink" d={FLAG_LINE} />
    </g>
  );
}
const FLAG = "M0.4 0.6Q7 -1.4 15.4 1.2L12.4 5.4L15.4 9.8Q7 7.6 0.4 10.4Z";
const FLAG_LINE = nib(FLAG, 1.8, 4);

/* ── What the team did before ───────────────────────────────────────── */

const COLUMNS_H = 60;

/**
 * Past sprints or weeks as columns, oldest first. The dotted line is the average, over
 * the ones it is taken of; the arrow is where the pace changed, and the ones before it
 * are left without paint.
 */
export function PastColumns({
  values,
  average,
  over,
  since,
  rose,
}: {
  values: readonly number[];
  average: number | null;
  /** How many of the latest the average is of. */
  over: number;
  /** How many of the latest are at the new pace. */
  since?: number;
  rose?: boolean;
}) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const drawn = useMemo(() => {
    if (width <= 0 || values.length === 0) return null;
    const { from, each } = fitColumns(width - 4, values.length, 9, 34);
    const shown = values.slice(from);
    const top = countTop(values);
    const h = (v: number) => (Math.max(0, v) / top) * COLUMNS_H;
    const wide = Math.min(22, each * 0.68);
    return {
      each,
      right: 2 + shown.length * each,
      bars: shown.map((v, i) => {
        const x = 2 + i * each + (each - wide) / 2;
        const last = values.length - from - i;
        return {
          key: from + i,
          old: since !== undefined && last > since,
          // Nothing finished is a mark on the line, not a gap.
          d:
            v > 0
              ? draftBox(x, 14 + COLUMNS_H - h(v), wide, h(v), { seed: from + i + 2, r: 2 })
              : null,
          zero: `M${x} ${14 + COLUMNS_H - 1.6}h${wide}`,
        };
      }),
      dotted:
        average !== null
          ? { y: 14 + COLUMNS_H - h(average), x: 2 + Math.max(0, shown.length - over) * each }
          : null,
      turn: since !== undefined && since < shown.length ? 2 + (shown.length - since) * each : null,
    };
  }, [average, over, since, values, width]);
  const floor = 14 + COLUMNS_H;
  return (
    <div ref={box} className="w-full" aria-hidden="true" data-past-columns={values.length}>
      {!drawn ? (
        <div style={{ height: floor + 4 }} />
      ) : (
        <svg
          width={width}
          height={floor + 4}
          viewBox={`0 0 ${width} ${floor + 4}`}
          className="pointer-events-none block max-w-full"
          focusable="false"
        >
          {drawn.bars.map((b) =>
            b.d ? (
              <Fragment key={b.key}>
                {!b.old && <path className="ink-paint" style={TOOL_PAINT} d={b.d} />}
                <path className="ink-rule ink-tone-ink" d={b.d} strokeWidth={1.7} />
              </Fragment>
            ) : (
              <path key={b.key} className="ink-rule ink-tone-ink" d={b.zero} strokeWidth={3} />
            )
          )}
          <path
            className="ink-rule ink-tone-ink"
            d={draftLine(1, floor, drawn.right + 1, floor, { seed: 9, bow: 1 })}
            strokeWidth={2.2}
          />
          {drawn.dotted && (
            <path
              className="ink-rule ink-tone-ink"
              d={`M${drawn.dotted.x + 1} ${drawn.dotted.y}H${drawn.right}`}
              strokeWidth={2.6}
              strokeDasharray="0.1 5.4"
            />
          )}
          {drawn.turn !== null && (
            <>
              <path
                className="ink-rule ink-tone-ink"
                d={`M${drawn.turn - 9} ${rose ? 12 : 3}L${drawn.turn + 8} ${rose ? 3 : 12}`}
                strokeWidth={2}
              />
              <path
                className="ink-rule ink-tone-ink"
                d={draftHead(drawn.turn + 8, rose ? 3 : 12, rose ? -0.49 : 0.49, 7, 3)}
                strokeWidth={2}
              />
              <path
                className="ink-rule ink-tone-sub"
                d={`M${drawn.turn} 16V${floor}`}
                strokeWidth={1.5}
                strokeDasharray="3 4"
              />
            </>
          )}
        </svg>
      )}
    </div>
  );
}

/* ── How past forecasts held up ─────────────────────────────────────── */

const RECORD = { top: 10, floor: 116 };
const DOT = { fill: disc(0, 0, 5.2), rim: nib(ring(0, 0, 5.2, 5.2, -2.2, 0.2), 1.8, 4) };
const CROSS = "M-4.6 -4.8L4.8 4.6M4.6 -4.6L-4.8 4.8";

/**
 * Each stretch as a box from the count committed to up to the coin flip's, and what was
 * finished as a dot; a cross where it stayed below. The latest ones, where a phone has
 * no room for all; the table under it has every one.
 */
export function RecordChart({ checks }: { checks: readonly PastForecast[] }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const drawn = useMemo(() => {
    if (checks.length === 0) return null;
    // Of them all, so the scale holds still while the page gets narrower.
    const top = countTop(checks.flatMap((c) => [c.p50, c.finished]));
    const gutter = Math.max(26, String(top).length * 7.4 + 9);
    const room = width - gutter - 6;
    if (room <= 0) return null;
    const { from, each } = fitColumns(room, checks.length);
    const shown = checks.slice(from);
    const y = (v: number) => RECORD.floor - (v / top) * (RECORD.floor - RECORD.top);
    const wide = Math.min(20, each * 0.7);
    const right = gutter + shown.length * each;
    const names = shown.map((c) => blockLabel(c));
    const widest = Math.max(...names.map((n) => n.length)) * 6.8;
    // Every name where they fit; else the first and the last.
    const all = widest + 6 <= each;
    return {
      gutter,
      right,
      lines: [0, 0.5, 1].map((k) => ({
        d: draftLine(gutter, y(top * k), right, y(top * k), { seed: 4 + k * 4, bow: 0.8 }),
        y: y(top * k),
        // Half of an odd top isn't a whole item.
        label: Number.isInteger(top * k) ? String(top * k) : "",
      })),
      marks: shown.map((c, i) => {
        const x = gutter + (i + 0.5) * each;
        const high = Math.max(3, y(c.p85) - y(c.p50));
        return {
          key: from + i,
          x,
          y: y(c.finished),
          met: c.finished >= c.p85,
          box: draftBox(x - wide / 2, y(c.p85) - high, wide, high, { seed: from + i + 2, r: 3 }),
          name: all ? names[i] : null,
        };
      }),
      ends: all
        ? null
        : {
            first: names[0],
            last:
              shown.length > 1 &&
              (names[0].length + names[names.length - 1].length) * 6.8 + 16 <= right
                ? names[names.length - 1]
                : null,
          },
    };
  }, [checks, width]);
  return (
    <div className="space-y-2" aria-hidden="true" data-record-chart={checks.length}>
      <div ref={box} className="w-full">
        {!drawn ? (
          <div className="h-[8.75rem]" />
        ) : (
          <svg
            width={width}
            height={140}
            viewBox={`0 0 ${width} 140`}
            className="pointer-events-none block max-w-full"
            focusable="false"
          >
            {drawn.lines.map((l, i) => (
              <Fragment key={l.y}>
                <path
                  className={cn("ink-rule", i === 0 ? "ink-tone-ink" : "ink-tone-sub")}
                  d={l.d}
                  strokeWidth={i === 0 ? 2 : 1}
                  strokeDasharray={i === 0 ? undefined : "2 5"}
                />
                <text
                  className="ink-word ink-word-sub"
                  x={drawn.gutter - 7}
                  y={l.y + 4}
                  textAnchor="end"
                >
                  {l.label}
                </text>
              </Fragment>
            ))}
            {drawn.marks.map((m) => (
              <g key={m.key} data-check={m.met ? "met" : "missed"}>
                <path className="ink-paint" style={TOOL_PAINT} d={m.box} />
                <path className="ink-rule ink-tone-ink" d={m.box} strokeWidth={1.6} />
                <g transform={`translate(${m.x} ${m.y})`}>{m.met ? <MetDot /> : <MissedCross />}</g>
                {m.name && (
                  <text className="ink-word ink-word-sub" x={m.x} y={134} textAnchor="middle">
                    {m.name}
                  </text>
                )}
              </g>
            ))}
            {drawn.ends && (
              <>
                <text className="ink-word ink-word-sub" x={drawn.gutter} y={134}>
                  {drawn.ends.first}
                </text>
                {drawn.ends.last && (
                  <text className="ink-word ink-word-sub" x={drawn.right} y={134} textAnchor="end">
                    {drawn.ends.last}
                  </text>
                )}
              </>
            )}
          </svg>
        )}
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 16 16" className="h-4 w-4" focusable="false">
            <path className="ink-paint" style={TOOL_PAINT} d={KEY_BOX} />
            <path className="ink-rule ink-tone-ink" d={KEY_BOX} strokeWidth={1.6} />
          </svg>
          Commit (P85) to coin flip (P50)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="-8 -8 16 16" className="h-4 w-4" focusable="false">
            <MetDot />
          </svg>
          Finished
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="-8 -8 16 16" className="h-4 w-4" focusable="false">
            <MissedCross />
          </svg>
          Below Commit
        </span>
      </p>
    </div>
  );
}

const KEY_BOX = draftBox(3, 1.4, 10, 13, { seed: 3, r: 2.4 });

function MetDot() {
  return (
    <>
      <path d={DOT.fill} fill="var(--success)" />
      <path className="ink-fill-ink" d={DOT.rim} />
    </>
  );
}

function MissedCross() {
  return (
    <>
      <path d={CROSS} fill="none" stroke="var(--card)" strokeWidth={6} strokeLinecap="round" />
      <path d={CROSS} fill="none" stroke="var(--danger)" strokeWidth={3} strokeLinecap="round" />
    </>
  );
}

/* ── Weeks needed ───────────────────────────────────────────────────── */

/** What stands over a bar of the weeks histogram: its letters, or the target's flag. */
export function BarSign({ children, flag }: { children?: string; flag?: boolean }) {
  return (
    <span className="pointer-events-none absolute -top-5 left-1/2 inline-flex -translate-x-1/2 items-end text-xs font-semibold leading-4 text-text">
      {children}
      {flag && <PoleFlag color="var(--success)" />}
    </span>
  );
}

/* ── The cut ────────────────────────────────────────────────────────── */

const SCISSORS = {
  blades: nib("M13.4 14.6L36.6 4.6M13.4 9.4L36.4 20", 3, 4),
  rings: nib(`${ring(8, 17, 4.8, 4.2, -2, 0.3)}${ring(8, 7, 4.8, 4.2, 1, 0.3)}`, 2.6, 7),
};

/** Scissors halfway through the dotted line. */
export function InkScissors({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 24"
      className={cn("pointer-events-none h-6 w-10 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-paint ink-fill-warning"
        d={`${disc(8, 17, 4.8, 4.2)}${disc(8, 7, 4.8, 4.2)}`}
      />
      <path className="ink-fill-ink" d={SCISSORS.rings} />
      <path className="ink-fill-ink" d={SCISSORS.blades} />
    </svg>
  );
}
