import type { MethodInputArt } from "@/components/prioritization/method-inputs";
import { COINS, CRATES, HOURGLASS, UMBRELLA_KEY } from "@/lib/ink/drawings/options/wsjf";
import type { InkDrawing } from "@/lib/ink/types";
import type { Values } from "@/lib/prioritization/methods";
import { toNumber } from "@/lib/prioritization/methods/fields";
import type { WsjfKey } from "@/lib/prioritization/methods/wsjf";
import type { RankedRow } from "@/lib/prioritization/rank";
import { cn } from "@/lib/utils";

/** WSJF as it is worked out: three parts end to end over a line, the job size under it. */

/** The picture of each part, wherever the part is named. */
export const WSJF_PICTURE: Readonly<Record<WsjfKey, InkDrawing>> = {
  businessValue: COINS,
  timeCriticality: HOURGLASS,
  rrOe: UMBRELLA_KEY,
  jobSize: CRATES,
};

/**
 * The seven steps fill up to the one that is picked, as a ruler would. An
 * off-scale value stands after them and fills none.
 */
export const FILLED = cn(
  "[&>:has(~[aria-checked=true]:nth-child(-n+7))]:border-accent/60",
  "[&>:has(~[aria-checked=true]:nth-child(-n+7))]:bg-accent/15",
  "[&>:has(~[aria-checked=true]:nth-child(-n+7))]:text-text",
  "[&>[aria-checked=true]]:border-text"
);

export const WSJF_ART: Readonly<Record<WsjfKey, MethodInputArt>> = {
  businessValue: { label: COINS, optionsClassName: FILLED },
  timeCriticality: { label: HOURGLASS, optionsClassName: FILLED },
  rrOe: { label: UMBRELLA_KEY, optionsClassName: FILLED },
  jobSize: { label: CRATES, optionsClassName: FILLED },
};

/** Each part in the colour of its picture. */
const PAINT: Readonly<Record<WsjfKey, string>> = {
  businessValue: "ink-fill-warning",
  timeCriticality: "ink-fill-info",
  rrOe: "ink-fill-plum",
  jobSize: "ink-fill-wood",
};

/** High contrast has no paint: there a part is its colour from the charts, which stay. */
const HC_PAINT: Readonly<Record<WsjfKey, string>> = {
  businessValue: "fill-[var(--chart-4)]",
  timeCriticality: "fill-[var(--chart-1)]",
  rrOe: "fill-[var(--chart-5)]",
  jobSize: "fill-[var(--chart-3)]",
};

const OVER = ["businessValue", "timeCriticality", "rrOe"] as const;

export interface FractionScale {
  /** What the full width stands for: the largest cost of delay, or job size, in the list. */
  top: number;
  /** A row waits for a part, so the end of the width is kept for its dashed box. */
  open: boolean;
}

const read = (values: Values, key: WsjfKey): number | undefined => {
  const n = toNumber(values[key]);
  return n === undefined ? undefined : Math.max(0, n);
};

const scales = new WeakMap<readonly RankedRow[], FractionScale>();

/** One scale for the whole list, worked out once. */
export function fractionScale(rows: readonly RankedRow[]): FractionScale {
  let scale = scales.get(rows);
  if (!scale) {
    scale = { top: 0, open: false };
    for (const { values } of rows) {
      const over = OVER.map((k) => read(values, k));
      const size = read(values, "jobSize");
      const cost = over.reduce<number>((n, v) => n + (v ?? 0), 0);
      scale.top = Math.max(scale.top, cost, size ?? 0);
      if (size === undefined || over.includes(undefined)) scale.open = true;
    }
    scales.set(rows, scale);
  }
  return scale;
}

/** The dashed box that stands for a part without a value, and the gap before it, in percent. */
export const WAITING = 6;
const GAP = 1;

export interface FractionPiece {
  key: WsjfKey;
  /** From the left, in percent of the width. */
  x: number;
  width: number;
}

export interface Fraction {
  over: FractionPiece[];
  under: FractionPiece | null;
  /** Where the dashed box starts, for a line with a part that has no value. */
  overWaits: number | null;
  underWaits: number | null;
}

/** Where a row's parts stand on the list's scale. */
export function fractionOf(values: Values, { top, open }: FractionScale): Fraction {
  const unit = top > 0 ? (open ? 100 - WAITING - GAP : 100) / top : 0;
  const over: FractionPiece[] = [];
  let x = 0;
  let waits = false;
  for (const key of OVER) {
    const n = read(values, key);
    if (n === undefined) waits = true;
    else if (n > 0) {
      over.push({ key, x, width: n * unit });
      x += n * unit;
    }
  }
  const size = read(values, "jobSize");
  return {
    over,
    under: size ? { key: "jobSize", x: 0, width: size * unit } : null,
    overWaits: waits ? x + (x > 0 ? GAP : 0) : null,
    underWaits: size === undefined ? 0 : null,
  };
}

const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

/** The two lines' tops, their height, and the line everything above is divided at. */
const LINE = { over: 1, under: 18, height: 10, rule: 14.5 };

function Pieces({
  pieces,
  waits,
  y,
}: {
  pieces: FractionPiece[];
  waits: number | null;
  y: number;
}) {
  return (
    <>
      {pieces.map((p) => (
        <g key={p.key} data-part={p.key}>
          {[cn("ink-paint", PAINT[p.key]), cn("hidden [.hc_&]:inline", HC_PAINT[p.key])].map(
            (c) => (
              <rect
                key={c}
                className={c}
                x={pct(p.x)}
                y={y}
                width={pct(p.width)}
                height={LINE.height}
              />
            )
          )}
          <rect
            className="ink-rule ink-tone-ink"
            x={pct(p.x)}
            y={y}
            width={pct(p.width)}
            height={LINE.height}
            strokeWidth={1.5}
          />
        </g>
      ))}
      {waits !== null && (
        <rect
          data-part="waiting"
          className="ink-rule ink-tone-sub"
          x={pct(waits)}
          y={y}
          width={pct(WAITING)}
          height={LINE.height}
          strokeWidth={1.3}
          strokeDasharray="3 2.6"
        />
      )}
    </>
  );
}

/**
 * A row's fraction on the list's scale: a long line over a short one wins.
 * The words over it say every number, so it is a picture only.
 */
export function WsjfFraction({ ranked, rows }: { ranked: RankedRow; rows: readonly RankedRow[] }) {
  const f = fractionOf(ranked.values, fractionScale(rows));
  // Never shorter than a dashed box, so a row of zeros is still a fraction.
  const end = Math.max(
    WAITING,
    ...f.over.map((p) => p.x + p.width),
    f.under?.width ?? 0,
    (f.overWaits ?? 0) + (f.overWaits === null ? 0 : WAITING)
  );
  return (
    <svg
      className="block h-[1.875rem] w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-fraction=""
    >
      <Pieces pieces={f.over} waits={f.overWaits} y={LINE.over} />
      <line
        className="ink-rule ink-tone-ink"
        x1="0%"
        x2={pct(end)}
        y1={LINE.rule}
        y2={LINE.rule}
        strokeWidth={2.2}
      />
      <Pieces pieces={f.under ? [f.under] : []} waits={f.underWaits} y={LINE.under} />
    </svg>
  );
}

/** Which colour of the fraction a part's word goes with. */
export function PartSwatch({ part }: { part: WsjfKey }) {
  return (
    <svg
      viewBox="0 0 10 10"
      className="h-2.5 w-2.5 shrink-0 self-center"
      aria-hidden="true"
      focusable="false"
    >
      <rect className={cn("ink-paint", PAINT[part])} x="1" y="1" width="8" height="8" />
      <rect
        className={cn("hidden [.hc_&]:inline", HC_PAINT[part])}
        x="1"
        y="1"
        width="8"
        height="8"
      />
      <rect className="ink-rule ink-tone-ink" x="1" y="1" width="8" height="8" strokeWidth={1.3} />
    </svg>
  );
}
