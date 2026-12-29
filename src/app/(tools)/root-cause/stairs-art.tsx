/**
 * The arrows of the 5 Whys' stairs (stairs.module.css): each leads from an answer to
 * the one that explains it. One the team doubts ("Not really") is a broken line; the
 * step under it says so in words.
 */

import { cn } from "@/lib/utils";
import { draftHead, nib } from "@/lib/ink/draft";
import styles from "./stairs.module.css";

/** From this many whys on, a full tread for each would leave no room for the words. */
const LONG_FROM = 8;

/** Whether a chain of `n` whys goes down in short steps. */
export const isLongFlight = (n: number): boolean => n >= LONG_FROM;

const BEND = "M4 -1C3.4 14 3 24 5.6 29.6Q8.4 35.4 20.6 35.2";
const DROP = "M7 -1L7.4 19.4";
const RIGHT = nib(draftHead(22.4, 35.2, 0.02, 9, 4), 2.6, 5);
const DOWN = nib(draftHead(7.4, 22, Math.PI / 2, 8.4, 7), 2.6, 3);
const BENDS = [0, 1, 2].map((i) => nib(BEND, 2.8, i * 3 + 2));
const DROPS = [0, 1, 2].map((i) => nib(DROP, 2.8, i * 3 + 4));

export function WayDown({ index, doubted }: { index: number; doubted: boolean }) {
  const way = (line: string, inked: string, head: string, box: string, className: string) => (
    <svg
      viewBox={box}
      className={cn("pointer-events-none overflow-visible !mt-0", className)}
      aria-hidden="true"
      focusable="false"
      data-way-down={doubted ? "doubted" : "sure"}
    >
      {doubted ? (
        <path
          className="ink-rule ink-tone-warning"
          d={line}
          strokeWidth={2.4}
          strokeDasharray="3 5.5"
        />
      ) : (
        <path className="ink-fill-ink" d={inked} />
      )}
      <path className={doubted ? "ink-fill-warning" : "ink-fill-ink"} d={head} />
    </svg>
  );
  return (
    <>
      {way(BEND, BENDS[index % 3], RIGHT, "0 0 24 48", styles.bend)}
      {way(DROP, DROPS[index % 3], DOWN, "0 0 14 24", styles.drop)}
    </>
  );
}
