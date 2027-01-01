import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import type { FlowStage } from "@/lib/flow";
import {
  DEFAULT_CALENDAR,
  isoDayNumber,
  isWorkingDay,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";
import { percentile } from "@/lib/sprints/metrics";
import type { CfdMetrics, CfdView } from "./view";
import { dayTotals, daysText, throughputText } from "./view";

/** How far back the verdict looks first for a widening band: what's piling up now. */
export const VERDICT_WINDOW = 8;
/** A band that grew by at least this many items, and holds… */
export const WIDENING_GROWTH = 3;
/** …this share more than it used to, is widening: 2 to 5 or 8 to 12, not 8 to 11. */
export const WIDENING_SHARE = 0.5;
/** What a stage usually holds is the middle of the days on which work moved; it takes this many. */
const USUAL_DAYS = 4;
/** Under this `straightness`, a band goes up and down more than it grows. */
const CLIMB = 0.5;
/** From this one it's a steady climb, which counts over all the days shown whatever its share. */
const STEADY_CLIMB = 4;
/** "Nearly as many": what makes a later stage a queue (see `wideningBand`). */
const QUEUE_SHARE = 0.75;
/**
 * Working days in a row with nothing finished, WIP above 0, before it's a
 * stall; snapshots in a row when the counts are typed.
 */
export const STALL_DAYS = 3;

export interface VerdictOptions {
  /** The days the team works, for a board's days. Monday to Friday when left out. */
  calendar?: WorkingCalendar;
  /** Today, "YYYY-MM-DD": it isn't over, so a board's stall is counted up to yesterday. */
  today?: string;
}

/** "stories", "cards" or "items", for the source. */
export function itemNoun(view: Pick<CfdView, "source">, n = 2): string {
  const [one, many] =
    view.source === "sprint"
      ? ["story", "stories"]
      : view.source === "flow"
        ? ["card", "cards"]
        : ["item", "items"];
  return n === 1 ? one : many;
}

/** What to finish first when a stage's band widens. */
function finishWhat(stageId: string, label: string): string {
  return stageId === "review" || /review/i.test(label) ? "reviews" : "what's in progress";
}

const pointName = (view: Pick<CfdView, "source">, n: number) =>
  view.source === "typed" ? plural(n, "snapshot") : plural(n, "day");

/**
 * The team's working days, up to yesterday, that ended with work in
 * progress and nothing finished since. A weekend has no finishes and is no
 * stall: counted, it made 84% of the Monday mornings of a team that
 * finished a card every day read "Nothing was finished in the last 3 days".
 */
function stalledWorkingDays(
  { days, workflow }: CfdView,
  { calendar = DEFAULT_CALENDAR, today }: VerdictOptions
): number {
  let still = 0;
  for (let i = days.length - 1; i > 0; i--) {
    const day = dayTotals(days[i], workflow);
    if (day.done > dayTotals(days[i - 1], workflow).done || !day.wip) break;
    if (day.date !== today && isWorkingDay(day.date, calendar)) still++;
  }
  return still;
}

/**
 * Where the stage work is pulled into had filled up, from day `start` on. It
 * fills over a sprint's first two days (planning runs into the afternoon,
 * someone starts on Tuesday), so that's the fuller of those two, or the day
 * it first held anything when nobody started sooner.
 */
function filledFrom(counts: number[], start: number, isWorked: (i: number) => boolean): number {
  let at = start;
  for (let i = start, worked = 0; i < counts.length && worked < 2; i++) {
    if (isWorked(i)) worked++;
    if (counts[i] > counts[at]) at = i;
  }
  if (counts[at] > 0) return at;
  const begun = counts.findIndex((n, i) => i >= start && n > 0);
  return begun < 0 ? start : begun;
}

/**
 * How straight a count climbed from day `at` to the last: its growth squared,
 * over the squares of its daily changes added up. One jump is 1, five steps
 * of one card are 5, and a count that goes up and down is near 0.
 */
function straightness(counts: number[], at: number): number {
  let squares = 0;
  for (let i = at + 1; i < counts.length; i++) squares += (counts[i] - counts[i - 1]) ** 2;
  return squares ? (counts[counts.length - 1] - counts[at]) ** 2 / squares : 0;
}

/** A stage's band that is widening, read from day `at`. */
interface Band {
  stage: FlowStage;
  at: number;
  from: number;
  to: number;
  finished: number;
}

/**
 * The stage whose band grew most since day `start`, if one is widening: it
 * holds more than it used to, and none of these explains it.
 *
 * - The start. The stage work is pulled into has to fill first: over a
 *   sprint's first two days and, on a new board, until something is finished.
 *   Read from the first day, every morning of a first week said to finish
 *   what's in progress before starting more.
 * - Ups and downs. A team that starts one or two cards a day, and finishes as
 *   many, is three up on last week one morning in five, and down again after.
 * - A closure. Nothing moves in it, so the few cards that stayed open over it
 *   aren't what the stage usually holds, and it may fill up again.
 * - A new level. Half of the days shown at it, and that's what it usually
 *   holds: a limit raised ten weeks ago. In a sprint it's still too much.
 * - Work passing through. A later stage fills with what is on its way to
 *   done. In the last days it's a queue once it grew by nearly as many as are
 *   finished in a week. From nothing it has to hold nearly as many as are in
 *   progress too, until two weeks show how much is finished.
 */
function wideningBand(
  { days, source, workflow }: CfdView,
  start: number,
  calendar: WorkingCalendar
): Band | null {
  const last = days.length - 1;
  const recent = start >= days.length - VERDICT_WINDOW;
  const active = workflow.stages.filter((s) => s.kind === "active");
  const done = days.map((d) => dayTotals(d, workflow).done);
  const firstDone = done.findIndex((n) => n > 0);
  const newBoard = source === "flow" && !done[0];
  const isWorked = (i: number) => source === "typed" || isWorkingDay(days[i].date, calendar);
  const dayNumber = (i: number) => isoDayNumber(days[i].date) ?? 0;
  /** What a stage held from day `a` to before day `b`, on the days something came, went or was finished. */
  const held = (counts: number[], a: number, b: number) =>
    counts.slice(a, b).filter((n, i) => n !== counts[a + i - 1] || done[a + i] !== done[a + i - 1]);
  let widest: Band | null = null;
  for (const stage of active) {
    const pulledInto = stage === active[0];
    const counts = days.map((d) => d.counts[stage.id] ?? 0);
    const fills = pulledInto && (source === "sprint" || newBoard || !counts[0]);
    let filled = fills ? filledFrom(counts, 0, isWorked) : 0;
    // What a new board grew by in the last days counts, whether or not anything is finished.
    if (fills && newBoard && !recent) filled = Math.max(filled, firstDone);
    let at = Math.max(start, filled);
    if (pulledInto && !counts[at]) at = filledFrom(counts, at, isWorked);
    const from = counts[at];
    const to = counts[last];
    const grew = to - from;
    if (
      grew < WIDENING_GROWTH + (from > 0 ? 0 : 1) ||
      (widest && grew <= widest.to - widest.from)
    ) {
      continue;
    }
    const finished = Math.max(0, done[last] - done[at]);
    if (!pulledInto) {
      const inProgress = days[last].counts[active[0].id] ?? 0;
      // Eight days are one week, eight typed snapshots can be two months.
      const weeks = Math.max(1, (dayNumber(last) - dayNumber(at)) / 7);
      const queue = (finished / weeks) * QUEUE_SHARE;
      if (!from && to < inProgress * QUEUE_SHARE && (weeks < 2 || to < queue)) continue;
      if (recent && grew < queue) continue;
    }
    // Over all the days shown it's the first of them: one day alone can be a low one.
    const before =
      recent || fills
        ? held(counts, filled, start)
        : held(counts, 0, days.length).slice(0, USUAL_DAYS);
    const usual = before.length < USUAL_DAYS ? from : (percentile(before, 50) ?? from);
    const climb = straightness(counts, at);
    const outgrew = to >= usual * (1 + WIDENING_SHARE) || (start === 0 && climb >= STEADY_CLIMB);
    const stands =
      !recent && source !== "sprint" && (percentile(held(counts, at, days.length), 50) ?? 0) >= to;
    if (outgrew && climb >= CLIMB && !stands) widest = { stage, at, from, to, finished };
  }
  return widest;
}

/**
 * The one-sentence answer above the chart, in order of what needs acting
 * on: a stage whose band is widening (work piling up there), a stall (WIP
 * but nothing finished for days), else steady flow with its throughput
 * and Little's Law lead time. With too few points it says so.
 *
 *   "Review grew from 2 to 6 stories over 8 days while 3 were finished: finish reviews before starting more."
 *
 * A widening band is looked for over the last days first, then over all the
 * days shown. At one card more every other day a board goes from 8 cards to 28
 * in a quarter, and never grows by half in a week.
 */
export function cfdVerdict(
  view: CfdView,
  metrics: CfdMetrics,
  options: VerdictOptions = {}
): string {
  const { days, workflow } = view;
  if (view.source !== "typed" && view.itemCount === 0) {
    return view.source === "sprint"
      ? "No stories on this sprint's board yet."
      : "No cards on the Flow board yet.";
  }
  if (days.length === 0) {
    return view.source === "typed"
      ? "No snapshots yet."
      : "The chart starts on the sprint's first day.";
  }
  if (!metrics.enough) {
    return `Only ${pointName(view, days.length)} so far: throughput and lead time show from ${pointName(
      view,
      MIN_SAMPLE.average
    )}.`;
  }

  // (a) The active stage whose band grew most.
  const { calendar = DEFAULT_CALENDAR } = options;
  const widest =
    wideningBand(view, Math.max(0, days.length - VERDICT_WINDOW), calendar) ??
    wideningBand(view, 0, calendar);
  if (widest) {
    const { stage, at, from, to, finished } = widest;
    return `${stage.label} grew from ${from} to ${to} ${itemNoun(view)} over ${pointName(
      view,
      days.length - at
    )} while ${finished} ${finished === 1 ? "was" : "were"} finished: finish ${finishWhat(
      stage.id,
      stage.label
    )} before starting more.`;
  }

  // (b) WIP, but nothing finished for the last few working days (or snapshots).
  const wip = metrics.latest?.wip ?? 0;
  let still = 0;
  if (view.source !== "typed") {
    still = stalledWorkingDays(view, options);
  } else if (days.length > STALL_DAYS) {
    const before = dayTotals(days[days.length - 1 - STALL_DAYS], workflow);
    if ((metrics.latest?.done ?? 0) <= before.done) still = STALL_DAYS;
  }
  if (wip > 0 && still >= STALL_DAYS) {
    const over = view.source === "typed" ? pointName(view, still) : `${still} working days`;
    return `Nothing was finished in the last ${over} while ${wip} ${itemNoun(view, wip)} ${
      wip === 1 ? "is" : "are"
    } in progress: swarm on the oldest before starting more.`;
  }

  // (c) Steady flow.
  if (metrics.littles) {
    const { throughputPerDay, leadTimeDays } = metrics.littles;
    return `About ${throughputText(throughputPerDay)} ${itemNoun(view)} finished a day; at that pace an item takes ≈ ${daysText(
      leadTimeDays
    )} from start to done (Little's Law).`;
  }
  if (metrics.throughputPerDay !== null && metrics.throughputPerDay > 0) {
    return `About ${throughputText(metrics.throughputPerDay)} ${itemNoun(view)} finished a day.`;
  }
  return `Nothing finished in these ${pointName(view, days.length)} yet, so there's no throughput to read.`;
}
