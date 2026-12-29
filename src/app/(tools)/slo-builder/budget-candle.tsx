/**
 * An SLO's error budget as a candle. The wax is what is left of it, exactly:
 * dashes show how tall it stood. It burns while errors are being logged, with a
 * tall flame from 1× on; at the end there is a puddle, and smoke. A target that
 * allows no errors never had a candle. Decorative: the card's figures say it all.
 */

import { memo } from "react";
import { draftLine, nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** Where the wax stands, how tall a whole candle is, and its two sides. */
const FOOT = 48;
const WHOLE = 34;
const [L, R] = [16, 34];
const MIDDLE = (L + R) / 2;

const DISH = "M4.6 47.4Q25 49.6 45.4 47.2Q43.6 54.8 33 55.2L17 55.4Q6.4 54.8 4.6 47.4Z";
const DISH_LINE = nib(DISH, 2.2, 3);
const HANDLE = nib(ring(48.4, 46.6, 4, 3.8, 2.6, -1), 2.4, 5);
const PUDDLE =
  "M8.4 48.4Q10 44.8 15.4 45.4Q19 42.6 24 43.8Q31 42.4 35 45.2Q41.6 44.8 42 48.2L41 51.6Q38.6 52.4 38.4 49.4L15.6 49.6Q15.2 54.6 12.6 54Q11.2 52.4 11.4 49.6Z";
const SMOKE = [
  "M22.6 39Q18.8 35.2 22.4 31Q26 27.2 22.6 23",
  "M28.4 36.4Q26 33.6 28.4 30.6Q30.6 28 28.8 25.4",
].map((d, i) => nib(d, 1.8, i + 7));

const flame = (top: number, tall: boolean) => {
  const [h, w] = tall ? [12.4, 4.4] : [8.6, 3.2];
  const y = top - 2;
  return `M${MIDDLE} ${y}Q${MIDDLE - w * 1.5} ${y - 1} ${MIDDLE - w} ${y - h * 0.42}Q${MIDDLE - w * 0.6} ${y - h * 0.7} ${MIDDLE + 0.6} ${y - h}Q${MIDDLE + w * 0.9} ${y - h * 0.6} ${MIDDLE + w} ${y - h * 0.38}Q${MIDDLE + w * 1.3} ${y - 0.8} ${MIDDLE} ${y}Z`;
};

/** Drawn again only when its own numbers change: the page renders on every key typed in its forms. */
export const BudgetCandle = memo(function BudgetCandle({
  left,
  rate,
  burned,
  none,
  className,
}: {
  /** What is left of the budget, 0 to 100. */
  left: number;
  /** The recent burn rate; null without a budget. */
  rate: number | null;
  burned: boolean;
  /** The target allows no errors, so there is nothing to burn. */
  none: boolean;
  className?: string;
}) {
  const share = burned || none ? 0 : Math.max(0, Math.min(1, left / 100));
  const top = Math.round((FOOT - share * WHOLE) * 100) / 100;
  const gone = FOOT - WHOLE;
  const wax = `M${L} ${FOOT}L${L} ${top}L${R} ${top}L${R} ${FOOT}Z`;
  const burning = share > 0 && rate !== null && rate > 0;
  const fire = flame(top, (rate ?? 0) >= 1);
  return (
    <svg
      viewBox="0 0 54 58"
      className={cn("pointer-events-none h-16 w-auto shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-candle={none ? "none" : burned ? "out" : Math.round(share * 100)}
    >
      <path className="ink-shade" d={DISH} transform="translate(1.6 1.6)" />
      <path className="ink-paint ink-fill-wood" d={DISH} />
      <path className="ink-fill-ink" d={DISH_LINE} />
      <path className="ink-fill-ink" d={HANDLE} />
      {share < 0.97 && (
        <path
          d={`M${L} ${top - 1}V${gone}H${R}V${top - 1}`}
          fill="none"
          stroke="var(--sub)"
          strokeWidth={1.3}
          strokeDasharray="3 2.6"
        />
      )}
      {burned ? (
        <>
          <path className="ink-paint ink-fill-paper" d={PUDDLE} />
          <path
            className="ink-paint"
            d={PUDDLE}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-fill-ink" d={nib(PUDDLE, 1.8, 4)} />
          {SMOKE.map((d) => (
            <path key={d} className="ink-fill-sub" d={d} />
          ))}
        </>
      ) : (
        share > 0 && (
          <>
            <path className="ink-paint ink-fill-paper" d={wax} />
            <path
              className="ink-paint"
              d={wax}
              style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
            />
            {[
              [L, FOOT, L, top],
              [R, FOOT, R, top],
              [L - 0.6, top, R + 0.6, top],
              [L, FOOT, R, FOOT],
            ].map(([x1, y1, x2, y2], i) => (
              <path
                key={i}
                className="ink-fill-ink"
                d={nib(draftLine(x1, y1, x2, y2, { seed: i + 2, bow: 0.5 }), 2.2, i + 2)}
              />
            ))}
            {share > 0.4 && (
              <path
                className="ink-fill-ink"
                d={nib(
                  `M${L + 5} ${top + 1}L${L + 5.2} ${top + 6}Q${L + 7} ${top + 9} ${L + 8.4} ${top + 5.6}L${L + 8.6} ${top + 1}`,
                  1.6,
                  6
                )}
              />
            )}
            <path
              className="ink-fill-ink"
              d={nib(`M${MIDDLE} ${top}L${MIDDLE + 0.3} ${top - 4.4}`, 2, 5)}
            />
            {burning && (
              <>
                <path className="ink-paint ink-fill-paper" d={fire} />
                <path className="ink-paint ink-fill-warning" d={fire} />
                <path className="ink-fill-ink" d={nib(fire, 1.6, 8)} />
              </>
            )}
          </>
        )
      )}
    </svg>
  );
});
