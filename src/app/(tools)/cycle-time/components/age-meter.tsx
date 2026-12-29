/**
 * An item's age on one scale with every other's, against how long finished
 * work took: a tick where half had finished and one where 85% had, and a flag
 * at the days it is hoped to finish within. Decorative: the row has its age,
 * and the columns beside it what that means.
 */

import { PoleFlag } from "@/components/ink/ruler";
import { cn } from "@/lib/utils";

export interface AgeMarks {
  /** Half the finished items took this many days or fewer; null until it may be quoted. */
  p50: number | null;
  p85: number | null;
  /** The target set, else the SLE. */
  goal: number | null;
}

/** The days a full tube holds: the longest age or mark, with a little room after it. */
export function ageScale(ages: readonly number[], marks: AgeMarks): number {
  return Math.max(1, ...ages, marks.p50 ?? 0, marks.p85 ?? 0, marks.goal ?? 0) * 1.08;
}

/** A place on the tube, as a percentage of its length. */
export const agePlace = (days: number, scale: number): number =>
  Math.round(Math.max(0, Math.min(1, days / scale)) * 1000) / 10;

/** A pen tick through the tube, short for half and long for 85%. */
function Tick({ tall, className, left }: { tall: boolean; className?: string; left?: string }) {
  return (
    <span
      className={cn(
        // A sliver of paper on each side, to stand clear of the paint it crosses.
        "w-1 border-x border-card bg-text bg-clip-padding print:[print-color-adjust:exact]",
        tall ? "h-[1.125rem]" : "h-3.5",
        className
      )}
      style={left ? { left } : undefined}
    />
  );
}

export function AgeMeter({
  days,
  over,
  scale,
  marks,
}: {
  days: number;
  /** Past the P85: the row says so in words too. */
  over: boolean;
  scale: number;
  marks: AgeMarks;
}) {
  const at = (n: number) => `${agePlace(n, scale)}%`;
  return (
    <span
      className="relative ml-auto mt-1 block h-7 w-28 max-w-full"
      aria-hidden="true"
      data-age-meter={agePlace(days, scale)}
    >
      <span className="meter absolute bottom-1">
        <span
          className={cn("meter-fill", over ? "bg-warning" : "bg-info")}
          style={{ width: at(days) }}
        />
      </span>
      {marks.p50 !== null && (
        <Tick
          tall={false}
          className="absolute bottom-[3px] -translate-x-1/2"
          left={at(marks.p50)}
        />
      )}
      {marks.p85 !== null && (
        <Tick tall className="absolute bottom-px -translate-x-1/2" left={at(marks.p85)} />
      )}
      {marks.goal !== null && (
        <PoleFlag
          color="var(--success)"
          className="absolute bottom-2.5 h-[18px] w-[11px]"
          style={{ left: `calc(${at(marks.goal)} - 2px)` }}
        />
      )}
    </span>
  );
}

const dayCount = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** What the marks on the tubes are, over the table. */
export function AgeKey({ marks }: { marks: AgeMarks }) {
  if (marks.p50 === null && marks.p85 === null && marks.goal === null) return null;
  return (
    <p
      className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sub"
      aria-hidden="true"
    >
      {marks.p50 !== null && (
        <span className="flex items-center gap-1.5">
          <Tick tall={false} />
          P50 ({dayCount(marks.p50)})
        </span>
      )}
      {marks.p85 !== null && (
        <span className="flex items-center gap-1.5">
          <Tick tall />
          P85 ({dayCount(marks.p85)})
        </span>
      )}
      {marks.goal !== null && (
        <span className="flex items-center gap-1">
          <PoleFlag color="var(--success)" className="h-[18px] w-[11px]" />
          Finish within {dayCount(marks.goal)}
        </span>
      )}
    </p>
  );
}
