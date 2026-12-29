import { nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";

/**
 * Numbered pins for a plane. A pin's point stands on the item's exact average
 * and its head beside it, so items that landed on the same spot still show one
 * number each: the heads turn aside, the points never move.
 */

/** A head's radius, and how far its middle stands from the point, in pixels. */
const HEAD = 13;
const STEMS = [23, 42, 61];
/** Straight up first, then to either side, down last. */
const TURNS = [0, 40, -40, 80, -80, 120, -120, 160, -160];
/** The plane on a narrow phone: a wider one only leaves more room between points. */
const PLANE = 230;

export interface PinTurn {
  /** Degrees from straight up, clockwise. */
  turn: number;
  /** From the point to the middle of the head, in pixels. */
  stem: number;
}

/** Where each pin's head goes, for points at `x` and `y` percent of the plane from its bottom left. */
export function pinTurns(spots: readonly { x: number; y: number }[]): PinTurn[] {
  const points = spots.map((s) => [(s.x / 100) * PLANE, (1 - s.y / 100) * PLANE] as const);
  const heads: [number, number][] = [];
  const clear = (x: number, y: number, others: readonly (readonly [number, number])[], d: number) =>
    others.every(([ox, oy]) => Math.hypot(ox - x, oy - y) >= d);
  const inside = (v: number) => v >= HEAD - 2 && v <= PLANE - HEAD + 2;

  return points.map(([px, py]) => {
    let first: PinTurn | null = null;
    for (const stem of STEMS) {
      for (const turn of TURNS) {
        const a = (turn * Math.PI) / 180;
        const x = px + Math.sin(a) * stem;
        const y = py - Math.cos(a) * stem;
        if (!inside(x) || !inside(y) || !clear(x, y, heads, HEAD * 2 + 1)) continue;
        first ??= { turn, stem };
        // Best of all, a head that covers nobody's point either.
        if (!clear(x, y, points, HEAD + 3)) continue;
        heads.push([x, y]);
        return { turn, stem };
      }
    }
    const pick = first ?? { turn: 0, stem: STEMS[0] };
    const a = (pick.turn * Math.PI) / 180;
    heads.push([px + Math.sin(a) * pick.stem, py - Math.cos(a) * pick.stem]);
    return pick;
  });
}

/** The outline of a pin standing on (0, 0) with its head `stem` above. */
function pinPath(stem: number): string {
  // Where the straight sides touch the round head.
  const t = Math.acos(HEAD / stem);
  const x = Math.sin(t) * HEAD;
  const y = r1(-stem + Math.cos(t) * HEAD);
  return `M0 0L${r1(-x)} ${y}A${HEAD} ${HEAD} 0 1 1 ${r1(x)} ${y}Z`;
}

const SHAPES = new Map(
  STEMS.map((stem, i) => {
    const d = pinPath(stem);
    return [stem, { d, line: nib(d, 2, i + 3) }];
  })
);

/** One numbered pin, its point on `x` and `y` percent of the positioned box it is in. */
export function PlanePin({
  n,
  x,
  y,
  turn,
  stem,
}: PinTurn & {
  n: number;
  /** From the left. */
  x: number;
  /** From the bottom. */
  y: number;
}) {
  const a = (turn * Math.PI) / 180;
  const shape = SHAPES.get(stem)!;
  return (
    <span
      className="pointer-events-none absolute h-0 w-0"
      style={{ left: `${x}%`, bottom: `${y}%` }}
      aria-hidden="true"
      data-plane-pin={n}
    >
      {/* One pixel, drawn past its own edges: a bigger box would widen a phone's page. */}
      <svg viewBox="0 0 1 1" className="absolute h-px w-px overflow-visible" focusable="false">
        <g transform={`rotate(${turn})`}>
          <path className="ink-paint ink-fill-paper" d={shape.d} />
          <path
            className="ink-tint"
            d={shape.d}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-fill-ink" d={shape.line} />
        </g>
        <circle className="ink-fill-ink" r={2.4} />
      </svg>
      <span
        className="absolute -translate-x-1/2 -translate-y-1/2 font-data text-xs font-semibold text-text"
        style={{ left: `${r1(Math.sin(a) * stem)}px`, top: `${r1(-Math.cos(a) * stem)}px` }}
      >
        {n}
      </span>
    </span>
  );
}
