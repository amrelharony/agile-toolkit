import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import {
  BOTH_LEVEL,
  DETECTION,
  EXTERNAL_FAILURE,
  EXTERNAL_HEAVIER,
  INTERNAL_FAILURE,
  INTERNAL_HEAVIER,
  PREVENTION,
  PURSE,
} from "@/lib/ink/drawings/options/quality-cost";
import { nib } from "@/lib/ink/draft";
import type { InkDrawing } from "@/lib/ink/types";
import { outlined, unpainted } from "@/lib/ink/unpainted";
import { FAILURE_SHARE_HIGH, isHighShare, type CostCategory } from "@/lib/quality/cost";

/** One picture a category, wherever it is spoken of. */
export const CATEGORY_ART: Record<CostCategory, InkDrawing> = {
  prevention: PREVENTION,
  detection: DETECTION,
  internalFailure: INTERNAL_FAILURE,
  externalFailure: EXTERNAL_FAILURE,
};

const FIGURES = { total: PURSE, conformance: PREVENTION, nonConformance: EXTERNAL_FAILURE };
type Figure = keyof typeof FIGURES;
const both = (of: (d: InkDrawing) => InkDrawing) =>
  Object.fromEntries(Object.entries(FIGURES).map(([k, drawing]) => [k, of(drawing)])) as Record<
    Figure,
    InkDrawing
  >;
const NOTHING = both(unpainted);
const NOT_ENTERED = both(outlined);

/** A tile's picture: no paint at $0, and in pencil where nothing was entered. */
export const figureArt = (figure: Figure, amount: number | null): InkDrawing =>
  (amount === null ? NOT_ENTERED : amount === 0 ? NOTHING : FIGURES)[figure];

const UNWEIGHED = outlined(BOTH_LEVEL);
/** The scales, down on the side that costs more. */
export function scalesArt(externalToInternal: number | null): InkDrawing {
  if (externalToInternal === null) return UNWEIGHED;
  if (externalToInternal === 1) return BOTH_LEVEL;
  return externalToInternal > 1 ? EXTERNAL_HEAVIER : INTERNAL_HEAVIER;
}

/** A quarter's failure share as a short tube with the 30% mark on it; the number is beside it. */
export const ShareMeter = ({ share }: { share: number }) => (
  <Meter
    small
    value={share * 100}
    flag={FAILURE_SHARE_HIGH * 100}
    flagColor="var(--danger)"
    fill={isHighShare(share) ? "bg-danger" : "bg-accent"}
    className="w-16 shrink-0"
  />
);

const COIN = 11;
const THICK = 4;
const HIGH = 46;

/** A pile of `n` coins standing at `x`: its paint, its outline, and the rims between them. */
function pile(x: number, n: number, seed: number) {
  const top = HIGH - 3 - n * THICK;
  const foot = HIGH - 3;
  const right = x + COIN;
  const mid = x + COIN / 2;
  const body = `M${x} ${top}Q${x} ${top - 2.6} ${mid} ${top - 2.6}Q${right} ${top - 2.6} ${right} ${top}L${right} ${foot}Q${right} ${foot + 2.4} ${mid} ${foot + 2.4}Q${x} ${foot + 2.4} ${x} ${foot}Z`;
  const rim = (y: number) =>
    `M${x} ${y}Q${x} ${y + 2.4} ${mid} ${y + 2.4}Q${right} ${y + 2.4} ${right} ${y}`;
  return {
    fill: body,
    line: nib(body + rim(top), 1.4, seed),
    rims: Array.from({ length: n - 1 }, (_, i) => rim(top + (i + 1) * THICK)).join(""),
  };
}

/** As many coins as dollars: one, a pile of ten, and ten piles with the last one coming down. */
const COINS = [[1], [10], [10, 10, 10, 10, 10, 10, 10, 10, 10, 7, 2, 1]].map((piles) => ({
  count: piles.reduce((a, b) => a + b, 0),
  width: piles.length * (COIN + 1) + 2,
  piles: piles.map((n, i) => pile(1.5 + i * (COIN + 1), n, i + n)),
}));

const STEPS = [
  { art: PREVENTION, price: "$1", when: "to prevent" },
  { art: INTERNAL_FAILURE, price: "$10", when: "to fix in-house" },
  { art: EXTERNAL_FAILURE, price: "$100", when: "in the field" },
];

/** The 1-10-100 rule in coins, over the paragraph that tells it and in its words. */
export function RuleOfTen({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true" data-rule-of-ten>
      <div className="flex flex-col gap-3 text-text @2xl:flex-row @2xl:items-end @2xl:justify-between">
        {STEPS.map((step, i) => {
          const { count, width, piles } = COINS[i];
          return (
            <div key={step.price} className="contents">
              {i > 0 && (
                <svg
                  viewBox="0 0 40 20"
                  className="mb-3 hidden h-5 w-10 shrink-0 @2xl:block"
                  focusable="false"
                >
                  <InkArrow from={[3, 11]} to={[37, 10]} seed={i} />
                </svg>
              )}
              <div className="flex items-end gap-2.5">
                <InkArt drawing={step.art} still rich prints className="h-12 w-12 shrink-0" />
                <svg
                  width={width}
                  height={HIGH}
                  viewBox={`0 0 ${width} ${HIGH}`}
                  className="shrink-0"
                  focusable="false"
                  data-coins={count}
                >
                  {piles.map((p, at) => (
                    <g key={at}>
                      <path className="ink-paint ink-fill-warning" d={p.fill} />
                      <path className="ink-rule ink-tone-ink" strokeWidth={0.9} d={p.rims} />
                      <path className="ink-fill-ink" d={p.line} />
                    </g>
                  ))}
                </svg>
                <span className="leading-tight">
                  <span className="block font-data text-base font-semibold">{step.price}</span>
                  <span className="text-sub">{step.when}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
