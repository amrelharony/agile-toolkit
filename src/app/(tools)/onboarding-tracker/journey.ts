/**
 * Where the milestones stand on a new joiner's line of days. Pure.
 */

export type StopState = "done" | "overdue" | "next" | "later";

export interface JourneyStop {
  day: number;
  state: StopState;
}

export interface JourneyLayout {
  /** A flag for each target day; `row` 0 flies lowest. */
  flags: { day: number; state: StopState; x: number; row: number }[];
  /** Today's place, and whether it is further on than the line goes. */
  now: { x: number; beyond: boolean } | null;
  /** The days written under the line, those with no room left out. */
  labels: { text: string; x: number; now: boolean }[];
  end: number;
  rows: number;
}

const START = 6;
const FLAG = 16;
/** How far past the last target today still stands at its own place. */
const BEYOND = 1.3;

/** Milestones of one day share a flag, in the state that asks for the most. */
const WEIGHT: Record<StopState, number> = { done: 0, later: 1, next: 2, overdue: 3 };

export function layoutJourney(
  width: number,
  stops: readonly JourneyStop[],
  /** Days since the start; null without a start date, below 0 before it. */
  today: number | null
): JourneyLayout | null {
  const byDay = new Map<number, StopState>();
  for (const s of stops) {
    if (!(s.day > 0)) continue;
    const has = byDay.get(s.day);
    if (!has || WEIGHT[s.state] > WEIGHT[has]) byDay.set(s.day, s.state);
  }
  const days = Array.from(byDay.keys()).sort((a, b) => a - b);
  if (width <= 0 || days.length === 0) return null;

  const last = days[days.length - 1];
  const day = today !== null && today >= 0 ? today : null;
  const beyond = day !== null && day > last * BEYOND;
  const max = beyond ? last * BEYOND : Math.max(last, day ?? 0);
  // The last flag flies past its pole.
  const end = width - FLAG;
  const xOf = (d: number) => START + (Math.min(d, max) / max) * (end - START);

  // From the right: a flag that would hide behind its neighbour flies above it.
  const flags: JourneyLayout["flags"] = [];
  for (const d of [...days].reverse()) {
    const x = xOf(d);
    let row = 0;
    while (flags.some((f) => f.row === row && f.x - x < FLAG)) row++;
    flags.unshift({ day: d, state: byDay.get(d) as StopState, x, row });
  }

  const labels: JourneyLayout["labels"] = [];
  const write = (text: string, x: number, now = false) => {
    const wide = text.length * 7;
    const at = Math.max(wide / 2, Math.min(width - wide / 2, x));
    const clear = (l: (typeof labels)[number]) =>
      Math.abs(l.x - at) >= (wide + l.text.length * 7) / 2 + 5;
    if (labels.every(clear)) labels.push({ text, x: at, now });
  };
  if (day !== null) write("today", xOf(day), true);
  for (const d of [...days].reverse()) write(String(d), xOf(d));

  return {
    flags,
    now: day === null ? null : { x: xOf(day), beyond },
    labels,
    end,
    rows: Math.max(...flags.map((f) => f.row)) + 1,
  };
}
