/**
 * The compass rose the four key value areas are read on: a point to an area,
 * up, right, down and left, each painted from the middle out to its score. A
 * score is a distance along its point's axis: 1 reaches the tip.
 */

import { EBM_VALUE_AREAS, type EbmValueArea } from "@/lib/stores/workspace-types";
import { draftLine } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";

export type AreaScores = Partial<Record<EbmValueArea, number>>;

type At = [number, number];

/** Where a point is widest: this share of its length out, and as far to each side. */
const WAIST = 0.18;

const pt = ([x, y]: At) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`;

/** The place `along` the axis of point `i` and `aside` of it (clockwise), as shares of its length. */
function place(cx: number, cy: number, r: number, i: number, along: number, aside = 0): At {
  const a = -Math.PI / 2 + (Math.PI / 2) * i;
  const [ux, uy] = [Math.cos(a), Math.sin(a)];
  return [cx + r * (ux * along - uy * aside), cy + r * (uy * along + ux * aside)];
}

export interface RosePoint {
  tip: At;
  /** Where the score lies on the axis. */
  at: At;
  /** The whole point, tip to tip of the middle. */
  whole: string;
  /** The painted part, a half to each side of the axis; "" at zero. */
  halves: [string, string];
}

/** One point of the rose and how far it is painted. */
export function rosePoint(cx: number, cy: number, r: number, i: number, score: number): RosePoint {
  const s = Math.max(0, Math.min(1, score));
  const middle: At = [cx, cy];
  const tip = place(cx, cy, r, i, 1);
  const at = place(cx, cy, r, i, s);
  /** Half as wide as the point is at `s`. */
  const half = s <= WAIST ? s : (WAIST * (1 - s)) / (1 - WAIST);
  const side = (k: 1 | -1) => {
    if (s === 0) return "";
    const way = [middle, ...(s > WAIST ? [place(cx, cy, r, i, WAIST, WAIST * k)] : [])];
    return `M${[...way, place(cx, cy, r, i, s, half * k), at].map(pt).join("L")}Z`;
  };
  const whole = [
    middle,
    place(cx, cy, r, i, WAIST, -WAIST),
    tip,
    place(cx, cy, r, i, WAIST, WAIST),
  ];
  return { tip, at, whole: `M${whole.map(pt).join("L")}Z`, halves: [side(-1), side(1)] };
}

/** The four points, their painted part and their ink. */
export function Rose({
  cx,
  cy,
  r,
  scores,
  pen = 1.5,
}: {
  cx: number;
  cy: number;
  r: number;
  scores: AreaScores;
  /** Width of its outline. */
  pen?: number;
}) {
  return (
    <>
      {EBM_VALUE_AREAS.map((area, i) => {
        const score = scores[area];
        const point = rosePoint(cx, cy, r, i, score ?? 0);
        const [left, right] = [-WAIST, WAIST].map((aside) => place(cx, cy, r, i, WAIST, aside));
        const line = (a: At, b: At, seed: number) =>
          draftLine(a[0], a[1], b[0], b[1], { seed: seed + i * 7, bow: r * 0.012 });
        return (
          <g key={area} data-point={area} data-measured={score !== undefined}>
            <path className="ink-paint ink-fill-paper" d={point.whole} />
            <path d={point.halves[0]} fill="var(--accent)" />
            <path d={point.halves[1]} fill="var(--accent)" fillOpacity={0.62} />
            <path
              className={`ink-rule ${score === undefined ? "ink-tone-sub" : "ink-tone-ink"}`}
              d={line(left, point.tip, 2) + line(right, point.tip, 5)}
              strokeWidth={pen}
              strokeDasharray={score === undefined ? `${pen * 2.4} ${pen * 2.6}` : undefined}
            />
            {score !== undefined && (
              <path
                className="ink-rule ink-tone-ink"
                d={
                  line([cx, cy], left, 3) + line([cx, cy], right, 4) + line([cx, cy], point.tip, 6)
                }
                strokeWidth={pen * 0.7}
              />
            )}
          </g>
        );
      })}
    </>
  );
}

const SMALL = { box: 80, middle: 40, r: 34 };

/** A past review's rose, small: its scores that day, and the area picked to work on circled. */
export function ReviewRose({ scores, focus }: { scores: AreaScores; focus: EbmValueArea }) {
  const { box, middle, r } = SMALL;
  const i = EBM_VALUE_AREAS.indexOf(focus);
  const [x, y] = place(middle, middle, r, i, 0.62);
  const across = i % 2 === 1;
  return (
    <svg
      viewBox={`0 0 ${box} ${box}`}
      className="h-20 w-20 shrink-0 overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-focus={focus}
    >
      <Rose cx={middle} cy={middle} r={r} scores={scores} pen={1.4} />
      {i >= 0 && (
        <path
          className="ink-rule ink-tone-warning"
          d={ring(x, y, across ? 17 : 9.5, across ? 9.5 : 17, -2.2, 0.35)}
          strokeWidth={2.2}
        />
      )}
    </svg>
  );
}
