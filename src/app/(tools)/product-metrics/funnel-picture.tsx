/**
 * The AARRR funnel, drawn: one band a stage, as wide as its share of everyone
 * acquired, with the funnel's walls running from each to the next. After
 * Retention it forks, since Referral and Revenue are both taken from the people
 * who came back. Each stage draws its own piece at the height its words need, so
 * the pieces join into one funnel at any width.
 *
 * Decorative: the counts and shares stand beside it, and the figure has them as a
 * table.
 */

import { nib } from "@/lib/ink/draft";
import type { FunnelView } from "@/lib/product-metrics/model";
import type { AarrrStage } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

export interface FunnelBand {
  stage: AarrrStage;
  /** Its share of everyone acquired in hundredths of the drawing's width; null when not read. */
  width: number | null;
  /** The middle of the band, in the same hundredths. */
  centre: number;
}

/** A stage somebody reached is never too thin to see. */
const HAIR = 0.6;
/** A band narrower than this goes without its ink edge, which would cover its colour. */
const EDGED = 4;
/** The least the two spouts stand from the middle, so that two thin ones read as two. */
const FORK = 11;
/** Kept free between the two spouts. */
const FORK_GAP = 4;

/**
 * Where each stage's band stands. The last two go left and right of the middle
 * when both fit there at their true widths, and stay in the middle when not.
 */
export function funnelBands(stages: FunnelView["stages"]): FunnelBand[] {
  const acquired = stages[0]?.count ?? null;
  const widths = stages.map(({ count }) =>
    acquired !== null && acquired > 0 && count !== null
      ? Math.max(0, Math.min(100, (count / acquired) * 100))
      : null
  );
  const wide = (stage: AarrrStage) => widths[stages.findIndex((s) => s.stage === stage)] ?? 0;
  const [referral, revenue] = [wide("referral"), wide("revenue")];
  const apart = Math.max(FORK, (referral + revenue) / 4 + FORK_GAP / 2);
  const fits = apart + Math.max(referral, revenue) / 2 <= 50;
  return stages.map((s, i) => ({
    stage: s.stage,
    width: widths[i],
    centre:
      !fits || (s.stage !== "referral" && s.stage !== "revenue")
        ? 50
        : s.stage === "referral"
          ? 50 - apart
          : 50 + apart,
  }));
}

/** A stretch of the funnel from one level to the next: left and right edge, above and below. */
type Wall = [l1: number, r1: number, l2: number, r2: number];

const edges = (b: FunnelBand, width: number): [number, number] => [
  b.centre - width / 2,
  b.centre + width / 2,
];

/** The walls below band `i`, and whether what they lead from or to has no count (then dashed). */
function wallsBelow(bands: readonly FunnelBand[], i: number): { walls: Wall[]; open: boolean } {
  const [band, next, last] = [bands[i], bands[i + 1], bands[i + 2]];
  if (!band || !next) return { walls: [], open: false };
  // A stage without a count is taken to be as wide as the last one that has one.
  const known = (k: number): number => {
    for (let j = k; j >= 0; j--) if (bands[j].width !== null) return bands[j].width as number;
    return 0;
  };
  const from = known(i);
  if (band.stage !== "retention") {
    if (band.stage === "referral") return { walls: [], open: false };
    return {
      walls: [[...edges(band, from), ...edges(next, known(i + 1))]],
      open: band.width === null || next.width === null,
    };
  }
  if (next.centre === band.centre || !last) {
    return {
      walls: [[...edges(band, from), ...edges(next, next.width ?? 0)]],
      open: band.width === null || next.width === null,
    };
  }
  const [l, r] = edges(band, from);
  return {
    walls: [
      [l, band.centre, ...edges(next, next.width ?? 0)],
      [band.centre, r, ...edges(last, last.width ?? 0)],
    ],
    open: band.width === null || next.width === null || last.width === null,
  };
}

const DROP = "M7 1.6Q12 8.2 11.4 11.4Q10.4 15.4 6.8 15.2Q3 14.8 2.6 11.2Q2.4 8 7 1.6Z";
const DROP_LINE = nib(DROP, 1.7, 4);

/** What runs out where the funnel leaks most. */
function Drips({ at }: { at: number }) {
  return (
    <span
      className="absolute top-3.5 h-10 w-7"
      style={{ left: `min(calc(${at}% + 0.125rem), calc(100% - 1.5rem))` }}
      data-drips=""
    >
      {["left-0 top-0 h-4 w-3.5", "left-3 top-2.5 h-3.5 w-3", "left-1 top-5 h-3.5 w-3"].map(
        (place) => (
          <svg key={place} viewBox="0 0 14 17" className={cn("absolute", place)} focusable="false">
            <path className="ink-paint ink-fill-paper" d={DROP} />
            <path d={DROP} fill="var(--warning)" />
            <path className="ink-fill-ink" d={DROP_LINE} />
          </svg>
        )
      )}
    </span>
  );
}

const MOUTH =
  "M0.6 10C1 3.6 30 1 50 1C72 1 99.4 4 99.4 10C99.2 16.4 70 19 50 19C28 19 0.8 16 0.6 10Z";

/** One stage's piece of the funnel: its band and the walls down to the next stage's. */
export function FunnelPiece({
  bands,
  index,
  leaks,
}: {
  bands: readonly FunnelBand[];
  index: number;
  /** The leakiest stage. */
  leaks: boolean;
}) {
  const band = bands[index];
  const { walls, open } = wallsBelow(bands, index);
  // Revenue's spout runs past Referral's row on its way down.
  const past = band.stage === "referral" && band.centre !== 50 ? bands[index + 1] : undefined;
  const passing = past ? edges(past, past.width ?? 0) : null;
  const mouth = band.stage === "acquisition" && band.width !== null;
  const [left, right] = edges(band, band.width ? Math.max(HAIR, band.width) : 0);
  return (
    <div
      className={cn("pointer-events-none relative h-full min-h-[4.5rem]", mouth && "pt-2.5")}
      aria-hidden="true"
      data-funnel={band.stage}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={cn(
          "absolute inset-x-0 bottom-0 w-full overflow-visible",
          // The walls start where the band ends.
          passing ? "top-0 h-full" : mouth ? "top-[1.875rem]" : "top-5",
          !passing && (mouth ? "h-[calc(100%-1.875rem)]" : "h-[calc(100%-1.25rem)]")
        )}
        focusable="false"
      >
        {[...walls, ...(passing ? [[...passing, ...passing] as Wall] : [])].map(
          ([l1, r1, l2, r2], k) => (
            <g key={k}>
              <path
                className="ink-paint"
                d={`M${l1} 0L${r1} 0L${r2} 100L${l2} 100Z`}
                style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.3 }}
              />
              <path
                className="ink-rule ink-tone-ink"
                d={`M${l1} 0L${l2} 100M${r1} 0L${r2} 100`}
                strokeWidth={1.75}
                strokeDasharray={open ? "3 5" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        )}
      </svg>
      {band.width === null ? (
        <span
          className="absolute top-2 w-8 -translate-x-1/2 border-t-2 border-dashed border-sub"
          style={{ left: `${band.centre}%` }}
        />
      ) : (
        <svg
          viewBox="0 0 100 20"
          preserveAspectRatio="none"
          className="relative block h-5 w-full overflow-visible"
          focusable="false"
        >
          <rect
            data-band={band.stage}
            x={left}
            width={right - left}
            height={20}
            fill={leaks ? "var(--warning)" : "var(--accent)"}
          />
          {right - left >= EDGED && (
            <path
              className="ink-rule ink-tone-ink"
              d={`M${left} 0H${right}V20H${left}Z`}
              strokeWidth={1.75}
              vectorEffect="non-scaling-stroke"
              data-edge=""
            />
          )}
        </svg>
      )}
      {mouth && (
        <svg
          viewBox="0 0 100 20"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 h-5 w-full overflow-visible"
          focusable="false"
        >
          <path className="ink-paint ink-fill-paper" d={MOUTH} />
          <path
            className="ink-rule ink-tone-ink"
            d={MOUTH}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {leaks && <Drips at={right} />}
    </div>
  );
}
