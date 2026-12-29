/**
 * Where a release's days stand on its line: planned, shipped, rolled back, and today
 * while it is still being planned. Pure.
 */

import { isoDayNumber } from "@/lib/sprints/calendar";
import type { Release } from "@/lib/stores/workspace-types";
import { planMoves } from "@/lib/releases/plans";

export type DayKind = "first" | "planned" | "shipped" | "back" | "today";

export const DAY_WORD: Record<DayKind, string> = {
  first: "First planned",
  planned: "Planned",
  shipped: "Shipped",
  back: "Rolled back",
  today: "Today",
};

export interface DayPost {
  /** What happened on this day, in the order it did. */
  kinds: DayKind[];
  x: number;
  /** The label's left edge, what it takes, and its height: 0 is the lowest. */
  left: number;
  width: number;
  row: number;
  side: "after" | "before";
}

export interface DayLineLayout {
  posts: DayPost[];
  /** From the planned day to the day it went (or today, once that is past it). */
  gap: { from: number; to: number; late: boolean } | null;
  ticks: number[];
  rows: number;
}

/** The fewest days a line shows, so that a day late looks like a day. */
const SPAN_MIN = 14;
const PAD = 10;
const FLAG = 18;
const ROWS_MAX = 5;

export const labelOf = (kinds: readonly DayKind[]) =>
  kinds.map((k, i) => (i ? DAY_WORD[k].toLowerCase() : DAY_WORD[k])).join(", ");

/** About what a label takes at 12 px, and its flag. */
const labelWidth = (kinds: readonly DayKind[]) => labelOf(kinds).length * 6.6 + FLAG;

export function layoutDays(
  release: Pick<Release, "status" | "plannedDate" | "shippedDate" | "rolledBackAt" | "plans">,
  today: string,
  width: number
): DayLineLayout | null {
  const planning = release.status === "planning";
  const { first, moves } = planMoves(release, release.shippedDate);
  const at: Partial<Record<DayKind, number>> = {};
  const put = (kind: DayKind, day: string | undefined) => {
    const n = isoDayNumber(day?.slice(0, 10));
    if (n !== null) at[kind] = n;
  };
  if (moves > 0 && first !== release.plannedDate) put("first", first);
  put("planned", release.plannedDate);
  if (planning) put("today", today);
  else put("shipped", release.shippedDate);
  if (release.status === "rolled_back") put("back", release.rolledBackAt);

  const end = at.shipped ?? at.today;
  if (width <= 0 || at.planned === undefined || end === undefined) return null;

  const byDay = new Map<number, DayKind[]>();
  for (const kind of ["first", "planned", "shipped", "back", "today"] as const) {
    const day = at[kind];
    if (day !== undefined) byDay.set(day, [...(byDay.get(day) ?? []), kind]);
  }
  const days = Array.from(byDay.keys()).sort((a, b) => a - b);
  const spare = Math.max(0, SPAN_MIN - (days[days.length - 1] - days[0]));
  const from = days[0] - Math.floor(spare / 2);
  const span = days[days.length - 1] + Math.ceil(spare / 2) - from;
  const xOf = (day: number) => PAD + ((day - from) / span) * (width - 2 * PAD);

  // A tick a day, or a week once the days would run together.
  const step = (width - 2 * PAD) / span >= 7 ? 1 : 7;
  const ticks: number[] = [];
  if (((width - 2 * PAD) / span) * step >= 5) {
    for (
      let d = at.planned - Math.floor((at.planned - from) / step) * step;
      d <= from + span;
      d += step
    )
      ticks.push(xOf(d));
  }

  const late = end > at.planned;
  const posts = placeLabels(
    width,
    days.map((day) => {
      const kinds = byDay.get(day) as DayKind[];
      return { kinds, x: xOf(day), width: labelWidth(kinds) };
    })
  );
  return {
    posts,
    gap:
      end === at.planned || (planning && !late)
        ? null
        : { from: xOf(Math.min(end, at.planned)), to: xOf(Math.max(end, at.planned)), late },
    ticks,
    rows: Math.max(...posts.map((p) => p.row)) + 1,
  };
}

/** Two labels run together, or one of the posts runs through the other's label. */
function clash(a: DayPost, b: DayPost): boolean {
  const covers = (label: DayPost, post: DayPost) =>
    post.row >= label.row && post.x > label.left - 4 && post.x < label.left + label.width + 4;
  return (
    (a.row === b.row && a.left < b.left + b.width + 6 && b.left < a.left + a.width + 6) ||
    covers(a, b) ||
    covers(b, a)
  );
}

/** Each label beside its post, on as few rows as they all fit in. */
function placeLabels(
  width: number,
  items: readonly Pick<DayPost, "kinds" | "x" | "width">[]
): DayPost[] {
  const fit = (done: DayPost[], rows: number): DayPost[] | null => {
    if (done.length === items.length) return done;
    const item = items[done.length];
    for (let row = 0; row < rows; row++) {
      for (const side of ["after", "before"] as const) {
        const left = side === "after" ? item.x + 2 : item.x - item.width - 2;
        const post = { ...item, row, side, left };
        if (left < 0 || left + item.width > width || done.some((d) => clash(d, post))) continue;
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
  // No room for the words side by side (a very narrow page): one to a row.
  return items.map((item, row) => ({
    ...item,
    row,
    side: item.x > width / 2 ? "before" : "after",
    left: item.x > width / 2 ? item.x - item.width - 2 : item.x + 2,
  }));
}
