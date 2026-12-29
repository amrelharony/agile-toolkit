import { draftBox, nib } from "@/lib/ink/draft";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

const LEAF =
  "M3 8Q2.8 4.6 6.4 4.4L42 4Q45.4 4.2 45.4 7.6L45.2 51.4Q40.6 49.8 36 51.6Q30.4 53.2 24.4 51.4Q18 49.8 12.4 51.8Q7.4 53.2 3.2 51.6Z";
const BAND = "M3 8Q2.8 4.6 6.4 4.4L42 4Q45.4 4.2 45.4 7.6L45.3 22.2L3.1 22.6Z";
const LINE = nib(LEAF, 2.2, 3);
const RULE = nib("M3.1 22.6Q24 21.8 45.3 22.2", 1.6, 5);
const RINGS = [13, 35].map((x) => draftBox(x - 1.8, 0.8, 3.6, 7, { seed: x, r: 1.8 }));

/** The parts of a day as a leaf shows them, from "YYYY-MM-DD" (or any date), or null. */
export function leafOf(date: string | Date): { month: string; day: string } | null {
  const m = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  // The site writes its dates in English (formatDate), so a leaf does too.
  return { month: d.toLocaleDateString("en-US", { month: "short" }), day: String(d.getDate()) };
}

/**
 * A day as a leaf torn off a calendar: the month on a painted band and the day
 * large under it. Decorative by default: the date is written in full beside it.
 */
export function CalendarLeaf({
  date,
  tone,
  small = false,
  className,
}: {
  date: string | Date;
  /** The band's paint: a state's for a late day. Default the tool's own colour. */
  tone?: InkTone;
  /** For a row of a list (`h-10`): the day alone, as the month would be too small to read. */
  small?: boolean;
  /** Its size. Default `h-14 w-12`: the month needs that width at 12 px. */
  className?: string;
}) {
  const leaf = leafOf(date);
  if (!leaf) return null;
  return (
    <span
      className={cn(
        "pointer-events-none relative inline-block shrink-0",
        small ? "h-10 w-[2.15rem]" : "h-14 w-12",
        className
      )}
      aria-hidden="true"
      data-leaf=""
    >
      <svg viewBox="0 0 48 56" className="absolute inset-0 h-full w-full" focusable="false">
        <path className="ink-shade" d={LEAF} transform="translate(1.8 2)" />
        <path className="ink-paint ink-fill-paper" d={LEAF} />
        <path
          className={cn("ink-paint", tone && `ink-fill-${tone}`)}
          d={BAND}
          style={
            tone
              ? { opacity: 0.45 }
              : { fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.45 }
          }
        />
        <path className="ink-fill-ink" d={RULE} />
        <path className="ink-fill-ink" d={LINE} />
        {RINGS.map((d) => (
          <path key={d} className="ink-fill-ink" d={d} />
        ))}
      </svg>
      {!small && (
        <span className="absolute inset-x-0 top-[13%] text-center text-xs font-semibold leading-none text-text">
          {leaf.month}
        </span>
      )}
      <span
        className={cn(
          "absolute inset-x-0 top-[49%] text-center font-data font-bold text-text",
          small ? "text-sm/none" : "text-xl/none"
        )}
      >
        {leaf.day}
      </span>
    </span>
  );
}
