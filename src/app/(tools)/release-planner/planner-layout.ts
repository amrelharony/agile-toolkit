import { wholeChance } from "./finish-evidence";
/**
 * Where everything stands in the Release Planner's drawings: worked out here from the
 * plan's own dates and counts, drawn in ./planner-art.
 */

/** Runs drawn for the chance of a date: one for every 5%. */
export const RUNS = 20;

/** Of twenty runs, how many make it: none and all only where the page says 0% and 100%. */
export function runsThatMakeIt(chance: number): number {
  const said = wholeChance(chance);
  if (said <= 0) return 0;
  if (said >= 100) return RUNS;
  return Math.min(RUNS - 1, Math.max(1, Math.round(chance * RUNS)));
}

/** How full the crate is, 0 to 1: at commit, at a coin flip, and whether more fits in than it holds. */
export function crateLevels(p85: number, p50: number, scope: number | null) {
  // Without a scope there is nothing to fill it up to: the coin flip stands near its rim.
  const holds = scope && scope > 0 ? scope : Math.max(1, p50 * 1.2);
  const share = (v: number) => Math.min(1, Math.max(0, v / holds));
  return { p85: share(p85), p50: share(p50), over: p85 > holds };
}

const DAY = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** About what a label takes at 12 px, in the page's letters; a "%" is a wide one. */
const textWidth = (text: string) => text.length * 6.8 + (text.endsWith("%") ? 5 : 0);

export interface LineRow {
  pct: number;
  /** YYYY-MM-DD, or "" when that share of the runs never finishes. */
  date: string;
}

export interface Post {
  x: number;
  /** The confidences that share this day; empty for the target. */
  pcts: number[];
  /** How high its label hangs: 0 is the lowest. */
  row: number;
  /** The label's left edge, and what it takes. */
  left: number;
  width: number;
  side: "middle" | "after" | "before";
}

export interface LineLayout {
  posts: Post[];
  months: { x: number; label: string }[];
  /** Where the pen stops; beyond it the confidences that never finish. */
  end: number;
  never: number[];
  rows: number;
}

const PAD = 8;
/** A label may reach this far past the last day, before the words at the arrow begin. */
const REACH = 16;
const FLAG = 16;

/**
 * The calendar line: each finish date at its day, those of one day on one post, and the
 * target.
 */
export function layoutLine(
  width: number,
  start: string,
  rows: readonly LineRow[],
  target: string | null
): LineLayout | null {
  const from = dayNumber(start);
  const never = rows.filter((r) => !r.date).map((r) => r.pct);
  const byDay = new Map<number, number[]>();
  for (const r of rows) {
    if (!r.date) continue;
    const day = dayNumber(r.date) - from;
    byDay.set(day, [...(byDay.get(day) ?? []), r.pct]);
  }
  const wanted = target ? dayNumber(target) - from : null;
  const last = Math.max(0, wanted ?? 0, ...Array.from(byDay.keys()));
  if (width <= 0 || !Number.isFinite(from) || last <= 0) return null;

  // Past the last day: an arrow, and over it the confidences that never finish.
  const end = width - PAD - (never.length ? textWidth(labelOf(never)) + REACH + 12 : 0);
  const xOf = (day: number) => PAD + (Math.max(0, day) / last) * (end - PAD);

  const items = [
    ...Array.from(byDay, ([day, pcts]) => ({ day, pcts })),
    ...(wanted !== null ? [{ day: wanted, pcts: [] as number[] }] : []),
  ].sort((a, b) => a.day - b.day || b.pcts.length - a.pcts.length);

  const posts = placeLabels(
    never.length ? end + REACH : width,
    items.map(({ day, pcts }) => ({
      x: xOf(day),
      pcts,
      width: pcts.length ? textWidth(labelOf(pcts)) : textWidth("Target") + FLAG,
    }))
  );

  return {
    posts,
    months: monthTicks(from, last, xOf, end),
    end,
    never,
    rows: Math.max(...posts.map((p) => p.row)) + 1,
  };
}

const ROWS_MAX = 5;

/** Two labels run together, or one of the posts runs through the other's label. */
function clash(a: Post, b: Post): boolean {
  const covers = (label: Post, post: Post) =>
    post.row >= label.row && post.x > label.left - 5 && post.x < label.left + label.width + 5;
  return (
    (a.row === b.row && a.left < b.left + b.width + 6 && b.left < a.left + a.width + 6) ||
    covers(a, b) ||
    covers(b, a)
  );
}

/** Each label over its post or beside it, on as few rows as they all fit in. */
function placeLabels(width: number, items: readonly Pick<Post, "x" | "pcts" | "width">[]): Post[] {
  const place = (item: (typeof items)[number], row: number): Post[] => {
    const at = {
      middle: item.x - item.width / 2,
      after: item.x + 5,
      before: item.x - item.width - 5,
    };
    // The target's flag flies from its post, so its word can't stand over it.
    const sides = item.pcts.length
      ? (["middle", "after", "before"] as const)
      : (["after", "before"] as const);
    return sides
      .filter((side) => at[side] >= 0 && at[side] + item.width <= width)
      .map((side) => ({ ...item, row, side, left: at[side] }));
  };
  const fit = (done: Post[], rows: number): Post[] | null => {
    if (done.length === items.length) return done;
    for (let row = 0; row < rows; row++) {
      for (const post of place(items[done.length], row)) {
        if (done.some((d) => clash(d, post))) continue;
        const all = fit([...done, post], rows);
        if (all) return all;
      }
    }
    return null;
  };
  for (let rows = 1; rows <= ROWS_MAX; rows++) {
    const all = fit([], rows);
    if (all) return all;
  }
  // No room for the words (a very narrow page): one to a row.
  return items.map((item, row) => ({
    ...item,
    row,
    side: "before",
    left: Math.max(0, item.x - item.width - 5),
  }));
}

/** "50 · 75 · 85%": the confidences on one post, or past the end. */
export const labelOf = (pcts: readonly number[]): string => `${pcts.join(" · ")}%`;

/** The first of each month, or of every second, third, sixth or twelfth where they'd run together. */
function monthTicks(from: number, last: number, xOf: (day: number) => number, end: number) {
  const first = new Date(from * DAY);
  const perMonth = xOf(30.4) - xOf(0);
  const every = [1, 2, 3, 6, 12].find((k) => k * perMonth >= 36) ?? 12;
  const ticks: { x: number; label: string }[] = [];
  for (let i = 1; ; i++) {
    const month = first.getUTCMonth() + i;
    const at = Date.UTC(first.getUTCFullYear(), month, 1);
    const day = at / DAY - from;
    if (day > last) break;
    if (month % every !== 0) continue;
    const x = xOf(day);
    // The start's own word stands at the left end.
    if (x < 52 || x > end - 10) continue;
    ticks.push({
      x,
      label: month % 12 === 0 ? String(new Date(at).getUTCFullYear()) : MONTHS[month % 12],
    });
  }
  return ticks;
}

/** Room a past forecast needs across, and the most it takes. */
const CHECK_MIN = 13;
const CHECK_MAX = 96;

/** The columns there is room for, the latest ones, and how wide each is. */
export function fitColumns(width: number, count: number, min = CHECK_MIN, max = CHECK_MAX) {
  const shown = Math.min(count, Math.max(1, Math.floor(width / min)));
  return { from: count - shown, each: Math.min(max, width / shown) };
}

/** A round top for a count's scale, with a whole number halfway up from ten on. */
export function countTop(values: readonly number[]): number {
  const most = Math.max(1, ...values);
  const step = 10 ** Math.floor(Math.log10(most));
  return [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map((k) => k * step).find((t) => t >= most) ?? most;
}
