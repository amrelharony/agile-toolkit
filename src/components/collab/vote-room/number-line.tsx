import { PoleFlag } from "@/components/ink/ruler";
import {
  numberAmount,
  numberBucketRange,
  type NumberSheet,
  type RevealedNumber,
} from "@/lib/realtime/vote-room/number";
import { cn } from "@/lib/utils";

type Range = Pick<NumberSheet, "min" | "max" | "decimals">;

/** Every answer the range allows takes the same width of the line. */
const widthOf = (s: Range) => 1 / 10 ** s.decimals;
const lengthOf = (s: Range) => s.max - s.min + widthOf(s);

/** Where `v` stands on the line, 0 to 1; null when it isn't on it. */
export function numberPlace(v: number, s: Range): number | null {
  if (!Number.isFinite(v) || v < s.min || v > s.max) return null;
  return (v - s.min + widthOf(s) / 2) / lengthOf(s);
}

/** What a bucket covers of the line, from its first answer to its last: [start, end], 0 to 1. */
export function bucketSpan(range: readonly [number, number], s: Range): [number, number] {
  return [
    (range[0] - s.min) / lengthOf(s),
    Math.min(1, (range[1] - s.min + widthOf(s)) / lengthOf(s)),
  ];
}

/** The line on the narrowest phone, and a letter of its numbers, in pixels. */
const PHONE_LINE = 280;
const LETTER = 7;

/** Round numbers to letter the line with, as many as a phone has room for. */
export function numberTicks(s: Range): number[] {
  // Counted in the smallest step an answer can take, so no fractions creep in.
  const per = 10 ** s.decimals;
  const lo = Math.round(s.min * per);
  const hi = Math.round(s.max * per);
  const letters = Math.max(numberAmount(s.min, "").length, numberAmount(s.max, "").length);
  const room = Math.max(1, Math.floor(PHONE_LINE / (letters * LETTER + 12)));
  let step = 1;
  for (let i = 0; (hi - lo) / step > room; i++) step *= i % 3 === 1 ? 2.5 : 2;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  // The ends themselves, where the next number leaves them room.
  if (ticks.length === 0 || ticks[0] - lo > step * 0.75) ticks.unshift(lo);
  if (hi - ticks[ticks.length - 1] > step * 0.75) ticks.push(hi);
  return ticks.map((v) => v / per);
}

const pct = (share: number) => `${share * 100}%`;

const ARROW = "M7 0.6Q9.6 5.4 13 9.2Q7 7.4 1 9.4Q4.6 5.2 7 0.6Z";

/** The marks under the line, small, for the figures that name them. */
export function LineKey({ mark }: { mark: "median" | "middle" }) {
  return (
    <svg
      viewBox="0 0 14 10"
      className="pointer-events-none h-2.5 w-3.5 shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      {mark === "median" ? (
        <path className="ink-fill-ink" d={ARROW} />
      ) : (
        <path
          className="ink-rule ink-tone-ink"
          d="M1.2 1.4Q1 8 3 8.2L11.4 8Q13 7.8 12.8 1.2"
          strokeWidth={2}
        />
      )}
    </svg>
  );
}

/**
 * A number round on one ruled line, from the lowest answer the round takes to
 * the highest: a bar for the people in each tenth, a bracket under the middle
 * half, an arrow at the median, and a flag at the real answer once there is one.
 * With the spread kept back it is the line and the median alone. Each tenth keeps
 * its words for a screen reader; the line's own numbers repeat the page's.
 */
export function NumberLine({
  sheet,
  revealed,
  realAnswer,
}: {
  sheet: NumberSheet;
  revealed: RevealedNumber;
  /** Drawn only where it lies on the line. */
  realAnswer?: number | null;
}) {
  const { spread, median } = revealed;
  const amount = (n: number) => numberAmount(n, sheet.unit, sheet.decimals + 2);
  const buckets = spread
    ? spread.histogram.flatMap((count, k) => {
        const range = numberBucketRange(k, sheet);
        return range ? [{ count, range, span: bucketSpan(range, sheet) }] : [];
      })
    : [];
  const top = Math.max(1, ...buckets.map((b) => b.count));
  const at = numberPlace(median, sheet);
  const q1 = spread ? numberPlace(spread.q1, sheet) : null;
  const q3 = spread ? numberPlace(spread.q3, sheet) : null;
  const real = realAnswer == null ? null : numberPlace(realAnswer, sheet);
  const ticks = numberTicks(sheet).map((v) => ({
    v,
    at: numberPlace(v, sheet) ?? 0,
    text: numberAmount(v, ""),
  }));

  return (
    <div
      className={cn("px-2 [print-color-adjust:exact]", real !== null && spread && "pt-5")}
      data-number-line=""
    >
      {spread && (
        <div className="relative isolate h-24">
          {real !== null && (
            <span
              className="pointer-events-none absolute bottom-0 z-[1] h-[calc(100%+1rem)] w-1 border-x border-card bg-text"
              style={{ left: `calc(${pct(real)} - 2px)` }}
              aria-hidden="true"
              data-real-answer=""
            >
              <PoleFlag color="var(--warning)" className="absolute -left-[1.5px] -top-1" />
            </span>
          )}
          <ul className="absolute inset-x-0 bottom-0 top-4">
            {buckets.map((b) => (
              <li
                key={b.range[0]}
                className="absolute bottom-0 px-px text-xs"
                style={{
                  left: pct(b.span[0]),
                  width: pct(b.span[1] - b.span[0]),
                  height: pct(b.count / top),
                }}
              >
                <span className="sr-only">
                  {b.range[0] === b.range[1]
                    ? amount(b.range[0])
                    : `${amount(b.range[0])}–${amount(b.range[1])}`}
                </span>{" "}
                <span
                  className={
                    b.count > 0
                      ? "absolute inset-x-0 bottom-full z-[2] mx-auto w-fit bg-card px-0.5 font-data text-text"
                      : "sr-only"
                  }
                >
                  {b.count}
                </span>
                {b.count > 0 && <span className="block h-full rounded-t-[3px] bg-accent" />}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="pointer-events-none relative h-11 text-xs text-sub" aria-hidden="true">
        <svg
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 h-2 w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d="M0 1.4C30 0.6 68 2.1 100 1.4"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          {ticks.map((t) => (
            <path
              key={t.v}
              className="ink-rule ink-tone-ink"
              d={`M${(t.at * 100).toFixed(2)} 1.4V9.4`}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {q1 !== null && q3 !== null && q3 > q1 && (
          <span
            className="absolute top-3 h-3 rounded-b-[4px] border-2 border-t-0 border-text"
            style={{ left: `calc(${pct(q1)} - 1px)`, width: `calc(${pct(q3 - q1)} + 2px)` }}
            data-middle-half=""
          />
        )}
        {at !== null && (
          <svg
            viewBox="0 0 14 10"
            className="absolute top-[11px] h-2.5 w-3.5"
            style={{ left: `calc(${pct(at)} - 7px)` }}
            focusable="false"
            data-median=""
          >
            <path className="ink-fill-ink" d={ARROW} />
          </svg>
        )}
        {ticks.map((t) => (
          <span
            key={t.v}
            className={cn(
              "absolute bottom-0 leading-4",
              // A long number at an end stays inside the card.
              t.text.length < 5 || (t.at > 0.1 && t.at < 0.9)
                ? "-translate-x-1/2"
                : t.at > 0.5 && "-translate-x-full"
            )}
            style={{ left: pct(t.at) }}
          >
            {t.text}
          </span>
        ))}
      </div>
    </div>
  );
}
