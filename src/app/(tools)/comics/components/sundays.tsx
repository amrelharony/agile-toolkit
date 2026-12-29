import { draftBox, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** How many Sundays there is room for. A longer streak fills them all: its number is beside it. */
export const SUNDAYS = 8;

const LEAF = draftBox(3.4, 7.4, 41, 37, { seed: 5, r: 3 });
const BAND = "M3.6 17.8L3.6 10.4Q3.6 7.6 6.4 7.6L41.4 7.4Q44.4 7.4 44.4 10.2L44.4 17.4Z";
const LINES = [
  nib(LEAF, 2.4, 3),
  nib("M3.6 17.8Q24 17.2 44.4 17.4", 1.8, 5),
  nib("M13.4 3.6L13.6 11M34.2 3.4L34.4 10.8", 2.6, 7),
];
const DAYS = Array.from({ length: SUNDAYS }, (_, i) => {
  const x = 6.6 + (i % 4) * 9.1;
  const y = 21.2 + Math.floor(i / 4) * 11;
  const box = draftBox(x, y, 7.6, 8.4, { seed: i + 2, r: 1.2 });
  return { box, line: nib(box, 1.5, i + 3) };
});

/**
 * A calendar's Sundays, one painted for each week in a row a reader has read a
 * story, eight at the most. Decorative: the figure is written beside it.
 */
export function Sundays({ weeks, className }: { weeks: number; className?: string }) {
  const painted = Math.max(0, Math.min(SUNDAYS, Math.floor(weeks)));
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("ink-slot pointer-events-none h-10 w-10 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-sundays={painted}
    >
      <path className="ink-shade" d={LEAF} transform="translate(1.6 1.6)" />
      <path className="ink-paint ink-fill-paper" d={LEAF} />
      <path className="ink-paint ink-fill-accent3" d={BAND} />
      {DAYS.map(({ box, line }, i) => (
        <g key={i}>
          {i < painted && <path className="ink-fill-accent" d={box} />}
          <path className={i < painted ? "ink-fill-ink" : "ink-fill-sub"} d={line} />
        </g>
      ))}
      {LINES.map((d) => (
        <path key={d} className="ink-fill-ink" d={d} />
      ))}
    </svg>
  );
}
