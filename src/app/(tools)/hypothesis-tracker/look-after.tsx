import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { SHIPPED } from "@/lib/ink/drawings/options/hypothesis-tracker";
import { VALUE_CHECK_DAYS } from "@/lib/hypotheses/value";

const LAST = Math.max(...VALUE_CHECK_DAYS);
const TICKS = [0, ...VALUE_CHECK_DAYS].map((d) => `M${(d / LAST) * 100} 1V9`).join("");

/**
 * The way from the day it shipped to the day of the check: a parcel, and a
 * calendar page standing on the line at the days chosen. The words are the
 * form's own, under it.
 */
export function LookAfter({ days, date }: { days: number; date: string | null }) {
  return (
    <div aria-hidden="true" className="flex items-end gap-4 pr-6 pt-1">
      <InkArt drawing={SHIPPED} still className="h-11 w-11 shrink-0" />
      <div className="relative h-[4.25rem] min-w-0 flex-1">
        <svg
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-2.5 w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-sub"
            d={`M0 5H100${TICKS}`}
            strokeWidth={1.75}
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ink-rule ink-tone-ink"
            d={`M0 5H${(days / LAST) * 100}`}
            strokeWidth={3.5}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {date && (
          <span
            className="absolute bottom-2 -translate-x-1/2"
            style={{ left: `${(days / LAST) * 100}%` }}
          >
            <CalendarLeaf date={date} className="block" />
          </span>
        )}
      </div>
    </div>
  );
}
