/** Two dots nearer than this share of the line lie over each other. */
const TOUCH = 0.06;

export interface PiledDot {
  /** Its place on the line, 0 to 1, as it was given. */
  at: number;
  /** The row of the pile it lies in: 0 stands on the line. */
  level: number;
}

/**
 * Dots for a line from 0 to 1, left to right: each stays at its exact place, in
 * the lowest row where it covers no other, so four methods with one opinion still
 * read as four, and a dot with room on the line stands on the line.
 */
export function piles(places: readonly number[]): PiledDot[] {
  const out: PiledDot[] = [];
  /** The last dot of each row. */
  const ends: number[] = [];
  const sorted = places
    .filter((p) => Number.isFinite(p))
    .map((p) => Math.max(0, Math.min(1, p)))
    .sort((a, b) => a - b);
  for (const at of sorted) {
    const free = ends.findIndex((end) => at - end >= TOUCH);
    const level = free < 0 ? ends.length : free;
    ends[level] = at;
    out.push({ at, level });
  }
  return out;
}
