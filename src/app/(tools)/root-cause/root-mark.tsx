/**
 * The mark on a cause the team named as the root: the same stamp in all three
 * ways of looking for one, and the roots its card grows from its foot.
 */

import { nib } from "@/lib/ink/draft";
import { dot, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

const TARGET = [
  nib(ring(10, 10, 7.8, 7.8, -2.2, 0.3), 1.9, 3),
  nib(ring(10, 10, 4, 4, -0.6, 0.3), 1.7, 6),
  nib(dot(10, 10), 3, 2),
];

/** Focus lands here after a cause is marked (mark-root.ts). */
export function RootMark() {
  return (
    <span
      data-root-mark=""
      tabIndex={-1}
      className="ink-stamp mx-0.5 my-0 inline-flex items-center gap-1 whitespace-nowrap px-1.5 text-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" aria-hidden="true" focusable="false">
        {TARGET.map((d, i) => (
          <path key={i} fill="currentColor" d={d} />
        ))}
      </svg>
      Root cause
    </span>
  );
}

/** Each root is thick where it leaves the card and thins out in the ground. */
const FEW =
  "M11 -1C11.4 4.4 7.6 6.6 2 12.8C8 10 15.4 8.4 16.4 -1Z" +
  "M27 -1C27.6 5.4 27 9.6 29.8 15.8C31.4 9.8 32 5 32.6 -1Z" +
  "M43.6 -1C44.8 7.4 51 9 57.6 12.4C53 6.8 49.2 4.6 48.8 -1Z" +
  "M27.4 4.4C25.6 7.4 22.6 8.6 20.8 12.6C24.2 10.6 27.4 10 29.6 7.8Z" +
  "M46.8 5.4C46 9.2 43.4 10.4 41.4 14.4C45.4 12.4 48.8 11 49.4 7.6Z";
const MANY =
  "M33 -1C32.4 6 23 8.4 3 14.4C22 13 41 11 41.4 -1Z" +
  "M25 7.8C18.6 11.6 16.4 14.6 14.4 20C19.6 15.8 25 13 31 10.6Z" +
  "M54.6 -1C55.4 7.4 49.6 11 41 19.6C51.4 14.6 61 10.6 61.4 -1Z" +
  "M74 -1C74.8 8 73 13 76.6 21.8C79.6 13.6 81.4 8 81 -1Z" +
  "M74.6 7C71.4 11.2 67.4 12.6 63.8 18.4C69.6 15.8 74.4 14.2 77.4 11Z" +
  "M92.6 -1C93.8 9 102 11.4 111.6 18.6C106 11 100 8 99.4 -1Z" +
  "M112.6 -1C113.8 9.4 128 11 147 15.4C132 8 121.6 7 120.6 -1Z" +
  "M123.6 7.6C128 11.4 130 14.6 130.8 20.4C134 15 133.4 11.4 130.6 8.6Z";

/** The roots under a card. They grow into the room below it: no card gets taller. */
export function CardRoots({ className, wide = false }: { className?: string; wide?: boolean }) {
  return (
    <svg
      viewBox={wide ? "0 0 150 22" : "0 0 60 16"}
      className={cn(
        "pointer-events-none absolute top-full !mt-0",
        wide ? "h-[1.375rem] w-[9.375rem]" : "h-4 w-[3.75rem]",
        className
      )}
      aria-hidden="true"
      focusable="false"
      data-card-roots=""
    >
      <path fill="var(--accent)" d={wide ? MANY : FEW} />
    </svg>
  );
}
