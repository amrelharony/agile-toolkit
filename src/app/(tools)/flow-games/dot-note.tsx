import { nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { DOT_PAINTS } from "./pictures";

const NOTE = "M9 7.4L108.4 5.4Q110 60 113.6 103Q62 99.4 5.6 110.6Q9.4 58 9 7.4Z";
const NOTE_LINE = nib(NOTE, 2.8, 4);
/** Where each station's two dots go: the corners first, then the middle of each side. */
const PLACES: readonly (readonly [number, number])[] = [
  [25, 23],
  [93, 22],
  [23, 92],
  [95, 87],
  [59, 22],
  [59, 89],
  [26, 57],
  [92, 55],
];

/** One finished note of the dot game: two dots from every station, each pair in its own place. */
export function FinishedNote({ stations, className }: { stations: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 120 116"
      className={cn("pointer-events-none h-28 w-[7.25rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-pairs={Math.min(stations, PLACES.length)}
    >
      <path className="ink-shade" d={NOTE} transform="translate(3 3)" />
      <path className="ink-paint ink-fill-paper" d={NOTE} />
      <path className="ink-paint ink-fill-warning" d={NOTE} style={{ opacity: 0.4 }} />
      <path className="ink-fill-ink" d={NOTE_LINE} />
      {PLACES.slice(0, stations).map(([x, y], i) => (
        <path
          key={i}
          className={`ink-fill-${DOT_PAINTS[i]}`}
          d={disc(x - 6.4, y, 4.8) + disc(x + 6.4, y, 4.8)}
        />
      ))}
    </svg>
  );
}
