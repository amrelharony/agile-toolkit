/**
 * The roster as lanes along the calendar: where each shift, each week and today
 * stand. Pure.
 */

import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { LoadBand, ShiftLoad } from "@/lib/oncall/load";

export interface RotaShift {
  id: string;
  person: string;
  startDate: string;
  endDate: string;
}

export interface RotaBar {
  id: string;
  x: number;
  width: number;
  /** What of the bar has been served by today; 0 for a planned shift. */
  served: number;
  /** Shifts of one person that share a day stand one under the other. */
  row: number;
  band: LoadBand | null;
  planned: boolean;
  pages: number;
  /** The middle of its page count, clear of today's line; null with no room for it, or for most. */
  count: number | null;
}

export interface RotaLane {
  person: string;
  bars: RotaBar[];
  rows: number;
}

export interface RotaLayout {
  /** In the order people first come on call. */
  lanes: RotaLane[];
  /** Mondays, the ones with room for it carrying their date; in a long roster not each of them. */
  weeks: { x: number; label: string | null }[];
  /** The middle of today, and of its label; null when it's off the calendar. */
  today: { x: number; label: number } | null;
  /** Shifts that lie before or after the year it shows. */
  before: boolean;
  after: boolean;
}

/** The most days it shows at once: past that a week is too thin to read. */
export const SPAN_MAX = 52 * 7;
/** A today this near the first or the last shift is on the calendar too: the gap is news. */
const NEAR = 28;
const ROWS_MAX = 3;
const BAR_MIN = 3;
const TODAY = "today";
const LETTER = 6.6;

/** "Oct 12": as short as a date gets, in the site's English. */
function dayLabel(day: number): string {
  return new Date(`${isoFromDayNumber(day)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function layoutRota(
  shifts: readonly RotaShift[],
  byShift: Readonly<Record<string, ShiftLoad>>,
  today: string,
  width: number
): RotaLayout | null {
  const now = isoDayNumber(today);
  const dated = shifts.flatMap((s) => {
    const from = isoDayNumber(s.startDate);
    const to = isoDayNumber(s.endDate);
    return from === null || to === null ? [] : [{ s, from, to: Math.max(from, to) }];
  });
  if (width <= 0 || dated.length === 0) return null;
  dated.sort((a, b) => a.from - b.from || a.to - b.to);

  let first = dated[0].from;
  let last = Math.max(...dated.map((d) => d.to));
  if (now !== null && now < first && first - now <= NEAR) first = now;
  if (now !== null && now > last && now - last <= NEAR) last = now;
  // Of a longer roster the year round today: half of it behind, half ahead.
  let from = first;
  let to = last;
  if (last - first + 1 > SPAN_MAX) {
    to = Math.min(last, Math.max((now ?? last) + SPAN_MAX / 2, first + SPAN_MAX - 1));
    from = to - SPAN_MAX + 1;
  }
  const day = width / (to - from + 1);
  const xOf = (d: number) => (d - from) * day;

  const onIt = now !== null && now >= from && now <= to;
  const at = onIt ? xOf(now) + day / 2 : 0;
  /** Where a count of so many letters fits in a bar: before today's line, or after it. */
  const countAt = (x: number, wide: number, pages: number): number | null => {
    const need = String(pages).length * 8 + 6;
    const parts =
      onIt && at > x && at < x + wide
        ? [
            [x, at],
            [at, x + wide],
          ]
        : [[x, x + wide]];
    const part = parts.find(([a, b]) => b - a >= need);
    return part ? (part[0] + part[1]) / 2 : null;
  };

  const lanes = new Map<string, { lane: RotaLane; ends: number[] }>();
  for (const { s, from: start, to: end } of dated) {
    if (end < from || start > to) continue;
    let own = lanes.get(s.person);
    if (!own) {
      own = { lane: { person: s.person, bars: [], rows: 1 }, ends: [] };
      lanes.set(s.person, own);
    }
    let row = own.ends.findIndex((e) => e < start);
    if (row < 0) row = Math.min(own.ends.length, ROWS_MAX - 1);
    own.ends[row] = Math.max(own.ends[row] ?? -Infinity, end);
    own.lane.rows = Math.max(own.lane.rows, row + 1);

    const load = byShift[s.id];
    const x = xOf(Math.max(start, from));
    const wide = Math.max(BAR_MIN, xOf(Math.min(end, to) + 1) - x);
    const planned = !load?.started;
    const done = now === null || planned ? 0 : xOf(Math.min(end, to, now) + 1) - x;
    own.lane.bars.push({
      id: s.id,
      x: Math.min(x, width - BAR_MIN),
      width: wide,
      served: Math.max(0, Math.min(wide, planned ? 0 : Math.max(BAR_MIN, done))),
      row,
      band: load?.band ?? null,
      planned,
      pages: load?.pages ?? 0,
      count: planned ? null : countAt(x, wide, load?.pages ?? 0),
    });
  }

  // Counts in a few bars only would read as the only pages there were.
  const served = Array.from(lanes.values(), (l) => l.lane.bars.filter((b) => !b.planned)).flat();
  if (served.filter((b) => b.count !== null).length * 2 < served.length)
    for (const b of served) b.count = null;

  const half = (text: string) => (text.length * LETTER) / 2;
  const inside = (x: number, text: string) => Math.max(half(text), Math.min(width - half(text), x));
  const mark = onIt ? { x: at, label: inside(at, TODAY) } : null;

  // Every Monday (day 4 of 1970 was one), and dates on as many as fit.
  const mondays: number[] = [];
  for (let d = from + ((((4 - from) % 7) + 7) % 7); d <= to; d += 7) mondays.push(d);
  const room = 7 * day;
  const step = [1, 2, 4, 8, 13, 26].find((n) => n * room >= 54) ?? 26;
  // Ruled closer than this the weeks are a grey patch: then only the dated ones.
  const ruled = mondays.filter((_, i) => room >= 9 || i % step === 0);
  const weeks = ruled.map((d) => {
    const x = xOf(d);
    const text = dayLabel(d);
    const wide = text.length * LETTER;
    // A date starts at its Monday, and keeps clear of "today".
    const fits =
      (d - mondays[0]) % (step * 7) === 0 &&
      x + 3 + wide <= width &&
      (!mark ||
        x + 3 + wide + 6 <= mark.label - half(TODAY) ||
        x + 3 >= mark.label + half(TODAY) + 6);
    return { x, label: fits ? text : null };
  });

  return {
    lanes: Array.from(lanes.values(), (l) => l.lane),
    weeks,
    today: mark,
    before: dated.some((d) => d.to < from),
    after: dated.some((d) => d.from > to),
  };
}
