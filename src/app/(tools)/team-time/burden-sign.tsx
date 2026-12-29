import { PersonBadge } from "@/components/ink/person-badge";
import { draftLine, nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import type { Burden } from "@/lib/team-time/slots";
import { cn } from "@/lib/utils";

const MOON =
  "M13.4 3.2Q5.2 4 4.6 11.4Q4.8 19.6 13 20.6Q18.2 20.4 20.6 15.8Q13.4 16.8 11.4 11.4Q10.4 6.6 13.4 3.2Z";
const MOON_LINE = nib(MOON, 1.9, 3);
/** The sun half over the edge of the earth: too early or too late, but not the night. */
const HALF_SUN = "M6.8 16.8Q7.2 11 12 10.8Q16.8 11 17.2 16.8Z";
const HALF_LINE = nib(`M6.8 16.8Q7.2 11 12 10.8Q16.8 11 17.2 16.8M2.4 17L21.6 16.8`, 1.9, 5);
const RAYS = `${draftLine(12, 7.4, 12, 4.6)}${draftLine(6.2, 10, 4.2, 8)}${draftLine(17.8, 10, 19.8, 8)}`;
const IN_HOURS = disc(12, 12, 2.2);

/**
 * What a meeting costs somebody: a moon for a night (or a day off), half a sun for early
 * or late, a dot for a time in their hours. Decorative: the words are beside it.
 */
export function BurdenSign({ burden, className }: { burden: Burden; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-5 w-5 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-burden={burden}
    >
      {burden === 0 ? (
        <path d={IN_HOURS} className="fill-sub" />
      ) : (
        <>
          <path className="ink-paint ink-fill-warning" d={burden === 2 ? MOON : HALF_SUN} />
          <path className="ink-fill-ink" d={burden === 2 ? MOON_LINE : HALF_LINE} />
          {burden === 1 && <path className="ink-rule ink-tone-ink" d={RAYS} strokeWidth={1.7} />}
        </>
      )}
    </svg>
  );
}

/** People with a column of their own. A bigger team shows how many a meeting catches. */
export const COLUMNS_MAX = 10;

const COLUMNS = "grid auto-cols-[1.875rem] grid-flow-col justify-items-center";

/** Whose column is whose, over the first meeting. */
export function BurdenHead({ names, className }: { names: readonly string[]; className?: string }) {
  if (names.length > COLUMNS_MAX) return null;
  return (
    <span aria-hidden="true" className={cn(COLUMNS, className)}>
      {names.map((name, i) => (
        <PersonBadge key={i} name={name} className="h-7 w-7" />
      ))}
    </span>
  );
}

/**
 * One meeting: what it costs each person, in the order of the badges over the list. It
 * stands beside the words; on a narrow page `BurdenCaught` stands under them instead.
 */
export function BurdenRow({ burdens }: { burdens: readonly Burden[] }) {
  if (burdens.length <= COLUMNS_MAX) {
    return (
      <span aria-hidden="true" className={cn(COLUMNS, "hidden @xl:grid")} data-burdens="">
        {burdens.map((b, i) => (
          <BurdenSign key={i} burden={b} />
        ))}
      </span>
    );
  }
  return <BurdenCount burdens={burdens} className="hidden @xl:inline-flex" />;
}

/** The same on a narrow page: whom the meeting catches, each badge with its own sign. */
export function BurdenCaught({
  burdens,
  names,
}: {
  burdens: readonly Burden[];
  names: readonly string[];
}) {
  if (burdens.every((b) => b === 0)) return null;
  if (burdens.length > COLUMNS_MAX) {
    return <BurdenCount burdens={burdens} className="mt-1 flex @xl:hidden" />;
  }
  return (
    <span
      aria-hidden="true"
      className="mt-1 flex flex-wrap gap-x-3 gap-y-1 @xl:hidden"
      data-caught=""
    >
      {burdens.map((b, i) =>
        b === 0 ? null : (
          <span key={i} className="inline-flex items-center gap-0.5">
            <PersonBadge name={names[i]} className="h-7 w-7" />
            <BurdenSign burden={b} />
          </span>
        )
      )}
    </span>
  );
}

/** How many people a meeting catches at night, and how many early or late. */
function BurdenCount({ burdens, className }: { burdens: readonly Burden[]; className?: string }) {
  const at = (b: Burden) => burdens.filter((x) => x === b).length;
  return (
    <span
      aria-hidden="true"
      className={cn("gap-3 text-xs tabular-nums text-text", className)}
      data-burdens=""
    >
      {([2, 1] as const).map((b) => (
        <span
          key={b}
          data-n={at(b)}
          // The number in CSS: the list item's own words already name everybody.
          className="inline-flex items-center gap-1 after:content-[attr(data-n)]"
        >
          <BurdenSign burden={b} />
        </span>
      ))}
    </span>
  );
}

/** People with a line in the points chart. The sentence over it names everybody. */
export const POINTS_ROWS = 12;

/**
 * The points as lines of one scale, a mark for every point while they can be told apart.
 */
export function PointsChart({
  rows,
}: {
  rows: readonly { id: string; name: string; points: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.points));
  const shown =
    rows.length > POINTS_ROWS
      ? [...rows].sort((a, b) => b.points - a.points).slice(0, POINTS_ROWS)
      : rows;
  return (
    <div aria-hidden="true" className="grid gap-x-6 gap-y-1 @xl:grid-cols-2">
      {shown.map((r) => (
        <div key={r.id} className="flex items-center gap-2" data-points={r.points}>
          <PersonBadge name={r.name} className="h-7 w-7" />
          <span className="relative h-3 min-w-0 flex-1">
            <span
              className={cn(
                "absolute inset-y-0 left-0 rounded-sm border-[1.5px] border-text",
                "bg-accent/30",
                r.points === 0 && "hidden"
              )}
              style={{ width: `${(r.points / max) * 100}%` }}
            />
            {max <= 24 &&
              Array.from({ length: Math.max(0, r.points - 1) }, (_, i) => (
                <span
                  key={i}
                  className="absolute bottom-0 h-1.5 border-l border-text"
                  style={{ left: `${((i + 1) / max) * 100}%` }}
                />
              ))}
          </span>
          <span
            data-n={r.points}
            className="w-6 shrink-0 text-right text-xs tabular-nums text-text before:content-[attr(data-n)]"
          />
        </div>
      ))}
    </div>
  );
}
