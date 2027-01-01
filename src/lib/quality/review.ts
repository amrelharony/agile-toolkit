/**
 * Code Review Metrics: how long pull requests wait for a first review and
 * take to merge, in the team's working hours, by PR size. One workspace
 * document (CODE_REVIEW_LOG_ID) that the page and tool.code_review_metrics.*
 * read through these functions, so a person and an agent quote the same
 * median.
 *
 * Pure and server-safe: no React, nothing from components (the agent's
 * server bundle imports it).
 *
 *   - Calendar time is the written local minute. For elapsed time and
 *     order, retain explicit UTC offsets on imports, including the two
 *     occurrences of a repeated hour. Unzoned pairs use wall time as before.
 *   - Working hours count the team's working days (the ceremony cadence's
 *     weekdays, minus its holidays), clipped to the log's working window
 *     when one is set; whole working days otherwise. Elapsed hours count
 *     every hour.
 *   - The headline is a median, quoted from MIN_SAMPLE.average PRs; P85
 *     from MIN_SAMPLE.distribution. Below those it is null, never a mean.
 *   - Pull requests still waiting count too. A median over only the ones
 *     that got there says "2 hours" while eight others wait a week, since
 *     the slow ones are missing until they are done. Each open PR counts
 *     as "longer than this", up to when it was last saved (openAsOf), on
 *     the Kaplan-Meier curve (lib/analytics/survival; NIST calls such
 *     times censored: https://www.itl.nist.gov/div898/handbook/apr/section1/apr131.htm).
 *     With nobody waiting it is the nearest-rank median, as Cycle Time and
 *     DORA use. While fewer than half got there it has no median: the
 *     counts and the longest wait are said instead.
 *   - The view is the team's, by PR size: no ranking of authors.
 *   - A row whose dates can't be read or merge before they open (possible
 *     before Phase 8) is "invalid": counted, never timed, never "open".
 */

import { nanoid } from "nanoid";
import type { CodeReviewWorkingWindow, PrSample } from "@/lib/stores/workspace-types";
import {
  DEFAULT_CALENDAR,
  isoDayNumber,
  isWorkingDay,
  parseClockTime,
  parseWallClock,
  workingHoursBetween,
  type WorkingCalendar,
  type WorkingWindowMinutes,
} from "@/lib/sprints/calendar";
import { cycleSummary, type CycleSummary } from "@/lib/flow/cycle";
import { percentile } from "@/lib/sprints/metrics";
import { enoughData, needMore } from "@/lib/analytics/min-sample";
import { kaplanMeier, survivalQuantile } from "@/lib/analytics/survival";
import { bucketByPeriod } from "@/lib/analytics/periods";
import { headerKey, ownRows, parseCsvRows, sniffDelimiter } from "@/lib/utils/csv";
import { parseNumber, type FormErrors } from "@/lib/utils/form";

/** The singleton document's id (the page and the agent's writes share it). */
export const CODE_REVIEW_LOG_ID = "codeReviewLog:current";
/** Its entity kind on the server (registerCollection("codeReviewLog", …)). */
export const CODE_REVIEW_LOG_KIND = "workspace:codeReviewLog";

export type SizeBandId = "small" | "medium" | "large";

/** PR size bands by lines changed: up to 100, 101–400, over 400. */
export const SIZE_BANDS: readonly { id: SizeBandId; label: string; maxLines: number }[] = [
  { id: "small", label: "Up to 100 lines", maxLines: 100 },
  { id: "medium", label: "101–400 lines", maxLines: 400 },
  { id: "large", label: "Over 400 lines", maxLines: Infinity },
];

/** Text bounds shared by the page, the import and the agent. */
export const REVIEW_AUTHOR_MAX = 200;
export const REVIEW_PR_NUMBER_MAX = 50;
export const REVIEW_DESCRIPTION_MAX = 2000;
/** At most this many rows are read from one CSV import. */
export const REVIEW_IMPORT_MAX = 1000;

const MINUTES_PER_DAY = 1440;
const pad2 = (n: number) => String(n).padStart(2, "0");

/** The size band of a PR, or null when its line count isn't a number of 0 or more. */
export function sizeBandOf(lines: number): SizeBandId | null {
  if (typeof lines !== "number" || !Number.isFinite(lines) || lines < 0) return null;
  return (SIZE_BANDS.find((b) => lines <= b.maxLines) ?? SIZE_BANDS[SIZE_BANDS.length - 1]).id;
}

/** An author as stored: trimmed, without the leading "@" people type. */
export function cleanAuthor(author: string): string {
  return author.trim().replace(/^@+/, "").trim();
}

/**
 * A PR number as two are compared: "#412" and "412" are one PR, whichever
 * the form or an export wrote. "" without one.
 */
export function prKey(prNumber: string | null | undefined): string {
  return (prNumber ?? "").trim().replace(/^[#\s]+/, "");
}

/**
 * The log's working window as minutes of the day, or undefined for whole
 * working days (absent, or not a readable "HH:MM" pair with start first).
 */
export function windowMinutes(
  window: CodeReviewWorkingWindow | null | undefined
): WorkingWindowMinutes | undefined {
  if (!window) return undefined;
  const startMinute = parseClockTime(window.start);
  const endMinute = parseClockTime(window.end);
  if (startMinute === null || endMinute === null || endMinute <= startMinute) return undefined;
  return { startMinute, endMinute };
}

/** Why a working window can't be saved, or null: both "HH:MM", the end after the start. */
export function workingWindowError(start: string, end: string): string | null {
  const a = parseClockTime(start);
  const b = parseClockTime(end);
  if (a === null || b === null) return 'Enter both times as "HH:MM" (24-hour).';
  if (b <= a) return "The window must end after it starts.";
  return null;
}

type ReviewPoint = { wall: number; offset: number | null };
function point(value: string | null | undefined): ReviewPoint | null {
  const w = parseWallClock(value);
  if (!w) return null;
  const suffix = value
    ?.trim()
    .slice(16)
    .match(/(Z|([+-])(\d{2})(?::?(\d{2}))?)$/i);
  const hours = Number(suffix?.[3] ?? 0);
  const minutes = Number(suffix?.[4] ?? 0);
  if (hours > 23 || minutes > 59) return null;
  return {
    wall: (isoDayNumber(w.day) as number) * MINUTES_PER_DAY + w.minute,
    offset: suffix ? (suffix[2] === "-" ? -1 : 1) * (hours * 60 + minutes) : null,
  };
}

// With only one offset we don't know the other's zone. Preserve the
// written calendar comparison used for legacy and agent-entered samples.
function difference(end: ReviewPoint, start: ReviewPoint) {
  return (
    end.wall -
    start.wall +
    (start.offset === null || end.offset === null ? 0 : start.offset - end.offset)
  );
}

export function elapsedHours(start: string, end: string): number | null {
  const a = point(start);
  const b = point(end);
  if (!a || !b) return null;
  const minutes = difference(b, a);
  return minutes < 0 ? null : minutes / 60;
}

// Working hours still follow the team's wall-clock window. In a repeated
// hour a merge can have an earlier clock reading and still be in order.
function reviewWorkingHours(
  start: string,
  end: string,
  calendar: WorkingCalendar,
  window?: WorkingWindowMinutes
) {
  const working = workingHoursBetween(start, end, calendar, window);
  if (working !== null) return working;
  const elapsed = elapsedHours(start, end);
  if (elapsed === null || start.slice(0, 10) !== end.slice(0, 10)) return null;
  if (!isWorkingDay(start.slice(0, 10), calendar)) return 0;
  if (!window) return elapsed;
  const a = parseWallClock(start)!.minute;
  const b = parseWallClock(end)!.minute;
  if (a < window.startMinute || b >= window.endMinute) return 0;
  return b >= window.startMinute && a < window.endMinute ? elapsed : null;
}

const formatWallClock = (y: number, mo: number, d: number, h: number, mi: number) =>
  `${y}-${pad2(mo)}-${pad2(d)}T${pad2(h)}:${pad2(mi)}`;

/** `d` as the host's local wall-clock "YYYY-MM-DDTHH:MM" (the page's "now"). */
export function nowWallClock(d: Date = new Date()): string {
  return formatWallClock(
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate(),
    d.getHours(),
    d.getMinutes()
  );
}

/**
 * The latest wall-clock time anyone could be writing as "now": UTC + 14
 * hours, the furthest-ahead zone. An agent on the server doesn't know the
 * person's zone, so it refuses only what is in the future everywhere.
 */
export function latestWallClock(now: Date = new Date()): string {
  const d = new Date(now.getTime() + 14 * 3_600_000);
  return formatWallClock(
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes()
  );
}

/**
 * The earliest wall-clock time anyone could be writing as "now": UTC − 12
 * hours, the furthest-behind zone. An agent on the server stamps an open
 * PR with it: it was open at least this long wherever the person is.
 */
export function earliestWallClock(now: Date = new Date()): string {
  return latestWallClock(new Date(now.getTime() - 26 * 3_600_000));
}

const ZONE_SUFFIX = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

/**
 * A date or time as the stored wall-clock "YYYY-MM-DDTHH:MM" (a bare date
 * is its midnight; seconds are dropped), or null when it can't be read.
 * With `localize`, a time carrying a zone ("…Z", "…+02:00") is converted
 * to the host's local time (the page's import, in the person's browser);
 * otherwise the zone is dropped and the written time kept (the agent's
 * server, which doesn't know the person's zone).
 */
export function toWallClock(
  value: string | null | undefined,
  { localize = false }: { localize?: boolean } = {}
): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  const w = parseWallClock(v);
  if (w === null) return null;
  const hasTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v);
  if (localize && hasTime && ZONE_SUFFIX.test(v)) {
    const d = new Date(v.replace(" ", "T"));
    if (Number.isFinite(d.getTime())) return nowWallClock(d);
  }
  return `${w.day}T${pad2(Math.floor(w.minute / 60))}:${pad2(w.minute % 60)}`;
}

function zone(offset: number) {
  const minutes = Math.abs(offset);
  return offset === 0
    ? "Z"
    : `${offset < 0 ? "-" : "+"}${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

/** Preserve the instant while displaying and scheduling against local time. */
function reviewStamp(value?: string | null, localize = false): string | null {
  const p = point(value);
  if (!p) return null;
  if (p.offset === null) return toWallClock(value);
  if (!localize) return toWallClock(value) + zone(p.offset);
  const local = new Date((p.wall - p.offset) * 60_000);
  return nowWallClock(local) + zone(-local.getTimezoneOffset());
}

export function withLocalOffset(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && point(value)?.offset === null
    ? value + zone(-date.getTimezoneOffset())
    : value;
}

export type ReviewStatus = "merged" | "open" | "invalid";

export interface ReviewTimes {
  /** "invalid": openedAt or mergedAt can't be read, or the merge comes before the open. */
  status: ReviewStatus;
  /** The first review can't be read or sits outside opened … merged: its times are left out. */
  reviewOutOfOrder: boolean;
  toFirstReviewH: number | null;
  toFirstReviewWorkingH: number | null;
  cycleH: number | null;
  cycleWorkingH: number | null;
}

/** One PR's times: elapsed and working hours to its first review and to its merge. */
export function reviewTimes(
  s: PrSample,
  calendar: WorkingCalendar = DEFAULT_CALENDAR,
  window?: WorkingWindowMinutes
): ReviewTimes {
  const opened = point(s.openedAt);
  const hasMerge = typeof s.mergedAt === "string" && s.mergedAt.trim() !== "";
  const merged = hasMerge ? point(s.mergedAt) : null;
  const status: ReviewStatus =
    opened === null || (hasMerge && (merged === null || difference(merged, opened) < 0))
      ? "invalid"
      : hasMerge
        ? "merged"
        : "open";
  const none = {
    toFirstReviewH: null,
    toFirstReviewWorkingH: null,
    cycleH: null,
    cycleWorkingH: null,
  };
  if (status === "invalid") return { status, reviewOutOfOrder: false, ...none };
  const hasReview = typeof s.firstReviewAt === "string" && s.firstReviewAt.trim() !== "";
  const review = hasReview ? point(s.firstReviewAt) : null;
  const reviewOutOfOrder =
    hasReview &&
    (review === null ||
      difference(review, opened!) < 0 ||
      (merged !== null && difference(review, merged) > 0));
  const reviewOk = hasReview && !reviewOutOfOrder;
  return {
    status,
    reviewOutOfOrder,
    toFirstReviewH: reviewOk ? elapsedHours(s.openedAt, s.firstReviewAt as string) : null,
    toFirstReviewWorkingH: reviewOk
      ? reviewWorkingHours(s.openedAt, s.firstReviewAt as string, calendar, window)
      : null,
    cycleH: status === "merged" ? elapsedHours(s.openedAt, s.mergedAt as string) : null,
    cycleWorkingH:
      status === "merged"
        ? reviewWorkingHours(s.openedAt, s.mergedAt as string, calendar, window)
        : null,
  };
}

/**
 * How long an open PR is known to have been open: from its opening to when
 * its row was last saved (openAsOf), in elapsed and working hours. Null for
 * a merged or unreadable one, and for an open one with no openAsOf.
 */
export function openFor(
  s: PrSample,
  calendar: WorkingCalendar = DEFAULT_CALENDAR,
  window?: WorkingWindowMinutes
): { elapsedH: number; workingH: number } | null {
  if (!s.openAsOf || reviewTimes(s, calendar, window).status !== "open") return null;
  const elapsedH = elapsedHours(s.openedAt, s.openAsOf);
  const workingH = reviewWorkingHours(s.openedAt, s.openAsOf, calendar, window);
  return elapsedH === null || workingH === null ? null : { elapsedH, workingH };
}

/** A median or P85 worth quoting: null below MIN_SAMPLE.average (median) or .distribution (P85). */
const quoted = (value: number | null, n: number, kind: "average" | "distribution") =>
  enoughData(n, kind) ? value : null;

const finite = (xs: readonly (number | null)[]) =>
  xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));

/** How far pull requests got towards one thing: a first review, or the merge. */
export interface ReviewWait {
  /** The ones that got there. */
  reached: number;
  /** Open ones that haven't, timed up to when each was last saved. */
  waiting: number;
  /** Open ones that haven't and can't be timed: saved before openAsOf existed. Left out. */
  untimed: number;
  /** By when half got there, counting the waiting ones; null below MIN_SAMPLE.average or `notHalf`. */
  medianWorkingH: number | null;
  medianH: number | null;
  p85WorkingH: number | null;
  /** Enough to go on, but fewer than half got there: there is no median, and that is the finding. */
  notHalf: boolean;
  /** The longest working hours one took to get there, and one has waited. */
  longestReachedWorkingH: number | null;
  longestWaitingWorkingH: number | null;
}

/** One PR on its way: the hours it took, the hours it has waited so far, or neither (it can't be timed). */
interface Progress {
  took: { elapsedH: number | null; workingH: number | null } | null;
  openFor: { elapsedH: number; workingH: number } | null;
}

/** The longest of `xs`, or null with none. */
const longest = (xs: readonly number[]) =>
  xs.length === 0 ? null : xs.reduce((a, b) => Math.max(a, b));

/** The time by which a share `q` got there, the waiting ones counted as longer than they've waited. */
function byWhen(took: readonly number[], waited: readonly number[], q: number): number | null {
  return survivalQuantile(
    kaplanMeier([
      ...took.map((duration) => ({ duration, event: true })),
      ...waited.map((duration) => ({ duration, event: false })),
    ]),
    q
  );
}

function reviewWait(prs: readonly Progress[]): ReviewWait {
  const took = finite(prs.map((p) => p.took?.workingH ?? null));
  const tookElapsed = finite(prs.map((p) => p.took?.elapsedH ?? null));
  const waits = prs.flatMap((p) => (!p.took && p.openFor ? [p.openFor] : []));
  const waited = waits.map((w) => w.workingH);
  const median = byWhen(took, waited, 0.5);
  return {
    reached: took.length,
    waiting: waits.length,
    untimed: prs.filter((p) => !p.took && !p.openFor).length,
    medianWorkingH: quoted(median, took.length, "average"),
    medianH: quoted(
      byWhen(
        tookElapsed,
        waits.map((w) => w.elapsedH),
        0.5
      ),
      tookElapsed.length,
      "average"
    ),
    p85WorkingH: quoted(byWhen(took, waited, 0.85), took.length, "distribution"),
    notHalf: median === null && enoughData(took.length + waits.length, "average"),
    longestReachedWorkingH: longest(took),
    longestWaitingWorkingH: longest(waited),
  };
}

export interface ReviewBand {
  band: SizeBandId;
  label: string;
  /** Valid PRs in the band (merged or open). */
  n: number;
  merged: number;
  /** Medians as the headline's, open PRs counted too, each from MIN_SAMPLE.average values (else null). */
  medianCycleWorkingH: number | null;
  medianFirstReviewWorkingH: number | null;
  /** Enough PRs, but fewer than half merged, or had a first review: why that median is null. */
  cycleNotHalf: boolean;
  firstReviewNotHalf: boolean;
  medianComments: number | null;
}

export interface ReviewSummary {
  /** total = merged + open + invalid. */
  total: number;
  merged: number;
  open: number;
  invalid: number;
  /**
   * Open PRs with no first review recorded. Null when PRs have merged and
   * none in the log has a first review: the log doesn't record them (an
   * export without that column, say), so who waits for one can't be told.
   */
  awaitingReview: number | null;
  /** Open PRs with a comment but no recorded time for their first review. */
  missingReviewTime: number;
  /** Merged PRs with no first review recorded: left out of that median. */
  mergedWithoutReview: number;
  /** The latest time an open PR was last saved: what the waits count up to. Null with none. */
  asOf: string | null;
  /**
   * Open PRs last saved more than a working day before now, and the day the
   * latest of them was. One logged as it opened and left at that has waited
   * for a minute as far as the medians know. Null with none, or no `now`.
   */
  stale: { count: number; latest: string; oneDay: boolean } | null;
  /** Opened → first review, and opened → merged, over the open PRs too. */
  toFirstReview: ReviewWait;
  toMerge: ReviewWait;
  /** Working hours, opened → merged, over merged PRs (unquoted: gate with `headline`). */
  cycle: CycleSummary;
  /** Elapsed hours, opened → merged. */
  cycleElapsed: CycleSummary;
  /** Working hours, opened → first review, over PRs with one recorded. */
  firstReview: CycleSummary;
  firstReviewElapsed: CycleSummary;
  /**
   * The quoted numbers, off toFirstReview and toMerge: medians from
   * MIN_SAMPLE.average PRs, P85 from .distribution; null below those, or
   * while fewer than that share got there.
   */
  headline: {
    medianCycleWorkingH: number | null;
    medianFirstReviewWorkingH: number | null;
    medianCycleH: number | null;
    medianFirstReviewH: number | null;
    p85CycleWorkingH: number | null;
    p85FirstReviewWorkingH: number | null;
  };
  bySize: ReviewBand[];
  /** Large PRs (over 400 lines) merged with no review comment. */
  largeNoComments: number;
  /**
   * Median working cycle per ISO week of the merge, oldest first, quiet
   * weeks with n 0. Each median is quoted from MIN_SAMPLE.average merges
   * in its week, as the headline and the bands are; a thinner week is a
   * gap (null) with its n, never one PR's time read as the week's median.
   */
  weekly: { week: string; n: number; medianCycleWorkingH: number | null }[];
}

/** The open PRs' stamps older than a working day at `now`, as ReviewSummary.stale. */
function staleOpen(
  stamps: readonly string[],
  now: string | undefined,
  calendar: WorkingCalendar,
  window: WorkingWindowMinutes | undefined
): ReviewSummary["stale"] {
  if (!now) return null;
  const workingDay = window ? (window.endMinute - window.startMinute) / 60 : 24;
  const days = stamps
    .filter((at) => (workingHoursBetween(at, now, calendar, window) ?? 0) > workingDay)
    .map((at) => at.slice(0, 10))
    .sort();
  if (days.length === 0) return null;
  const latest = days[days.length - 1];
  return { count: days.length, latest, oneDay: days[0] === latest };
}

/**
 * Everything the page's KPIs, the team view and the agent's list_state
 * report. With `now` (wall-clock), it also counts the open PRs whose last
 * save is too old to go by.
 */
export function reviewSummary(
  samples: readonly PrSample[],
  calendar: WorkingCalendar = DEFAULT_CALENDAR,
  window?: WorkingWindowMinutes,
  now?: string
): ReviewSummary {
  const rows = samples.map((s) => ({
    s,
    t: reviewTimes(s, calendar, window),
    open: openFor(s, calendar, window),
  }));
  type Row = (typeof rows)[number];
  const valid = rows.filter((r) => r.t.status !== "invalid");
  const merged = rows.filter((r) => r.t.status === "merged");
  const cycle = cycleSummary(finite(merged.map((r) => r.t.cycleWorkingH)));
  const cycleElapsed = cycleSummary(finite(merged.map((r) => r.t.cycleH)));
  const firstReview = cycleSummary(finite(valid.map((r) => r.t.toFirstReviewWorkingH)));
  const firstReviewElapsed = cycleSummary(finite(valid.map((r) => r.t.toFirstReviewH)));
  // A merge ends the wait for a review: one with none recorded isn't waiting
  // for it, so it is left out. So is an open PR whose review date is out of
  // order: it had one, but when can't be told.
  const hasReview = (r: Row) => (r.s.firstReviewAt ?? "").trim() !== "";
  // PRs merged and no review anywhere: nobody is said to wait (see awaitingReview).
  const recorded = merged.length === 0 || rows.some(hasReview);
  const awaitsReview = (r: Row) =>
    recorded && r.t.status === "open" && !hasReview(r) && !(r.s.commentCount > 0);
  const firstReviews = (xs: readonly Row[]) =>
    reviewWait(
      xs
        .filter((r) => r.t.toFirstReviewWorkingH !== null || awaitsReview(r))
        .map((r) => ({
          took:
            r.t.toFirstReviewWorkingH === null
              ? null
              : { elapsedH: r.t.toFirstReviewH, workingH: r.t.toFirstReviewWorkingH },
          openFor: r.open,
        }))
    );
  const merges = (xs: readonly Row[]) =>
    reviewWait(
      xs.map((r) => ({
        took:
          r.t.cycleWorkingH === null ? null : { elapsedH: r.t.cycleH, workingH: r.t.cycleWorkingH },
        openFor: r.open,
      }))
    );
  const toFirstReview = firstReviews(valid);
  const toMerge = merges(valid);
  const stamps = rows
    .filter((r) => r.open !== null)
    .map((r) => toWallClock(r.s.openAsOf) as string);
  const bySize = SIZE_BANDS.map((b): ReviewBand => {
    const inBand = valid.filter((r) => sizeBandOf(r.s.linesChanged) === b.id);
    const cycles = merges(inBand);
    const reviews = firstReviews(inBand);
    const comments = finite(inBand.map((r) => r.s.commentCount));
    return {
      band: b.id,
      label: b.label,
      n: inBand.length,
      merged: inBand.filter((r) => r.t.status === "merged").length,
      medianCycleWorkingH: cycles.medianWorkingH,
      medianFirstReviewWorkingH: reviews.medianWorkingH,
      cycleNotHalf: cycles.notHalf,
      firstReviewNotHalf: reviews.notHalf,
      medianComments: quoted(percentile(comments, 50), comments.length, "average"),
    };
  });
  return {
    total: rows.length,
    merged: merged.length,
    open: rows.filter((r) => r.t.status === "open").length,
    invalid: rows.length - valid.length,
    awaitingReview: recorded ? valid.filter(awaitsReview).length : null,
    missingReviewTime: valid.filter(
      (r) => r.t.status === "open" && !hasReview(r) && r.s.commentCount > 0
    ).length,
    mergedWithoutReview: merged.filter((r) => !hasReview(r)).length,
    asOf: stamps.reduce<string | null>((a, b) => (a === null || b > a ? b : a), null),
    stale: staleOpen(stamps, now, calendar, window),
    toFirstReview,
    toMerge,
    cycle,
    cycleElapsed,
    firstReview,
    firstReviewElapsed,
    headline: {
      medianCycleWorkingH: toMerge.medianWorkingH,
      medianFirstReviewWorkingH: toFirstReview.medianWorkingH,
      medianCycleH: toMerge.medianH,
      medianFirstReviewH: toFirstReview.medianH,
      p85CycleWorkingH: toMerge.p85WorkingH,
      p85FirstReviewWorkingH: toFirstReview.p85WorkingH,
    },
    bySize,
    largeNoComments: merged.filter(
      (r) => sizeBandOf(r.s.linesChanged) === "large" && r.s.commentCount === 0
    ).length,
    weekly: bucketByPeriod(merged, (r) => r.s.mergedAt, "week").map((b) => {
      const xs = finite(b.items.map((r) => r.t.cycleWorkingH));
      return {
        week: b.period,
        n: b.items.length,
        medianCycleWorkingH: quoted(percentile(xs, 50), xs.length, "average"),
      };
    }),
  };
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Weekdays in the order people read a week: Monday first. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * What "working hours" counts, to show next to the KPI: "Mon–Fri, holidays
 * excluded, 09:00–17:00", or "…, whole days" without a window.
 */
export function workingBasisLabel(
  calendar: WorkingCalendar = DEFAULT_CALENDAR,
  window?: CodeReviewWorkingWindow | null
): string {
  const days = new Set(calendar.workingDays);
  const runs: number[][] = [];
  for (const d of WEEK_ORDER) {
    if (!days.has(d)) continue;
    const last = runs[runs.length - 1];
    const prev = last?.[last.length - 1];
    if (last && prev !== undefined && WEEK_ORDER.indexOf(prev) === WEEK_ORDER.indexOf(d) - 1) {
      last.push(d);
    } else runs.push([d]);
  }
  const dayText = runs
    .map((r) =>
      r.length >= 3
        ? `${DAY_SHORT[r[0]]}–${DAY_SHORT[r[r.length - 1]]}`
        : r.map((d) => DAY_SHORT[d]).join(", ")
    )
    .join(", ");
  const parts = [dayText];
  if (calendar.holidays.length > 0) parts.push("holidays excluded");
  const w = windowMinutes(window);
  parts.push(w && window ? `${window.start}–${window.end}` : "whole days");
  return parts.join(", ");
}

/** Hours with one decimal at most ("3.5", "9"). */
export const formatReviewHours = (h: number) => String(Math.round(h * 10) / 10);

/** "3.5 working hours", "1 working hour". */
const workingHours = (h: number) =>
  `${formatReviewHours(h)} working hour${formatReviewHours(h) === "1" ? "" : "s"}`;

const pulls = (n: number) => `${n} pull request${n === 1 ? "" : "s"}`;

/**
 * Where a median can't be: how many got there, and how long the others
 * have waited. "6 of 14 pull requests have had a first review, all within 2
 * working hours; the other 8 had waited up to 48 when last saved."
 */
export function notHalfText(w: ReviewWait, what: "review" | "merge"): string {
  const all = w.reached + w.waiting;
  const longestWait = w.longestWaitingWorkingH ?? 0;
  if (w.reached === 0) {
    const waited = workingHours(longestWait);
    return what === "review"
      ? `None of ${pulls(all)} has had a first review; the longest had waited ${waited} when last saved`
      : `None of ${pulls(all)} has merged; the longest had been open ${waited} when last saved`;
  }
  const waited = formatReviewHours(longestWait);
  const have = w.reached === 1 ? "has" : "have";
  const took = `${w.reached === 1 ? "" : "all "}within ${workingHours(w.longestReachedWorkingH ?? 0)}`;
  const rest = `the other ${w.waiting}`;
  return what === "review"
    ? `${w.reached} of ${pulls(all)} ${have} had a first review, ${took}; ${rest} had waited up to ${waited} when last saved`
    : `${w.reached} of ${pulls(all)} ${have} merged, ${took}; ${rest} had been open up to ${waited} when last saved`;
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "15 Dec" for a "YYYY-MM-DD". */
const shortDay = (day: string) =>
  `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/**
 * The open PRs the numbers don't know enough about, and what to do: those
 * that can't be timed (saved before openAsOf) and those last saved more
 * than a working day ago. "" with neither.
 */
function notUpToDate({ toMerge: { untimed }, stale }: ReviewSummary): string {
  const open = (n: number, first: boolean) => (first ? `${n} open ${n === 1 ? "one" : "ones"}` : n);
  const parts: string[] = [];
  if (untimed > 0)
    parts.push(`${open(untimed, true)} ${untimed === 1 ? "isn't" : "aren't"} counted yet`);
  if (stale) {
    const day = `${shortDay(stale.latest)}${stale.oneDay ? "" : " or earlier"}`;
    parts.push(
      `${open(stale.count, untimed === 0)} ${stale.count === 1 ? "was" : "were"} last saved on ${day} and ${stale.count === 1 ? "counts" : "count"} only up to then`
    );
  }
  if (parts.length === 0) return "";
  const fix = untimed + (stale?.count ?? 0) === 1 ? "edit and save it" : "edit and save each";
  return ` ${parts.join(", and ")}: ${fix}, or import a fresh export.`;
}

/** What the verdict says when the log has no first reviews to go by, and how to add them. */
const NO_REVIEW_RECORDED =
  " No first review is recorded, so waiting times can't be told: edit a PR to add one, or import new PRs with a firstReviewAt column.";

/**
 * The verdict, e.g. "Half of pull requests get a first review within 3.5
 * working hours and merge within 9; large ones take 3× longer to merge."
 * While fewer than half have had a first review (or merged), how many have
 * and how long the rest have waited. It says so when no first review is
 * recorded, and names open ones that aren't up to date (notUpToDate).
 */
export function reviewVerdict(summary: ReviewSummary): string {
  const { medianCycleWorkingH: cycle, medianFirstReviewWorkingH: review } = summary.headline;
  if (summary.total === 0) return "No pull requests logged yet.";
  const note = `${summary.awaitingReview === null ? NO_REVIEW_RECORDED : ""}${notUpToDate(summary)}`;
  if (summary.toFirstReview.notHalf) {
    const merge = cycle === null ? "" : `. Half merge within ${workingHours(cycle)}`;
    return `${notHalfText(summary.toFirstReview, "review")}${merge}.${note}`;
  }
  if (review === null && summary.toMerge.notHalf) {
    return `${notHalfText(summary.toMerge, "merge")}.${note}`;
  }
  if (cycle === null && review === null) {
    const more = needMore(summary.merged, "average");
    return `Log ${more} more merged pull request${more === 1 ? "" : "s"} to see the typical review time.`;
  }
  const head =
    review !== null && cycle !== null
      ? `Half of pull requests get a first review within ${workingHours(review)} and merge within ${formatReviewHours(cycle)}`
      : review !== null
        ? `Half of pull requests get a first review within ${workingHours(review)}`
        : `Half of pull requests merge within ${workingHours(cycle as number)}`;
  const small = summary.bySize.find((b) => b.band === "small")?.medianCycleWorkingH ?? null;
  const large = summary.bySize.find((b) => b.band === "large")?.medianCycleWorkingH ?? null;
  const ratio = small !== null && large !== null && small > 0 ? large / small : null;
  const tail =
    ratio !== null && ratio >= 1.5
      ? `; large ones take ${formatReviewHours(ratio)}× longer to merge than small ones`
      : "";
  const merges = summary.toMerge.notHalf ? ` ${notHalfText(summary.toMerge, "merge")}.` : "";
  return `${head}${tail}.${merges}${note}`;
}

/* ── Drafts ────────────────────────────────────────────────────────────── */

export type SampleField =
  | "author"
  | "prNumber"
  | "openedAt"
  | "firstReviewAt"
  | "mergedAt"
  | "reviewerCount"
  | "commentCount"
  | "linesChanged"
  | "description";

/** The fields in the form's order: the order errors are listed in. */
export const SAMPLE_FIELDS: readonly SampleField[] = [
  "prNumber",
  "author",
  "openedAt",
  "firstReviewAt",
  "mergedAt",
  "reviewerCount",
  "commentCount",
  "linesChanged",
  "description",
];

/** A draft's errors as one line naming each field ("openedAt: …"), for an agent or an import row. */
export function sampleErrorMessage(errors: FormErrors<SampleField>): string {
  return SAMPLE_FIELDS.filter((f) => errors[f])
    .map((f) => `${f}: ${errors[f]}`)
    .join(" ");
}

export interface SampleDraft {
  author?: string | null;
  prNumber?: string | null;
  openedAt?: string | null;
  firstReviewAt?: string | null;
  mergedAt?: string | null;
  reviewerCount?: string | number | null;
  commentCount?: string | number | null;
  linesChanged?: string | number | null;
  description?: string | null;
}

const COUNT_FIELDS = [
  ["reviewerCount", "Enter the number of reviewers."],
  ["commentCount", "Enter the number of review comments."],
  ["linesChanged", "Enter the lines changed."],
] as const;

/**
 * Why a PR draft can't be saved, the one rule for the page's form, its
 * import and the agent: an author; an openedAt; firstReviewAt and mergedAt
 * optional, in the order opened ≤ first review ≤ merged, none after `now`
 * (a wall-clock "YYYY-MM-DDTHH:MM"); whole counts of 0 or more. With
 * `existing`, a PR number one of those samples holds (prKey) is an error
 * too: the page's form. The number the one being edited (`editingId`) has
 * already is left alone, so a PR logged twice can still be corrected. The
 * agent leaves it out and answers a duplicate with the PR that holds it.
 */
export function sampleErrors(
  draft: SampleDraft,
  now: string,
  { existing = [], editingId }: { existing?: readonly PrSample[]; editingId?: string } = {}
): FormErrors<SampleField> {
  const errors: FormErrors<SampleField> = {};
  const author = cleanAuthor(draft.author ?? "");
  if (!author) errors.author = "Enter who opened the pull request.";
  else if (author.length > REVIEW_AUTHOR_MAX) {
    errors.author = `Keep the author to ${REVIEW_AUTHOR_MAX} characters.`;
  }
  const pr = (draft.prNumber ?? "").trim();
  const key = prKey(pr);
  const own = prKey(existing.find((s) => s.id === editingId)?.prNumber);
  if (pr.length > REVIEW_PR_NUMBER_MAX) {
    errors.prNumber = `Keep the PR number to ${REVIEW_PR_NUMBER_MAX} characters.`;
  } else if (key && key !== own && existing.some((s) => prKey(s.prNumber) === key)) {
    errors.prNumber = `Already logged: PR ${pr}.`;
  }
  if ((draft.description ?? "").trim().length > REVIEW_DESCRIPTION_MAX) {
    errors.description = `Keep the description to ${REVIEW_DESCRIPTION_MAX} characters.`;
  }
  const latest = point(now);
  const time = (field: "openedAt" | "firstReviewAt" | "mergedAt", required: string | null) => {
    const raw = (draft[field] ?? "").trim();
    if (!raw) {
      if (required) errors[field] = required;
      return null;
    }
    const m = point(raw);
    if (m === null) {
      errors[field] = "Enter a date and time as YYYY-MM-DDTHH:MM.";
      return null;
    }
    if (latest !== null && difference(m, latest) > 0) {
      errors[field] = "That's in the future.";
      return null;
    }
    return m;
  };
  const opened = time("openedAt", "Enter when it was opened.");
  const review = time("firstReviewAt", null);
  const merged = time("mergedAt", null);
  if (opened !== null && merged !== null && difference(merged, opened) < 0) {
    errors.mergedAt = "It can't be merged before it was opened.";
  }
  if (review !== null) {
    if (opened !== null && difference(review, opened) < 0) {
      errors.firstReviewAt = "The first review can't come before it was opened.";
    } else if (merged !== null && difference(review, merged) > 0) {
      errors.firstReviewAt = "The first review can't come after the merge.";
    }
  }
  for (const [field, blank] of COUNT_FIELDS) {
    const n = parseNumber(draft[field] ?? undefined);
    if (n === undefined) errors[field] = blank;
    else if (!Number.isInteger(n) || n < 0) errors[field] = "Enter a whole number of 0 or more.";
  }
  return errors;
}

/**
 * A checked draft as the sample to store: the author without "@", times as
 * wall-clock (`localize` as toWallClock), blank optional fields left out.
 * An open one is stamped with `now` (wall-clock), the time it was last known
 * to be open, never before what it records. Call it only once sampleErrors
 * found nothing.
 */
export function sampleFromDraft(
  draft: SampleDraft,
  id: string,
  { localize = false, now }: { localize?: boolean; now?: string } = {}
): PrSample {
  const opt = (v: string | null | undefined) => {
    const t = (v ?? "").trim();
    return t ? t : undefined;
  };
  const firstReviewAt = reviewStamp(opt(draft.firstReviewAt), localize) ?? undefined;
  const mergedAt = reviewStamp(opt(draft.mergedAt), localize) ?? undefined;
  const prNumber = opt(draft.prNumber);
  const description = opt(draft.description);
  const openedAt = reviewStamp(draft.openedAt, localize) as string;
  const stamp = mergedAt ? null : reviewStamp(now);
  const openAsOf =
    stamp &&
    [openedAt, firstReviewAt].reduce<string>(
      (last, t) => (t && difference(point(t)!, point(last)!) > 0 ? t : last),
      stamp
    );
  return {
    id,
    author: cleanAuthor(draft.author ?? ""),
    openedAt,
    reviewerCount: Number(parseNumber(draft.reviewerCount ?? undefined)),
    commentCount: Number(parseNumber(draft.commentCount ?? undefined)),
    linesChanged: Number(parseNumber(draft.linesChanged ?? undefined)),
    ...(prNumber ? { prNumber } : {}),
    ...(firstReviewAt ? { firstReviewAt } : {}),
    ...(mergedAt ? { mergedAt } : {}),
    ...(openAsOf ? { openAsOf } : {}),
    ...(description ? { description } : {}),
  };
}

/** A new sample's id. */
export function newSampleId(): string {
  return `pr_${nanoid(8)}`;
}

/* ── CSV import ────────────────────────────────────────────────────────── */

/** The columns an import reads, by headerKey; the first name of each is the documented one. */
const CSV_COLUMNS: Record<SampleField, readonly string[]> = {
  prNumber: ["prnumber", "pr", "number"],
  author: ["author"],
  openedAt: ["openedat", "opened"],
  firstReviewAt: ["firstreviewat", "firstreview"],
  mergedAt: ["mergedat", "merged"],
  reviewerCount: ["reviewercount", "reviewers"],
  commentCount: ["commentcount", "comments"],
  linesChanged: ["lineschanged", "lines"],
  description: ["description"],
};

/**
 * The columns every version of the page's own CSV export has had so far:
 * an import knows its file by them (lib/utils/csv `ownRows`).
 */
export const REVIEW_CSV_HEADERS = [
  "PR Number",
  "Author",
  "Opened At",
  "First Review At",
  "Merged At",
  "Hours to first review (working)",
  "Cycle hours (working)",
  "Cycle hours (elapsed)",
  "Reviewer Count",
  "Comment Count",
  "Lines Changed",
  "Description",
];

const REQUIRED_COLUMNS: readonly SampleField[] = [
  "author",
  "openedAt",
  "reviewerCount",
  "commentCount",
  "linesChanged",
];

/** A headerless file's columns, in the order the old page documented (first review last). */
const POSITIONAL: readonly SampleField[] = [
  "prNumber",
  "author",
  "openedAt",
  "mergedAt",
  "reviewerCount",
  "commentCount",
  "linesChanged",
  "description",
  "firstReviewAt",
];

/** GitHub's and GitLab's columns for a PR closed, merged or not: when, or whether (true or false). */
const CLOSED_COLUMNS = ["closedat", "closed"];
/** The page's own CSV: when an open PR was last known to be open. */
const OPEN_AS_OF_COLUMN = "openasof";

export interface ReviewCsvResult {
  /**
   * The rows that passed, ready to store. One for a PR logged as open keeps
   * that PR's id: it replaces the row (`updates` counts them).
   */
  samples: PrSample[];
  /** How many of `samples` bring an open logged PR up to date. */
  updates: number;
  /** Rows left out because the PR was closed without merging (saysClosed, and its mergedAt is blank). */
  closed: number;
  /**
   * PRs logged as open that the file says were closed without merging. The
   * import takes them out: left in the log, each would wait for good.
   */
  removals: PrSample[];
  /** One per row that didn't (by its line in the file), or for the file as a whole (row 0 / the header's line). */
  errors: { row: number; message: string }[];
  /** Rows skipped because their PR number is logged as merged already or came earlier in the file. */
  duplicates: { row: number; prNumber: string }[];
  /** Data rows past REVIEW_IMPORT_MAX that weren't read. */
  notRead: number;
}

/**
 * Whether a closedAt or closed cell says the PR was closed: "true", or a
 * time that can be right, from its opening (`openedAt`, or that day for a
 * date alone) to `latest`. "false", "-" or a date out of order doesn't.
 */
function saysClosed(
  cell: string | undefined,
  openedAt: string,
  latest: string,
  localize: boolean
): boolean {
  const text = (cell ?? "").trim();
  if (text.toLowerCase() === "true") return true;
  const at = reviewStamp(text, localize);
  const from = text.length === 10 ? openedAt.slice(0, 10) : openedAt;
  return at !== null && elapsedHours(from, at) !== null && elapsedHours(at, latest) !== null;
}

/**
 * Pull requests from a pasted or uploaded CSV (comma, tab or semicolon).
 * With a header row the columns go by name (any order; "Opened at",
 * "opened_at" and "openedAt" all match); without one, by position. A row
 * is imported only when it passes sampleErrors: a blank number is an
 * error, never 0, and dates must read and be in order. Pasting an export
 * again brings the open PRs up to date: a row whose PR (prKey) is logged as
 * open replaces it, keeping its id and what the row leaves blank; one logged
 * as merged is skipped. The page's own CSV brings nothing newer: its "Open as
 * of" column is the stamp then. Options: `existing` samples, `now`
 * (wall-clock) to refuse future times and to stamp the open PRs, `localize`
 * zone-suffixed times (true in the browser), `newId` for the ids.
 */
export function parseReviewCsv(
  csv: string,
  {
    existing = [],
    now,
    localize = false,
    newId = newSampleId,
  }: {
    existing?: readonly PrSample[];
    now?: string;
    localize?: boolean;
    newId?: () => string;
  } = {}
): ReviewCsvResult {
  const result: ReviewCsvResult = {
    samples: [],
    updates: 0,
    closed: 0,
    removals: [],
    errors: [],
    duplicates: [],
    notRead: 0,
  };
  const rows = parseCsvRows(csv ?? "", sniffDelimiter(csv ?? ""));
  if (rows.length === 0) return result;
  const keys = rows[0].cells.map(headerKey);
  const hasHeader = keys.includes("author") || keys.includes("openedat") || keys.includes("opened");
  const index: Partial<Record<SampleField, number>> = {};
  if (hasHeader) {
    for (const field of Object.keys(CSV_COLUMNS) as SampleField[]) {
      const k = keys.findIndex((key) => CSV_COLUMNS[field].includes(key));
      if (k >= 0) index[field] = k;
    }
    const missing = REQUIRED_COLUMNS.filter((f) => index[f] === undefined);
    if (missing.length > 0) {
      result.errors.push({
        row: rows[0].line,
        message: `The header has no ${missing.join(", ")} column${missing.length === 1 ? "" : "s"}.`,
      });
      return result;
    }
  } else {
    POSITIONAL.forEach((f, k) => (index[f] = k));
  }
  const body = hasHeader ? ownRows(rows, REVIEW_CSV_HEADERS).slice(1) : rows;
  result.notRead = Math.max(0, body.length - REVIEW_IMPORT_MAX);
  // Without a mergedAt column a merged PR would read as closed without merging.
  const closedAt =
    hasHeader && index.mergedAt !== undefined
      ? keys.flatMap((key, k) => (CLOSED_COLUMNS.includes(key) ? [k] : []))
      : [];
  const asOfAt = hasHeader ? keys.indexOf(OPEN_AS_OF_COLUMN) : -1;
  // A log can hold "#412" open and "412" merged: the open one comes last, so
  // it is the one a row brings up to date.
  const logged = new Map(
    [...existing]
      .sort((a, b) => Number(isOpen(a)) - Number(isOpen(b)))
      .flatMap((s): [string, PrSample][] => {
        const key = prKey(s.prNumber);
        return key ? [[key, s]] : [];
      })
  );
  const seen = new Set<string>();
  // Far in the future by default, so nothing is refused for being after "now".
  const latest = (now && localize ? withLocalOffset(now) : now) ?? "9999-12-31T23:59";
  for (const row of body.slice(0, REVIEW_IMPORT_MAX)) {
    if (!hasHeader && row.cells.length < 7) {
      result.errors.push({
        row: row.line,
        message:
          "Expected at least 7 columns: prNumber, author, openedAt, mergedAt, reviewerCount, commentCount, linesChanged.",
      });
      continue;
    }
    const cell = (f: SampleField) => {
      const k = index[f];
      return k === undefined ? "" : (row.cells[k] ?? "").trim();
    };
    // Times are localised before they are checked, so the order is judged
    // on the values stored; one that can't be read stays as typed for its error.
    const time = (f: "openedAt" | "firstReviewAt" | "mergedAt") => {
      const raw = cell(f);
      return raw ? (reviewStamp(raw, localize) ?? raw) : raw;
    };
    const draft: SampleDraft = {
      prNumber: cell("prNumber"),
      author: cell("author"),
      openedAt: time("openedAt"),
      firstReviewAt: time("firstReviewAt"),
      mergedAt: time("mergedAt"),
      reviewerCount: cell("reviewerCount"),
      commentCount: cell("commentCount"),
      linesChanged: cell("linesChanged"),
      description: cell("description"),
    };
    const message = sampleErrorMessage(sampleErrors(draft, latest));
    if (message) {
      result.errors.push({ row: row.line, message });
      continue;
    }
    const prNumber = (draft.prNumber ?? "").trim();
    const key = prKey(prNumber);
    const before = key ? logged.get(key) : undefined;
    if (key && (seen.has(key) || (before && !isOpen(before)))) {
      result.duplicates.push({ row: row.line, prNumber });
      continue;
    }
    if (key) seen.add(key);
    const openedAt = draft.openedAt as string;
    if (
      !draft.mergedAt &&
      closedAt.some((k) => saysClosed(row.cells[k], openedAt, latest, localize))
    ) {
      if (before) result.removals.push(before);
      else result.closed += 1;
      continue;
    }
    const written = asOfAt < 0 ? null : reviewStamp(row.cells[asOfAt], localize);
    const asOf =
      written !== null && elapsedHours(written, latest) !== null
        ? written
        : localize && now && point(openedAt)?.offset != null
          ? latest
          : now;
    if (!before) {
      result.samples.push(sampleFromDraft(draft, newId(), { now: asOf }));
      continue;
    }
    const next = updatedSample(before, draft, latest, asOf);
    if (sameSample(before, next)) {
      result.duplicates.push({ row: row.line, prNumber });
      continue;
    }
    result.updates += 1;
    result.samples.push(next);
  }
  return result;
}

const sameSample = (a: PrSample, b: PrSample) =>
  ([...Object.keys(a), ...Object.keys(b)] as (keyof PrSample)[]).every((k) => a[k] === b[k]);

/** Whether a stored PR is still open: no merge recorded. */
export const isOpen = (s: PrSample) => (s.mergedAt ?? "").trim() === "";

/**
 * An open logged PR brought up to date by an import row known as of `asOf`:
 * what the row leaves blank stays, and so do its number as typed and a later
 * stamp it has already.
 */
function updatedSample(
  before: PrSample,
  row: SampleDraft,
  latest: string,
  asOf: string | undefined
): PrSample {
  const had = reviewStamp(before.openAsOf);
  const now = had !== null && (!asOf || elapsedHours(had, asOf) === null) ? had : asOf;
  const fresh: SampleDraft = { ...row, prNumber: before.prNumber };
  const kept: SampleDraft = {
    ...fresh,
    firstReviewAt: row.firstReviewAt || before.firstReviewAt,
    description: row.description || before.description,
  };
  // A review logged by hand that doesn't fit the row's own dates gives way to the row.
  const fits = Object.keys(sampleErrors(kept, latest)).length === 0;
  return sampleFromDraft(fits ? kept : fresh, before.id, { now });
}
