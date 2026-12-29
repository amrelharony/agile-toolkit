import { FistOfFive, type Fingers } from "@/components/ink/hand-sign";
import { InkCircle } from "@/components/ink/ink-circle";
import { draftLine } from "@/lib/ink/draft";
import { Crowd, crowdUnit } from "./crowd";

/** The most heads that stand at one point; past that a head stands for several people. */
const HEADS_MAX = 10;

const ACROSS = `${draftLine(6, 8, 994, 8, { seed: 3, bow: 2 })}M4 1V15M996 1V15`;
const DOWN = `${draftLine(8, 6, 8, 994, { seed: 5, bow: 2 })}M1 4H15M1 996H15`;

/**
 * The line a team spreads out on: five points from one end to the other, each with
 * the hand that votes for it, and the people counted there standing on it. Upright
 * where there is no width for that. The room for the people is kept from the start, so nothing moves as
 * they come in.
 */
export function SpectrumLine({
  points,
  totals,
}: {
  points: readonly string[];
  /** People at each point, or null before anyone is counted. */
  totals: readonly number[] | null;
}) {
  const unit = crowdUnit(Math.max(0, ...(totals ?? [])), HEADS_MAX);
  return (
    <div className="@container space-y-1">
      <div className="relative">
        <svg
          viewBox="0 0 1000 16"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-[3%] top-14 hidden h-4 w-[94%] @xl:block"
          aria-hidden="true"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={ACROSS}
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <svg
          viewBox="0 0 16 1000"
          preserveAspectRatio="none"
          className="pointer-events-none absolute left-2 top-0 h-full w-4 @xl:hidden"
          aria-hidden="true"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={DOWN}
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <ol
          className="relative flex flex-col gap-1 py-2 @xl:grid @xl:grid-cols-5 @xl:gap-2 @xl:py-0"
          aria-label="From one end to the other"
        >
          {points.map((p, i) => (
            <li
              key={p}
              className="flex min-w-0 items-center gap-2 text-sm text-text @xl:flex-col @xl:gap-1 @xl:text-center"
            >
              <span
                className="order-last flex w-[5.625rem] shrink-0 flex-wrap gap-0.5 @xl:order-first @xl:h-11 @xl:w-[6.75rem] @xl:flex-wrap-reverse @xl:content-start @xl:justify-center"
                aria-hidden="true"
              >
                <Crowd
                  shape="head"
                  count={totals?.[i] ?? 0}
                  unit={unit}
                  tone="accent3"
                  itemClassName="h-4 w-4 @xl:h-5 @xl:w-5"
                />
              </span>
              <InkCircle seed={i + 2} decorative className="h-8 w-8">
                {totals && <span className="font-data text-xs">{totals[i]}</span>}
              </InkCircle>
              <FistOfFive fingers={(i + 1) as Fingers} className="h-9 w-9 @xl:h-11 @xl:w-11" />
              <span className="min-w-0 flex-1 break-words @xl:w-full">
                <span className="font-data text-sub">{i + 1}.</span> {p}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="min-h-4 text-xs text-sub" aria-hidden="true">
        {unit > 1 && `1 head = ${unit}`}
      </p>
    </div>
  );
}
