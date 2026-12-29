"use client";

import { memo, useMemo } from "react";
import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftBox, draftLine } from "@/lib/ink/draft";
import { CUP, SKY } from "@/lib/ink/drawings/options/risk-register";
import {
  RISK_LEVEL_LABEL,
  isActiveRisk,
  residualScore,
  riskLevel,
  toScale,
  type RiskLevel,
} from "@/lib/risks/model";
import type { Risk } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import type { MatrixView } from "./analysis";

/**
 * The register's map: likelihood up, impact across, a numbered pin for every
 * active risk. It stays the table it was, each cell saying how many risks are in
 * it; what is drawn on it is for the eye, and the numbers are the list's below.
 */

const LIKELIHOODS = [5, 4, 3, 2, 1] as const;
const IMPACTS = [1, 2, 3, 4, 5] as const;

/** A cell's height in px, and the width the lines are drawn on before the page is measured. */
const CELL_H = 56;
const DRAWN_W = 500;
const H = 5 * CELL_H;
/** A pin's radius, and how far apart two in one cell stand from its middle. */
const PIN = 12;
const OFF = 13;
/** So many pins fit in a cell; with more, the last place says how many are not shown. */
const ROOM = 4;
/** So many names stand beside the map. The list below has them all. */
const NAMES = 8;
/** Past this many the arrows would hide the map: the pins alone say where risks end up. */
const ARROWS_MAX = 8;

export interface Spot {
  /** Likelihood and impact, 1 to 5. */
  p: number;
  i: number;
}

export interface Pin extends Spot {
  id: string;
  /** Its place in the list below. */
  n: number;
  title: string;
  /** Where it stood before its mitigation, once that moves it to another cell. */
  from?: Spot;
}

/** The active risks as the view places them: the same ones riskMatrix counts. */
export function pinsOf(
  risks: readonly Risk[],
  view: MatrixView,
  numberOf: (id: string) => number
): Pin[] {
  return risks
    .flatMap((r): Pin[] => {
      if (!isActiveRisk(r)) return [];
      const now = { p: toScale(r.probability) ?? 1, i: toScale(r.impact) ?? 1 };
      const pin = { id: r.id, n: numberOf(r.id), title: r.title.trim() || "Untitled risk" };
      if (view === "now") return [{ ...pin, ...now }];
      if (residualScore(r) === null) return [];
      const after = { p: toScale(r.residualProbability) ?? 1, i: toScale(r.residualImpact) ?? 1 };
      const moved = after.p !== now.p || after.i !== now.i;
      return [{ ...pin, ...after, ...(moved ? { from: now } : {}) }];
    })
    .sort((a, b) => a.n - b.n);
}

/** Where `count` marks in one cell stand, in px from its middle. */
export function slotsFor(count: number): readonly (readonly [number, number])[] {
  if (count <= 1) return [[0, 0]];
  if (count === 2)
    return [
      [-OFF, 0],
      [OFF, 0],
    ];
  if (count === 3)
    return [
      [-OFF, -OFF],
      [OFF, -OFF],
      [0, OFF],
    ];
  return [
    [-OFF, -OFF],
    [OFF, -OFF],
    [-OFF, OFF],
    [OFF, OFF],
  ];
}

interface Mark {
  id: string;
  n: number;
  /** The empty place a risk moved from. */
  before: boolean;
  dx: number;
  dy: number;
}

interface CellMarks {
  marks: Mark[];
  /** Pins there was no room for. */
  more: number;
}

const cellKey = (s: Spot) => `${s.p}-${s.i}`;

/** Every cell's marks: its pins first, then the places others left, as far as there is room. */
export function marksOf(pins: readonly Pin[], arrows: boolean): Map<string, CellMarks> {
  const here = new Map<string, Pin[]>();
  const left = new Map<string, Pin[]>();
  const push = (m: Map<string, Pin[]>, k: string, pin: Pin) => m.set(k, [...(m.get(k) ?? []), pin]);
  for (const pin of pins) {
    push(here, cellKey(pin), pin);
    if (arrows && pin.from) push(left, cellKey(pin.from), pin);
  }
  const cells = new Map<string, CellMarks>();
  for (const k of Array.from(new Set([...Array.from(here.keys()), ...Array.from(left.keys())]))) {
    const own = here.get(k) ?? [];
    const crowded = own.length > ROOM;
    const shown = crowded ? own.slice(0, ROOM - 1) : own;
    const gone = crowded ? [] : (left.get(k) ?? []).slice(0, ROOM - shown.length);
    const slots = slotsFor(crowded ? ROOM : shown.length + gone.length);
    cells.set(k, {
      marks: [
        ...shown.map((pin) => ({ pin, before: false })),
        ...gone.map((pin) => ({ pin, before: true })),
      ].map(({ pin, before }, at) => ({
        id: pin.id,
        n: pin.n,
        before,
        dx: slots[at][0],
        dy: slots[at][1],
      })),
      more: own.length - shown.length,
    });
  }
  return cells;
}

/** On a narrow map two pins in one cell stand closer, so neither leaves it. */
const nearer = (w: number) => Math.min(1, Math.max(0.5, (w / 5 / 2 - PIN) / OFF));

/** The arrows from the places risks left to their pins, rim to rim, on a map `w` px wide. */
export function movesOf(pins: readonly Pin[], cells: Map<string, CellMarks>, w: number) {
  const near = nearer(w);
  const at = (s: Spot, id: string, before: boolean): [number, number] | null => {
    const mark = cells.get(cellKey(s))?.marks.find((m) => m.id === id && m.before === before);
    return mark ? [((s.i - 0.5) * w) / 5 + mark.dx * near, (5.5 - s.p) * CELL_H + mark.dy] : null;
  };
  return pins.flatMap((pin) => {
    if (!pin.from) return [];
    const a = at(pin.from, pin.id, true);
    const b = at(pin, pin.id, false);
    if (!a || !b) return [];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 2 * PIN + 8) return [];
    const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    const rim = PIN + 3;
    return [
      {
        id: pin.id,
        from: [a[0] + ux * rim, a[1] + uy * rim] as [number, number],
        to: [b[0] - ux * rim, b[1] - uy * rim] as [number, number],
      },
    ];
  });
}

/* ── The ground ───────────────────────────────────────────────────────── */

const CELL_W = DRAWN_W / 5;
const levelAt = (p: number, i: number) => riskLevel(p * i);
const X = (i: number) => (i - 1) * CELL_W;
const Y = (p: number) => (5 - p) * CELL_H;

const ZONES = (["low", "medium", "high", "critical"] as const).map((level) => ({
  level,
  d: LIKELIHOODS.flatMap((p) =>
    IMPACTS.filter((i) => levelAt(p, i) === level).map(
      (i) => `M${X(i)} ${Y(p)}h${CELL_W}v${CELL_H}h-${CELL_W}Z`
    )
  ).join(""),
}));

const ZONE_PAINT: Readonly<Record<RiskLevel, string>> = {
  low: "ink-fill-success",
  medium: "ink-fill-info",
  high: "ink-fill-warning",
  critical: "ink-fill-danger",
};

/** The pencil lines between cells. */
const RULED = [1, 2, 3, 4]
  .map(
    (n) =>
      draftLine(n * CELL_W, 0, n * CELL_W, H, { seed: n }) +
      draftLine(0, n * CELL_H, DRAWN_W, n * CELL_H, { seed: n + 8 })
  )
  .join("");

/** The pen lines where one level ends and the next begins. */
const CONTOURS = LIKELIHOODS.flatMap((p) =>
  IMPACTS.flatMap((i) => [
    i < 5 && levelAt(p, i) !== levelAt(p, i + 1) ? `M${X(i + 1)} ${Y(p)}v${CELL_H}` : "",
    p > 1 && levelAt(p, i) !== levelAt(p - 1, i) ? `M${X(i)} ${Y(p - 1)}h${CELL_W}` : "",
  ])
).join("");

const FRAME = draftBox(0, 0, DRAWN_W, H, { seed: 5, r: 7 });

const Ground = memo(function Ground() {
  const line = { vectorEffect: "non-scaling-stroke" as const };
  return (
    <svg
      viewBox={`0 0 ${DRAWN_W} ${H}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={FRAME} />
      {ZONES.map((z) => (
        <path
          key={z.level}
          className={cn("ink-paint", ZONE_PAINT[z.level])}
          d={z.d}
          style={{ opacity: 0.36 }}
        />
      ))}
      <path className="ink-rule ink-tone-sub" d={RULED} strokeWidth={1} opacity={0.45} {...line} />
      <path className="ink-rule ink-tone-ink" d={CONTOURS} strokeWidth={1.75} {...line} />
      <path className="ink-rule ink-tone-ink" d={FRAME} strokeWidth={2.25} {...line} />
    </svg>
  );
});

/**
 * Where a level's word stands best, and where else if that cell is full. The cell
 * to its right is mostly of the same level, should the word run into it.
 */
const WORD_CELLS: Readonly<Record<RiskLevel, readonly string[]>> = {
  critical: ["5-4", "4-4", "5-5", "4-5"],
  high: ["5-2", "3-4", "4-3", "5-3", "2-5", "3-5"],
  medium: ["3-2", "2-3", "4-2", "5-1", "3-3", "2-4", "1-5"],
  low: ["1-1", "2-1", "1-2", "3-1", "4-1", "2-2", "1-3", "1-4"],
};

/** Cells that touch no other of their level: without a word only their colour would say it. */
const LONE_CELLS = LIKELIHOODS.flatMap((p) =>
  IMPACTS.filter((i) =>
    [
      [p + 1, i],
      [p - 1, i],
      [p, i + 1],
      [p, i - 1],
    ].every(([q, k]) => q < 1 || q > 5 || k < 1 || k > 5 || levelAt(q, k) !== levelAt(p, i))
  ).map((i) => ({ key: cellKey({ p, i }), level: levelAt(p, i) }))
);

/** How far the pins make room for a level's word over them. */
const UNDER_WORD = 5;

/**
 * The cell each level's word is lettered in: one whose pins leave its top line
 * free. They move down a little for it, with the arrows that end on them.
 */
export function letterLevels(cells: Map<string, CellMarks>): Map<string, RiskLevel> {
  const at = new Map<string, RiskLevel>();
  const isFree = (k: string) => {
    const cell = cells.get(k);
    return !cell || (cell.marks.length <= 2 && cell.more === 0);
  };
  const letter = (key: string, level: RiskLevel) => {
    at.set(key, level);
    cells.get(key)?.marks.forEach((m) => (m.dy += UNDER_WORD));
  };
  for (const level of Object.keys(WORD_CELLS) as RiskLevel[]) {
    const free = WORD_CELLS[level].find(isFree);
    if (free) letter(free, level);
  }
  for (const lone of LONE_CELLS) {
    if (!at.has(lone.key) && isFree(lone.key)) letter(lone.key, lone.level);
  }
  return at;
}

/* ── The axes ─────────────────────────────────────────────────────────── */

function Way({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 12"
      className={cn("h-3 w-12 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <InkArrow from={[2, 6]} to={[46, 6]} head={8} width={2} tone="sub" seed={4} />
    </svg>
  );
}

function LikelihoodAxis() {
  return (
    <div
      className="flex w-5 shrink-0 flex-col items-center justify-center @md:w-9 @md:justify-between print:justify-center"
      style={{ height: H }}
      aria-hidden="true"
    >
      <InkArt drawing={SKY[4]} still className="ink-slot hidden h-8 w-8 @md:block" />
      <span className="flex rotate-180 items-center gap-2 text-xs text-sub [writing-mode:vertical-rl]">
        Likelihood
        <span className="flex h-12 w-3 items-center justify-center">
          <Way className="rotate-90" />
        </span>
      </span>
      <InkArt drawing={SKY[0]} still className="ink-slot hidden h-8 w-8 @md:block" />
    </div>
  );
}

/* ── The map ──────────────────────────────────────────────────────────── */

export function RiskMap({
  grid,
  pins,
}: {
  /** Active risks per cell, [likelihood − 1][impact − 1]. */
  grid: number[][];
  pins: readonly Pin[];
}) {
  const [boxRef, measured] = useBoxWidth<HTMLDivElement>();
  const w = measured || DRAWN_W;
  const { cells, words, moves } = useMemo(() => {
    const cells = marksOf(pins, pins.length <= ARROWS_MAX);
    const words = letterLevels(cells);
    return { cells, words, moves: movesOf(pins, cells, w) };
  }, [pins, w]);
  const named = pins.slice(0, NAMES);

  return (
    <div className="-mx-2 @container sm:mx-0 print:break-inside-avoid">
      <div className="flex flex-col gap-x-8 gap-y-4 @2xl:flex-row">
        <div className="flex min-w-0 max-w-2xl flex-1 gap-1">
          <LikelihoodAxis />
          <div className="min-w-0 flex-1">
            <div className="relative">
              <div ref={boxRef} className="absolute inset-y-0 left-6 right-0 @md:left-7">
                <Ground />
                <svg
                  viewBox={`0 0 ${w} ${H}`}
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                  focusable="false"
                >
                  {moves.map((m, k) => (
                    <g key={m.id} data-move={m.id}>
                      <InkArrow from={m.from} to={m.to} head={9} width={2} seed={k + 3} />
                    </g>
                  ))}
                </svg>
              </div>
              <table className="relative w-full table-fixed border-separate border-spacing-0 text-xs">
                <caption className="sr-only">
                  Active risks by likelihood (rows, 5 at the top) and impact (columns)
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-6 p-0 @md:w-7">
                      <span className="sr-only">Likelihood</span>
                    </th>
                    {IMPACTS.map((i) => (
                      <th key={i} scope="col" className="p-0 font-normal">
                        <span className="sr-only">I{i}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LIKELIHOODS.map((p) => (
                    <tr key={p}>
                      <th
                        scope="row"
                        className="p-0 pr-1 text-right font-data font-normal text-sub"
                      >
                        P{p}
                      </th>
                      {IMPACTS.map((i) => {
                        const key = cellKey({ p, i });
                        const word = words.get(key);
                        return (
                          <td key={i} className="relative p-0" style={{ height: CELL_H }}>
                            <span className="sr-only">{grid[p - 1][i - 1]}</span>
                            {word && (
                              <span
                                className="absolute left-0.5 top-0.5 z-[1] text-xs font-medium text-text @md:left-1"
                                aria-hidden="true"
                              >
                                {RISK_LEVEL_LABEL[word]}
                              </span>
                            )}
                            <CellPins cell={cells.get(key)} near={nearer(w)} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pl-6 text-xs text-sub @md:pl-7" aria-hidden="true">
              <div className="grid grid-cols-5 pt-1 text-center font-data">
                {IMPACTS.map((i) => (
                  <span key={i}>I{i}</span>
                ))}
              </div>
              <div className="flex items-center justify-between print:justify-center">
                <InkArt drawing={CUP[0]} still className="ink-slot h-8 w-8" />
                <span className="flex items-center gap-2">
                  Impact
                  <Way />
                </span>
                <InkArt drawing={CUP[4]} still className="ink-slot h-8 w-8" />
              </div>
            </div>
          </div>
        </div>
        {named.length > 0 && (
          // Which number is which, where there is room beside the map; the list says it too.
          <div
            className="hidden w-60 shrink-0 space-y-2 self-center text-xs text-text @2xl:block"
            aria-hidden="true"
          >
            {named.map((pin) => (
              <p key={pin.id} className="flex items-start gap-2">
                <PinMark n={pin.n} />
                <span className="line-clamp-2 min-w-0 self-center break-words">{pin.title}</span>
              </p>
            ))}
            {pins.length > NAMES && <More count={pins.length - NAMES} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** A risk's pin, as the map and its row in the list both show it. */
export function PinMark({ n, className }: { n: number; className?: string }) {
  return (
    <MapDot className={cn("h-6 w-6 bg-text", className)}>
      {/* Two figures fit; the few past 99 go without. */}
      {n < 100 ? n : "·"}
    </MapDot>
  );
}

function More({ count, className }: { count: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-full border-[1.5px] border-text bg-card px-0.5 font-data text-xs font-bold leading-none text-text",
        className
      )}
    >
      +{count}
    </span>
  );
}

function CellPins({ cell, near }: { cell?: CellMarks; near: number }) {
  if (!cell) return null;
  const place = (dx: number, dy: number) => ({
    left: `calc(50% + ${dx * near}px)`,
    top: `calc(50% + ${dy}px)`,
  });
  const last = slotsFor(ROOM)[ROOM - 1];
  return (
    <span aria-hidden="true">
      {cell.marks.map((m) => (
        <span
          key={`${m.id}-${m.before}`}
          className="absolute flex -translate-x-1/2 -translate-y-1/2"
          style={place(m.dx, m.dy)}
          data-pin={m.before ? `from-${m.id}` : m.id}
        >
          {m.before ? (
            <span className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-dashed border-text bg-card font-data text-xs leading-none text-sub">
              {m.n < 100 ? m.n : ""}
            </span>
          ) : (
            <PinMark n={m.n} />
          )}
        </span>
      ))}
      {cell.more > 0 && (
        <span
          className="absolute flex -translate-x-1/2 -translate-y-1/2"
          style={place(last[0], last[1])}
        >
          <More count={cell.more} />
        </span>
      )}
    </span>
  );
}
