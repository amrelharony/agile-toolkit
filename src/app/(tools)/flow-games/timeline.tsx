import { useMemo, type ReactNode } from "react";
import { batchSizes, secondsText, type PennySchedule } from "@/lib/flow-games/penny";
import { draftLine, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/**
 * The penny game's timeline: a row a station, a block a batch with its pile of coins
 * on it, a dotted line where a station waits, and the first and the last coins
 * flagged on a scale of seconds. Every start and end is where the schedule puts it.
 */

/** The rows are drawn this wide and stretched; only straight lines are, so nothing bends. */
const W = 1000;
const ROW_H = 32;
const [BLOCK_TOP, BLOCK_BOTTOM] = [3, 29];
/** A wait under this share of the row is no more than a gap. */
const ROOM = 0.03;
/** More batches than this and their piles of coins would be a smudge. */
const MAX_PILES = 24;

type Span = readonly [number, number];

/** Where a station waits for the batch before it: up to its first block, then between blocks. */
export function waitsOf(row: readonly Span[]): Span[] {
  return row.flatMap(([from], b): Span[] => {
    const free = row[b - 1]?.[1] ?? 0;
    return from > free ? [[free, from]] : [];
  });
}

/** How many coins its pile is drawn with: a coin for one, five for a big batch. */
export function pileOf(coins: number): number {
  if (coins <= 2) return Math.max(1, coins);
  return coins <= 5 ? 3 : coins <= 10 ? 4 : 5;
}

const STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
/** The seconds marked under the rows: round ones, five at the most after 0. */
export function ticksTo(end: number): number[] {
  const step = STEPS.find((s) => end / s <= 5) ?? end;
  return Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step);
}

/* ── The small drawings on a row ─────────────────────────────────────── */

/** Piles of one to five coins, lying flat, on a 16 × 24 frame. */
const PILES = [1, 2, 3, 4, 5].map((n) => {
  let edges = "";
  for (let k = 0; k < n; k++) {
    const y = 19.4 - k * 3.3;
    edges += `M1.6 ${y - 2.2}L1.6 ${y}Q2 ${y + 2.6} 8 ${y + 2.6}Q14 ${y + 2.6} 14.4 ${y}L14.4 ${y - 2.2}`;
  }
  const top = 19.4 - (n - 1) * 3.3 - 2.2;
  const face = `M1.6 ${top}Q2 ${top - 2.5} 8 ${top - 2.5}Q14 ${top - 2.5} 14.4 ${top}Q14 ${top + 2.5} 8 ${top + 2.5}Q2 ${top + 2.5} 1.6 ${top}Z`;
  const body = `M1.6 ${top}Q2 ${top - 2.5} 8 ${top - 2.5}Q14 ${top - 2.5} 14.4 ${top}L14.4 19.4Q14 22 8 22Q2 22 1.6 19.4Z`;
  return { body, line: `${edges}${face}` };
});

function Pile({ coins }: { coins: number }) {
  const { body, line } = PILES[pileOf(coins) - 1];
  return (
    <svg
      viewBox="0 0 16 24"
      className="h-auto w-full min-w-2.5 max-w-4 shrink-0 self-end pb-1"
      focusable="false"
      data-pile={coins}
    >
      <path className="ink-paint ink-fill-paper" d={body} />
      <path className="ink-paint ink-fill-wood" d={body} />
      <path className="ink-rule ink-tone-ink" d={line} strokeWidth={1.1} />
    </svg>
  );
}

const GLASS = "M2 1.8L12 1.8Q11.6 6.4 8 9Q11.6 11.6 12 16.2L2 16.2Q2.4 11.6 6 9Q2.4 6.4 2 1.8Z";
const SAND = "M3.6 15.6Q4.4 12.8 7 12.2Q9.6 12.8 10.4 15.6Z";
const ENDS = nib("M1 1.8L13 1.7M1 16.3L13 16.2", 1.7, 3);

function Hourglass() {
  return (
    <svg viewBox="0 0 14 18" className="h-[1.125rem] w-3.5 shrink-0" focusable="false">
      <path className="ink-paint ink-fill-paper" d={GLASS} />
      <path className="ink-paint ink-fill-warning" d={SAND} />
      <path className="ink-rule ink-tone-sub" d={GLASS} strokeWidth={1.2} />
      <path className="ink-fill-sub" d={ENDS} />
    </svg>
  );
}

/** A drawing in the middle of a stretch of the row, gone where it doesn't fit. */
function OnRow({
  from,
  to,
  end,
  children,
}: {
  from: number;
  to: number;
  end: number;
  children: ReactNode;
}) {
  return (
    <span
      className="absolute inset-y-0 flex flex-wrap content-start items-center justify-center overflow-hidden"
      style={{ left: `${(from / end) * 100}%`, width: `${((to - from) / end) * 100}%` }}
    >
      {/* Fills the line's height: a drawing with no room beside it wraps out of sight. */}
      <span className="h-full w-0" />
      {children}
    </span>
  );
}

/* ── The rows ────────────────────────────────────────────────────────── */

const x = (t: number, end: number) => Math.round((t / end) * W * 10) / 10;
const blocks = (spans: readonly Span[], end: number) =>
  spans
    .map(
      ([from, to]) => `M${x(from, end)} ${BLOCK_TOP}H${x(to, end)}V${BLOCK_BOTTOM}H${x(from, end)}Z`
    )
    .join("");

function Row({ row, sizes, end }: { row: readonly Span[]; sizes: readonly number[]; end: number }) {
  const waits = waitsOf(row);
  const wide = (s: Span) => (s[1] - s[0]) / end >= ROOM;
  return (
    <span className="relative block h-8 min-w-0 flex-1" aria-hidden="true">
      <svg
        viewBox={`0 0 ${W} ${ROW_H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-sub"
          d={waits.map(([a, b]) => `M${x(a, end)} 16H${x(b, end)}`).join("")}
          strokeWidth={2}
          strokeDasharray="0.5 5"
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="ink-paint"
          d={blocks(
            row.filter((_, b) => b % 2 === 0),
            end
          )}
          style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
        />
        <path
          className="ink-paint ink-fill-paper"
          d={blocks(
            row.filter((_, b) => b % 2 === 1),
            end
          )}
        />
        <path
          className="ink-rule ink-tone-ink"
          d={blocks(row, end)}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          data-blocks={row.length}
        />
      </svg>
      {waits.filter(wide).map((s) => (
        <OnRow key={s[0]} from={s[0]} to={s[1]} end={end}>
          <Hourglass />
        </OnRow>
      ))}
      {row.length <= MAX_PILES &&
        row.map((s, b) => (
          <OnRow key={b} from={s[0]} to={s[1]} end={end}>
            <Pile coins={sizes[b]} />
          </OnRow>
        ))}
    </span>
  );
}

/* ── The scale and its flags ─────────────────────────────────────────── */

const GROUND = draftLine(0, 3, W, 3, { seed: 4, bow: 1.4 });

function Flag({
  at,
  tall,
  tone,
  children,
}: {
  /** Its place along the scale, 0 to 1. */
  at: number;
  /** The first coins' flag stands over the last ones', on the same pole when they come together. */
  tall?: boolean;
  tone: string;
  children: ReactNode;
}) {
  // Its words go where there is room for them on a phone too.
  const back = at > 0.25;
  return (
    <span
      className={cn(
        "absolute bottom-0 flex items-start gap-1 whitespace-nowrap text-xs text-text",
        tall ? "h-12" : "h-6",
        back ? "flex-row-reverse" : "flex-row"
      )}
      style={back ? { right: `${(1 - at) * 100}%` } : { left: `${at * 100}%` }}
    >
      <svg
        viewBox={tall ? "0 0 14 48" : "0 0 14 24"}
        className={cn("w-3.5 shrink-0", tall ? "h-12" : "h-6", back && "-scale-x-100")}
        focusable="false"
      >
        <path className={cn("ink-paint", tone)} d={PENNANT} />
        <path className="ink-fill-ink" d={PENNANT_LINE} />
        <path
          className="ink-rule ink-tone-ink"
          d={tall ? "M1 1V48" : "M1 1V24"}
          strokeWidth={1.8}
        />
      </svg>
      {/* On paper of its own: the other flag's pole may pass behind it. */}
      <span className="relative bg-card px-0.5">{children}</span>
    </span>
  );
}
const PENNANT = "M1 1.6L13 5.6L1 10.8Z";
const PENNANT_LINE = nib("M1 1.6L13 5.6L1 10.8", 1.5, 3);

function Scale({ first, last }: { first: number; last: number }) {
  const ticks = ticksTo(last);
  return (
    <div className="flex min-w-0 gap-2" aria-hidden="true">
      <span className="w-20 shrink-0" />
      <span className="relative block min-w-0 flex-1 pt-12">
        <span className="absolute inset-x-0 top-0 h-12">
          <Flag at={Math.min(1, first / last)} tall tone="ink-fill-warning">
            First coins out: {secondsText(first)}
          </Flag>
          <Flag at={1} tone="ink-fill-success">
            All done: {secondsText(last)}
          </Flag>
        </span>
        <svg
          viewBox={`0 0 ${W} 10`}
          preserveAspectRatio="none"
          className="block h-2.5 w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={`${GROUND}${ticks.map((t) => `M${x(t, last)} 2V9`).join("")}`}
            strokeWidth={1.8}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span className="relative block h-4">
          {ticks.map((t) => (
            <span
              key={t}
              className={cn(
                "absolute top-0 whitespace-nowrap font-data text-xs text-sub",
                t > 0 && "-translate-x-1/2"
              )}
              style={{ left: `${(t / last) * 100}%` }}
            >
              {t}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}

export function PennyTimeline({
  names,
  schedule,
  coins,
  batch,
}: {
  names: readonly string[];
  schedule: PennySchedule;
  coins: number;
  batch: number;
}) {
  const { spans, firstOutSeconds, allDoneSeconds } = schedule;
  const end = Math.max(1, allDoneSeconds);
  const sizes = useMemo(() => batchSizes(coins, batch), [coins, batch]);
  return (
    <div
      role="img"
      aria-label={`Timeline for batches of ${batch}: the first coins out after ${secondsText(firstOutSeconds)}, all done after ${secondsText(allDoneSeconds)}.`}
      className="min-w-0 max-w-2xl space-y-1"
    >
      {names.map((name, w) => (
        <div key={`${w}-${name}`} className="flex min-w-0 items-center gap-2">
          <span data-station-name="" className="w-20 shrink-0 truncate text-xs text-sub">
            {name}
          </span>
          <Row row={spans[w] ?? []} sizes={sizes} end={end} />
        </div>
      ))}
      <Scale first={firstOutSeconds} last={end} />
    </div>
  );
}
