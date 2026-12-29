import { PoleFlag } from "@/components/ink/ruler";
import type { FlagStaleness } from "@/lib/flags/model";
import { nib } from "@/lib/ink/draft";
import {
  FLYING,
  FOLDED,
  FRAYED,
  HANGING,
  HANGING_FRAYED,
} from "@/lib/ink/drawings/options/feature-flag-tracker";
import { disc, ring } from "@/lib/ink/pen";
import type { InkDrawing } from "@/lib/ink/types";
import { isIsoDate, isoDayNumber } from "@/lib/sprints/calendar";
import type { FeatureFlag } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * The flag on a card: it flies while on, hangs while off and lies folded once
 * retired; a stale one is frayed. Its cloth has the colour of its purpose.
 */
export function flagDrawing(
  { status, purpose }: Pick<FeatureFlag, "status" | "purpose">,
  stale: boolean
): InkDrawing {
  if (status === "retired") return FOLDED[purpose];
  if (status === "on") return (stale ? FRAYED : FLYING)[purpose];
  return (stale ? HANGING_FRAYED : HANGING)[purpose];
}

export interface AgeOnLine {
  /** Days since it was created. */
  age: number;
  /** The day it should be gone by, counted from its created day; null: it may stay. */
  due: number | null;
  /** Who says so: the removal day the team set, or the usual life of its purpose. */
  by: "team" | "purpose";
  /** The days the whole tube holds, with room past the last mark. */
  span: number;
}

/** A live flag's age and its due day on one line, or null when its created day isn't known. */
export function ageOnLine(
  flag: Pick<FeatureFlag, "createdAt" | "removeBy" | "status">,
  st: Pick<FlagStaleness, "ageDays" | "dueOn">
): AgeOnLine | null {
  if (flag.status === "retired" || st.ageDays === null) return null;
  const from = isoDayNumber(flag.createdAt);
  const to = isoDayNumber(st.dueOn);
  const due = from === null || to === null ? null : Math.max(0, to - from);
  return {
    age: st.ageDays,
    due,
    by: flag.removeBy && isIsoDate(flag.removeBy) ? "team" : "purpose",
    span: Math.max(1, st.ageDays, due ?? 0) * (due === null ? 1.25 : 1.15),
  };
}

const SIGN = disc(7, 5.8, 4.8);
const SIGN_LINE = nib(ring(7, 5.8, 4.8, 4.8, -2.2, 0.3), 1.6, 3);
const SIGN_BAR = nib("M4.6 5.9L9.4 5.7", 2, 5);
const POST = nib("M7.1 21.2L6.9 10.4", 2.2, 4);

/** "No further": the usual life of a flag's purpose, where the team set no day of its own. */
function StopSign({ color, style }: { color: string; style: { left: string } }) {
  return (
    <svg
      viewBox="0 0 14 22"
      className="absolute bottom-0 h-[22px] w-3.5 -translate-x-1/2"
      style={style}
      focusable="false"
      data-due="purpose"
    >
      <path d={SIGN} fill={color} />
      <path className="ink-fill-ink" d={SIGN_LINE} />
      <path className="ink-fill-paper" d={SIGN_BAR} />
      <path className="ink-fill-ink" d={POST} />
    </svg>
  );
}

/**
 * A flag's life as a tube, from the day it was created to today, where the
 * filling ends. A pole stands on the day it should be gone by, and what lies
 * past it is painted as overdue; a flag that may stay has a tube with no end.
 * The card says the days in words.
 */
export function AgeLine({ line, className }: { line: AgeOnLine; className?: string }) {
  const { age, due, by, span } = line;
  const at = (days: number) => `${(days / span) * 100}%`;
  const over = due === null ? 0 : Math.max(0, age - due);
  const color = over > 0 ? "var(--warning)" : "var(--accent)";
  return (
    <div
      className={cn("pointer-events-none flex items-end pt-2.5", className)}
      aria-hidden="true"
      data-age-line=""
    >
      <div className="relative min-w-0 flex-1">
        <div className={cn("meter", due === null && "rounded-r-none border-r-0")}>
          <div
            className={cn("meter-fill", age > 0 && "min-w-[3px]")}
            style={{ width: at(age - over) }}
          />
          {over > 0 && <div className="meter-fill bg-warning" style={{ width: at(over) }} />}
        </div>
        {due !== null && (
          // As far in as the tube's own lining, so a mark and a filling agree to the day.
          <div className="absolute inset-x-[3.5px] bottom-0">
            {by === "team" ? (
              <PoleFlag
                color={color}
                className="absolute bottom-0"
                style={{ left: `calc(${at(due)} - 2.5px)` }}
              />
            ) : (
              <StopSign color={color} style={{ left: at(due) }} />
            )}
          </div>
        )}
      </div>
      {due === null && (
        <svg viewBox="0 0 26 12" className="h-3 w-[26px] shrink-0" focusable="false" data-open="">
          <path
            d="M3 0.75H9M13 0.75H17M21 0.75H23M3 11.25H9M13 11.25H17M21 11.25H23"
            stroke="var(--border)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}
    </div>
  );
}
