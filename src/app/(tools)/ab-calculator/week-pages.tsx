import { draftBox, nib } from "@/lib/ink/draft";
import { countOf } from "@/lib/experiments/model";

/** More weeks than this are told by a number. */
export const PAGES = 8;

const PAGE = draftBox(1.5, 5, 69, 27, { seed: 4, r: 3 });
const EDGE = nib(`${PAGE}M2 12.6L70 12.2M17 1.6L17.2 8M55 1.6L55.2 8`, 2, 4);
const day = (i: number) => draftBox(6 + i * 8.9, 17, 6.8, 9.6, { seed: i + 2, r: 1.2, bow: 0.3 });
const DAYS = Array.from({ length: 7 }, (_, i) => day(i));

/**
 * The run as calendar pages, a whole week each: the days until the sample is in
 * are painted, the rest of the last week is run to its end. Past eight pages, how
 * many more. The sentence beside it says the days and the weeks.
 */
export function WeekPages({ days, weeks }: { days: number; weeks: number }) {
  const shown = Math.min(weeks, PAGES);
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
      {Array.from({ length: shown }, (_, w) => (
        <svg
          key={w}
          viewBox="0 0 72 34"
          className="h-[2.125rem] w-[4.5rem]"
          data-week=""
          focusable="false"
        >
          <path className="ink-paint ink-fill-paper" d={PAGE} />
          {DAYS.map((d, i) => (
            <path
              key={i}
              d={d}
              className={w * 7 + i < days ? "fill-accent" : "fill-none stroke-sub"}
              strokeWidth={1.1}
              data-day={w * 7 + i < days ? "needed" : "rest"}
            />
          ))}
          <path className="ink-fill-ink" d={EDGE} />
        </svg>
      ))}
      {weeks > PAGES && (
        <span className="text-xs text-sub">+ {countOf(weeks - PAGES, "week")}</span>
      )}
    </div>
  );
}
