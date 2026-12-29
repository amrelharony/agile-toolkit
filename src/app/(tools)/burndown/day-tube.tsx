/**
 * One day of a sprint as a tube beside its words, all days on one scale: the
 * points in blue, as the chart's line, what was added that day in amber at the
 * end they came in, and what was taken out as a dashed piece. Burndown also
 * shows what was done that day, in green, just off the end of what is left.
 * Decorative: the row says each number.
 */

import { cn } from "@/lib/utils";

interface DayTubeProps {
  /** The most any day shown holds: the whole width. */
  max: number;
  added: number;
  removed: number;
}

const pct = (value: number, max: number) =>
  `${max > 0 ? Math.round(Math.max(0, Math.min(1, value / max)) * 10000) / 100 : 0}%`;

const BOX = "mt-1.5 flex max-w-xs items-stretch";
const GONE = "flex-none border border-dashed border-sub";

/** What is left, and what the day did to it. */
export function LeftTube({
  max,
  left,
  done,
  added,
  removed,
}: DayTubeProps & { left: number; done: number }) {
  // Work both added and done on one day is no longer left.
  const fresh = Math.min(added, left);
  return (
    <div className={BOX} aria-hidden="true" data-day-tube="">
      <div className="meter meter-sm">
        {left > fresh && <Part className="bg-info" width={pct(left - fresh, max)} />}
        {fresh > 0 && <Part className="bg-warning" width={pct(fresh, max)} />}
        {done > 0 && <Part className="bg-success" width={pct(done, max)} />}
        {removed > 0 && (
          <span className={cn(GONE, "ml-0.5 rounded-[2px]")} style={{ width: pct(removed, max) }} />
        )}
      </div>
    </div>
  );
}

/** The scope as the tube's length, painted up to what is done. */
export function DoneTube({
  max,
  scope,
  done,
  added,
  removed,
}: DayTubeProps & { scope: number; done: number }) {
  // What is done already covers a part of what was added, once there is no room beside it.
  const fresh = Math.min(added, Math.max(0, scope - done));
  return (
    <div className={BOX} aria-hidden="true" data-day-tube="">
      {scope > 0 && (
        <div className="meter meter-sm" style={{ width: pct(scope, max) }}>
          {done > 0 && <Part className="bg-info" width={pct(done, scope)} />}
          {fresh > 0 && <Part className="ml-auto bg-warning" width={pct(fresh, scope)} />}
        </div>
      )}
      {removed > 0 && (
        <span
          className={cn(GONE, "rounded-r-[4px] border-l-0")}
          style={{ width: pct(removed, max) }}
        />
      )}
    </div>
  );
}

function Part({ className, width }: { className: string; width: string }) {
  return <div className={cn("meter-fill", className)} style={{ width }} />;
}

/** A row's knot on the thread: painted on a working day, hollow on a day off. */
export const OFF_KNOT = { "--note": "var(--card)" } as React.CSSProperties;
