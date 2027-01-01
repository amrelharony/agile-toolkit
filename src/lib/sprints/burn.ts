/**
 * One sprint's burn: the points in scope, done and left on each day of the
 * sprint, the ideal line on the team's working days, and where the sprint
 * stands against it. Burndown, Burnup, the Sprint cockpit and their agent
 * actions (`tool.burndown.status`, `tool.burnup.status`) all read it, so a
 * chart, a tile, a verdict and an agent quote the same numbers. Pure.
 *
 * Where the numbers come from (`BurnSource`) is the rule every delivery
 * chart shares (./progress remainingToday):
 *
 *   - "stories": the sprint has pointed stories. A day's scope is the points
 *     of the stories in the sprint that day: their sprint moves
 *     (Story.sprintHistory) say when each joined and left, and a story
 *     without them counts from day 0. Its done points are those of the
 *     stories in Done at the end of that day (lib/flow stageOn, from the
 *     status history), so a story done on day d counts from day d, one done
 *     and reopened stops counting, and one done after the last day counts
 *     on it. A story removed while open lowers the scope, not as burn.
 *     Moves made before the work began (the first day a story in the sprint
 *     was past To do) are the plan: they read as the scope on day 0, so a
 *     sprint whose dates were set after its stories were planned in (it can
 *     be backdated) doesn't read its planning as scope added.
 *   - "log": no pointed stories, but the typed daily log (SprintSeries) has
 *     a reading on or before today: Burndown's remaining, Burnup's done and
 *     scope, each worked out from the other where only one was typed.
 *   - "none": neither yet.
 *
 * A closed sprint is read from its log, as it was recorded: closing can
 * move its unfinished stories on, so the board no longer holds what it
 * committed. Without a log (a team that only used the board never types
 * one) it is read off its board when the stories' sprint moves can rebuild
 * it, and asking for "stories" (`prefer`) shows that board anyway.
 *
 * Days are calendar days: day 0 is the start date and the last day is the
 * end date, as the log is stored and "Day N of L" reads. The ideal line, the
 * gap and the projections count the team's working days (a WorkingCalendar
 * from the cadence): the ideal stays flat over weekends and holidays and
 * reaches 0 on the last day. A day's actual is the state at the end of it,
 * compared with the ideal for that day, as the cockpit always has.
 */

import type { Sprint, SprintSeries, Story } from "@/lib/stores/workspace-types";
import { SPRINT_WORKFLOW, stageOf, stageOn, storyItems, type FlowItem } from "@/lib/flow";
import { countWorkingDays, isoDayNumber, isWorkingDay, type WorkingCalendar } from "./calendar";
import { points } from "./hub-view";
import {
  completionPct,
  doneForPace,
  gap as gapOf,
  gapLabel as gapLabelOf,
  noProjectionWords,
  noProjectionYet,
  paceScope,
  projectFinish,
  startsFromPlan,
  type DayReading,
  type NoProjection,
  type Point,
} from "./metrics";
import { addPoints, hasStoryPoints, storyPoints } from "./plan";
import { hasBoardEstimates, remainingToday, storyProgress } from "./progress";
import {
  completedAt,
  dayDate,
  dayEntry,
  dayForDate,
  elapsedWorkingDays,
  finishDayFor,
  hasSyntheticDates,
  idealLine,
  idealRemainingAt,
  localDay,
  plannedStart,
  remainingAt,
  scopeAt,
  sprintLengthDays,
  sprintWorkingDays,
} from "./series";

const round1 = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Behind by 3 points" → "behind by 3 points", for the middle of a sentence. */
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Where a sprint's burn is read from: its pointed stories, the typed daily log, or nothing yet. */
export type BurnSource = "stories" | "log" | "none";

/**
 * Where one day's "points left" came from: the board, typed in Burndown,
 * worked out from what Burnup typed, or (day 0 of the log) the plan.
 */
export type BurnFrom = "stories" | "typed" | "derived" | "plan";

/** Where today is: before the first day, in the sprint, after the last day, or unknown (no dates). */
export type BurnPhase = "before" | "running" | "over" | "undated";

/** Why the team doesn't work on a day, or null on a working day. */
export type BurnOff = "weekend" | "holiday" | null;

export interface BurnDay {
  /** Calendar day: 0 is the start date. */
  day: number;
  /** "YYYY-MM-DD", or null when the sprint has no real dates. */
  date: string | null;
  /** The team works that day (always true while the ideal counts calendar days). */
  working: boolean;
  off: BurnOff;
  /** The ideal points left for the day, on working days, to one decimal. */
  ideal: number;
  /** Points left at the end of the day; null on a day not reached or not logged. */
  remaining: number | null;
  /**
   * `remaining` against the ideal line that day (lib/sprints/metrics gap,
   * positive behind), worked out from the exact ideal, not the rounded one,
   * so a chart's text, a prompt and the tiles quote one gap; null with no
   * `remaining`.
   */
  gap: number | null;
  /** Points done by the end of the day; null on a day not reached or not logged. */
  done: number | null;
  /** `done` was typed on Burnup, not worked out from the points left. */
  doneTyped?: boolean;
  /** Points in scope that day; null on a day the board hasn't reached. */
  scope: number | null;
  /** Points that joined the scope that day (0 on day 0: that is the starting scope). */
  added: number;
  /** Points that left the scope that day. */
  removed: number;
  /** Where `remaining` came from; null when it is null. */
  from: BurnFrom | null;
  /** The day's note in the shared log. */
  note?: string;
  /** Burndown's "scope changed this day" flag in the log. */
  scopeChangeFlag?: boolean;
}

export interface BurnSeries {
  source: BurnSource;
  /** What each source holds: pointed stories on the board, readings in the typed log. */
  available: { stories: boolean; log: boolean };
  /** The points the ideal line starts from: the commitment, else the starting scope. */
  base: number;
  /** The last day's number (the end date). */
  lengthDays: number;
  /** Working days in the sprint: the ideal line's length. */
  workingDays: number;
  /** Whether the ideal line runs on working days (a calendar, real dates, a working day in it). */
  onWorkingDays: boolean;
  /** The calendar the ideal line ran on (absent: calendar days), so the status reads the same. */
  calendar?: WorkingCalendar;
  /** Today's calendar day, when today falls inside the sprint. */
  todayDay: number | null;
  /** Today's calendar day however far outside the sprint (negative before it); null without dates. */
  todayAt: number | null;
  phase: BurnPhase;
  /** The last day read: today, the last day once it is over, or the log's latest reading. */
  lastDay: number | null;
  /** The sprint has real dates, so its days can be placed. */
  dated: boolean;
  /** Days 0 … lengthDays. */
  days: BurnDay[];
  /** The sprint's planned points (its commitment). */
  committed: number;
  /** Scope on day 0. */
  initialScope: number;
  /** Scope on the last day read (the board's now, before the sprint starts). */
  scopeNow: number;
  /** Points added after day 0, up to the last day read. */
  scopeAdded: number;
  /** Points removed after day 0, up to the last day read. */
  scopeRemoved: number;
  /** Points done on the last day read; null when nothing says. */
  done: number | null;
  /** Points left on the last day read; null when nothing says. */
  remaining: number | null;
  /** Open stories in the sprint without points: the board's "left" leaves them out. */
  unpointedOpen: number;
  /** Stories explicitly sized at zero that have not moved to Done yet. */
  openZero?: number;
  /** Done stories with no done date (from before the board kept one): counted from day 0. */
  undatedDone: number;
  /** Stories in the sprint with no record of joining it: counted from day 0. */
  unknownJoin: number;
  /** Stories in the sprint now, and how many of them are done. */
  storyCount: number;
  doneCount: number;
}

export interface BurnInput {
  sprint: Sprint;
  series: SprintSeries | undefined;
  stories: readonly Story[];
  /**
   * The team's working days (cadenceCalendar of the cadence). Absent, every
   * calendar day counts, the convention the log had before working days.
   */
  calendar?: WorkingCalendar;
  /** YYYY-MM-DD, local. */
  today: string;
  /** Show this source when it holds anything (a page's switch); absent, the rule decides. */
  prefer?: "stories" | "log";
  /**
   * Read a closed sprint only as it was recorded, from its log, never off
   * its board (the cockpit, whose tiles quote the points confirmed at the
   * close). Absent, a closed sprint without a log reads its board when the
   * stories' sprint moves can rebuild it.
   */
  recordedOnly?: boolean;
}

/** The line the ideal burndown starts from: the commitment, else the scope on day 0. */
export function idealBase(sprint: Pick<Sprint, "pointsPlanned">, initialScope: number): number {
  return sprint.pointsPlanned > 0 ? sprint.pointsPlanned : initialScope;
}

/**
 * Open stories in `sprintId` without points (as the Refinement card counts
 * them). The board's "points left" leaves them out, so while there are any
 * it is only a floor: the pages say so, and never read the sprint as
 * finished or in a success tone.
 */
export function openUnpointed(stories: readonly Story[], sprintId: string): number {
  return stories.filter((s) => s.sprintId === sprintId && s.status !== "done" && !hasStoryPoints(s))
    .length;
}

/* ── Calendar ─────────────────────────────────────────────────────────── */

/** Whether the ideal line runs on `calendar`'s working days for this sprint (series.ts's rule). */
function runsOnWorkingDays(sprint: Sprint, calendar: WorkingCalendar | undefined): boolean {
  if (!calendar || hasSyntheticDates(sprint)) return false;
  const start = isoDayNumber(sprint.startDate) as number;
  return countWorkingDays(start, start + sprintLengthDays(sprint), calendar) > 0;
}

/** Why the team is off on `date` under `calendar` (null without one: every day counts). */
function offOf(date: string | null, calendar: WorkingCalendar | undefined): BurnOff {
  if (!calendar || !date || isWorkingDay(date, calendar)) return null;
  const n = isoDayNumber(date) as number;
  const weekday = (((n + 4) % 7) + 7) % 7;
  return calendar.workingDays.includes(weekday) ? "holiday" : "weekend";
}

/* ── The board ────────────────────────────────────────────────────────── */

/** A stretch of days a story was in the sprint: from `join` up to, not including, `left`. */
interface Stay {
  join: number;
  /** When on its day it joined (ms), or null: no move, or one with no time of day. */
  joinAt: number | null;
  /** null: still in it at the end (or now). */
  left: number | null;
  /** When on its day it left (ms), or null as for `joinAt`. */
  leftAt: number | null;
  points: number;
}

/** The moment of a stamp, or null for a plain "YYYY-MM-DD" (no time of day to order it by). */
function momentOf(at: string): number | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) ? t : null;
}

/** The story's sprint moves that can be read (a hand edit or an older client may store others). */
function sprintMoves(story: Story): NonNullable<Story["sprintHistory"]> {
  const raw: unknown = story.sprintHistory;
  return Array.isArray(raw)
    ? (raw as NonNullable<Story["sprintHistory"]>).filter(
        (c) => c !== null && typeof c === "object" && typeof c.at === "string"
      )
    : [];
}

const clampDay = (d: number, length: number) => Math.min(length, Math.max(0, d));

/**
 * When `story` was in `sprint`, as day numbers, from its sprint moves. A
 * move out at the close (a carry-over), or after the last day of a sprint
 * since closed (Sprint Planning's carry-over isn't flagged), leaves it in
 * scope to the end, as this sprint's unfinished work. While an ended sprint
 * is still open its last day is the board now, as its done points are
 * (`boardDays`), so a story moved out since leaves on the last day. A story
 * in the sprint now with no recorded join counts from day 0. A stretch that
 * ended weighs the points recorded with the move out; the one it is in now,
 * its points now, so the last day matches the board.
 */
function staysOf(
  story: Story,
  sprint: Sprint,
  length: number
): { stays: Stay[]; knownJoin: boolean } {
  const stays: Stay[] = [];
  const closed = sprint.status === "completed";
  let open: { join: number; joinAt: number | null } | null = null;
  let knownJoin = false;
  for (const c of sprintMoves(story)) {
    const date = localDay(c.at);
    const day = date === null ? null : dayForDate(sprint, date);
    if (day === null) continue;
    if (c.from === sprint.id) {
      const left = c.carriedOver || (day > length && closed) ? null : clampDay(day, length);
      const pts = typeof c.points === "number" && Number.isFinite(c.points) ? c.points : null;
      stays.push({
        join: open ? open.join : 0,
        joinAt: open ? open.joinAt : null,
        left,
        leftAt: left === null ? null : momentOf(c.at),
        points: pts ?? storyPoints(story),
      });
      if (open) knownJoin = true;
      open = null;
    }
    if (c.sprintId === sprint.id && !open) {
      open = { join: clampDay(day, length), joinAt: momentOf(c.at) };
    }
  }
  if (story.sprintId === sprint.id) {
    if (open) knownJoin = true;
    stays.push({
      join: open ? open.join : 0,
      joinAt: open ? open.joinAt : null,
      left: null,
      leftAt: null,
      points: storyPoints(story),
    });
  }
  return { stays, knownJoin };
}

interface Member {
  story: Story;
  item: FlowItem;
  stays: Stay[];
}

/**
 * The stories on the sprint's board: those in it now and those that left
 * it while it ran (lib/flow storyItems), with the stretches each was in it.
 */
function membersOf(sprint: Sprint, stories: readonly Story[]) {
  const length = sprintLengthDays(sprint);
  const byId = new Map(stories.map((s) => [s.id, s]));
  const members: Member[] = [];
  let unknownJoin = 0;
  // Example rows count too: the board's own numbers (storyProgress) don't skip them.
  for (const item of storyItems(stories, { sprint, includeExamples: true })) {
    const story = byId.get(item.id);
    if (!story) continue;
    const { stays, knownJoin } = staysOf(story, sprint, length);
    if (stays.length === 0) continue;
    if (!knownJoin && story.sprintId === sprint.id) unknownJoin++;
    members.push({ story, item, stays });
  }
  return { members, unknownJoin };
}

/** Whether any of the sprint's stories recorded a move into or out of it. */
function hasSprintMoves(sprint: Sprint, members: readonly Member[]): boolean {
  return members.some((m) =>
    sprintMoves(m.story).some((c) => c.sprintId === sprint.id || c.from === sprint.id)
  );
}

function stayOn(stays: readonly Stay[], day: number): Stay | null {
  for (const s of stays) if (s.join <= day && (s.left === null || day < s.left)) return s;
  return null;
}

/**
 * The stay that was in the sprint at moment `t` of day `day`. A move that
 * day with no time of day reads as at its end, as `stayOn` reads it.
 */
function stayAt(stays: readonly Stay[], day: number, t: number): Stay | null {
  for (const s of stays) {
    const joined = s.join < day || (s.join === day && (s.joinAt === null || s.joinAt <= t));
    const gone =
      s.left !== null && (s.left < day || (s.left === day && (s.leftAt === null || s.leftAt <= t)));
    if (joined && !gone) return s;
  }
  return null;
}

interface BoardDays {
  scope: number[];
  done: number[];
  added: number[];
  removed: number[];
  undatedDone: number;
}

const queued = (stage: string | null) =>
  stage === null || stageOf(SPRINT_WORKFLOW, stage)?.kind === "queue";

/**
 * The first day of days 0 … `last` a story in the sprint that day was past
 * To do (in progress, in review or done): the day the work began. Until
 * then the team was still planning, so the stories that joined or left by
 * then make the scope it started with. `last` when no work has begun yet.
 */
function workBeganOn(
  members: readonly Member[],
  last: number,
  stageAt: (item: FlowItem, day: number) => string | null
): number {
  for (let day = 0; day < last; day++) {
    if (members.some((m) => stayOn(m.stays, day) && !queued(stageAt(m.item, day)))) return day;
  }
  return Math.max(0, last);
}

/**
 * The moment on day `began` (its date `date`) the work began: the earliest
 * time a story in the sprint at the end of that day was both in it and past
 * To do. Null when none was (the work hasn't begun yet) or no move that day
 * has a time of day to say when.
 */
function workBeganAt(
  members: readonly Member[],
  began: number,
  date: string | null,
  stageAt: (item: FlowItem, day: number) => string | null
): number | null {
  if (date === null) return null;
  let first = Infinity;
  for (const m of members) {
    const stay = stayOn(m.stays, began);
    if (!stay || queued(stageAt(m.item, began))) continue;
    // When it joined, if that day; -Infinity if it was in the sprint before.
    const joined = stay.join < began ? -Infinity : stay.joinAt;
    // When it first moved past To do that day; -Infinity if it already was.
    const today = m.item.moves.filter((mv) => localDay(mv.at) === date);
    const step = today.find((mv) => !queued(mv.to));
    const started =
      !step || (today[0].from !== undefined && !queued(today[0].from))
        ? -Infinity
        : momentOf(step.at);
    if (joined === null || started === null) continue;
    first = Math.min(first, Math.max(joined, started));
  }
  return Number.isFinite(first) ? first : null;
}

/**
 * The board's scope and done points for days 0 … `last`. `pastEnd`: today
 * is after the last day, so the last day counts what is done now (a story
 * done after the end still counts on it). The days before the work began
 * (`workBeganOn`) read the scope as it stood when it began (`workBeganAt`),
 * so planning isn't scope added, and what joins later that day is.
 */
function boardDays(
  sprint: Sprint,
  members: readonly Member[],
  last: number,
  pastEnd: boolean
): BoardDays {
  const length = sprintLengthDays(sprint);
  const n = Math.max(0, last + 1);
  const zeros = () => new Array<number>(n).fill(0);
  const out: BoardDays = {
    scope: zeros(),
    done: zeros(),
    added: zeros(),
    removed: zeros(),
    undatedDone: 0,
  };
  const stageAt = (item: FlowItem, day: number): string | null => {
    if (day === length && pastEnd) return item.stage;
    const date = dayDate(sprint, day);
    return date === null ? null : stageOn(item, date);
  };
  const began = n > 0 ? workBeganOn(members, last, stageAt) : 0;
  // The moment that day it began (not on a past-the-end day read as the board now).
  const beganAt =
    n > 0 && !(pastEnd && began === length)
      ? workBeganAt(members, began, dayDate(sprint, began), stageAt)
      : null;
  // The membership a day reads: the days before the work began, the plan as
  // it stood when it began, so a story that joins or leaves later that day
  // is scope added or removed on it (audit V3 J07); without that moment, as
  // it stood at the end of that day.
  const stayFor = (stays: readonly Stay[], day: number) =>
    day < began && beganAt !== null
      ? stayAt(stays, began, beganAt)
      : stayOn(stays, Math.max(day, began));
  for (const { item, stays } of members) {
    let counted = false;
    for (let day = 0; day < n; day++) {
      const stay = stayFor(stays, day);
      const before = day > 0 ? stayFor(stays, day - 1) : null;
      if (day > 0 && stay && !before) out.added[day] = addPoints(out.added[day], stay.points);
      if (day > 0 && !stay && before) out.removed[day] = addPoints(out.removed[day], before.points);
      if (!stay) continue;
      out.scope[day] = addPoints(out.scope[day], stay.points);
      const stage = stageAt(item, day);
      if (stage === "done") {
        out.done[day] = addPoints(out.done[day], stay.points);
        counted = true;
      }
    }
    // Done with nothing to date it: it reads as done from the day it arrived.
    if (counted && item.stage === "done" && !item.moves.some((m) => m.to === "done")) {
      out.undatedDone++;
    }
  }
  return out;
}

/* ── The log ──────────────────────────────────────────────────────────── */

interface LogDay {
  remaining: number | null;
  done: number | null;
  from: BurnFrom | null;
  /** Burndown's remaining or Burnup's done was typed that day. */
  reading: boolean;
}

/**
 * One day of the typed log: Burndown's remaining, else Burnup's done worked
 * out as remaining, else (day 0) the scope it started with; done the other
 * way round (./series remainingAt, completedAt).
 */
function logDay(sprint: Sprint, series: SprintSeries | undefined, day: number): LogDay {
  const typed = dayEntry(series, day)?.remaining ?? null;
  const derived = typed === null ? remainingAt(sprint, series, day) : null;
  const plan =
    day === 0 && typed === null && derived === null ? plannedStart(sprint, series) : null;
  return {
    remaining: typed ?? derived ?? plan,
    done: completedAt(sprint, series, day) ?? (plan !== null ? 0 : null),
    from: typed !== null ? "typed" : derived !== null ? "derived" : plan !== null ? "plan" : null,
    reading: typed !== null || derived !== null,
  };
}

/* ── The series ───────────────────────────────────────────────────────── */

interface Base {
  lengthDays: number;
  dated: boolean;
  todayDay: number | null;
  todayAt: number | null;
  phase: BurnPhase;
  onWorkingDays: boolean;
  calendar?: WorkingCalendar;
  available: BurnSeries["available"];
}

/** What both sources share: where today is, the calendar, the board's members, what's available. */
function prepare(input: BurnInput) {
  const { sprint, series, stories, calendar, today } = input;
  const lengthDays = sprintLengthDays(sprint);
  const dated = !hasSyntheticDates(sprint);
  const todayAt = dated ? dayForDate(sprint, today) : null;
  const todayDay = todayAt !== null && todayAt >= 0 && todayAt <= lengthDays ? todayAt : null;
  const phase: BurnPhase =
    todayAt === null
      ? "undated"
      : todayAt < 0
        ? "before"
        : todayAt > lengthDays
          ? "over"
          : "running";
  const onWorkingDays = runsOnWorkingDays(sprint, calendar);
  const cal = onWorkingDays ? calendar : undefined;
  const { members, unknownJoin } = membersOf(sprint, stories);
  const closed = sprint.status === "completed";
  const available = {
    stories: closed
      ? hasSprintMoves(sprint, members) && members.some((m) => m.stays.some((s) => s.points > 0))
      : hasBoardEstimates(storyProgress(stories, sprint.id)),
    log: (series?.days ?? []).some((d) => d.remaining != null || d.completed != null),
  };
  const base: Base = {
    lengthDays,
    dated,
    todayDay,
    todayAt,
    phase,
    onWorkingDays,
    ...(cal ? { calendar: cal } : {}),
    available,
  };
  return { base, cal, members, unknownJoin, closed };
}

/** The sprint's burn, day by day, from its stories or its typed log (see the module comment). */
export function burnSeries(input: BurnInput): BurnSeries {
  const { sprint, series, stories, today, prefer } = input;
  const { base, cal, members, unknownJoin, closed } = prepare(input);
  const rule = remainingToday({ sprint, stories: closed ? [] : stories, series, today }).source;
  const source: BurnSource =
    prefer === "stories" && base.available.stories
      ? "stories"
      : prefer === "log" && base.available.log
        ? remainingToday({ sprint, stories: [], series, today }).source
        : // A closed sprint with nothing logged: its board, when the sprint moves rebuild it.
          rule === "none" && closed && base.available.stories && !input.recordedOnly
          ? "stories"
          : rule;
  return source === "stories"
    ? fromBoard(input, base, members, unknownJoin, cal)
    : fromLog(input, base, source, cal);
}

/**
 * The burn read off the board whatever the rule says (the cockpit's board
 * rows): the stories' scope and done points by day.
 */
export function boardBurn(input: BurnInput): BurnSeries {
  const { base, cal, members, unknownJoin } = prepare(input);
  return fromBoard(input, base, members, unknownJoin, cal);
}

function dayShell(
  sprint: Sprint,
  day: number,
  ideal: readonly number[],
  calendar: WorkingCalendar | undefined
): Pick<BurnDay, "day" | "date" | "working" | "off" | "ideal"> {
  const date = hasSyntheticDates(sprint) ? null : dayDate(sprint, day);
  const off = offOf(date, calendar);
  return { day, date, working: off === null, off, ideal: round1(ideal[day] ?? 0) };
}

function notesOf(
  series: SprintSeries | undefined,
  day: number
): Pick<BurnDay, "note" | "scopeChangeFlag"> {
  const d = dayEntry(series, day);
  return {
    ...(d?.note ? { note: d.note } : {}),
    ...(d?.scopeChange ? { scopeChangeFlag: true } : {}),
  };
}

const sum = (xs: readonly number[]) => xs.reduce(addPoints, 0);

function fromBoard(
  input: BurnInput,
  base: Base,
  members: readonly Member[],
  unknownJoin: number,
  calendar: WorkingCalendar | undefined
): BurnSeries {
  const { sprint, series, stories } = input;
  const { lengthDays: length, todayAt } = base;
  const last = todayAt === null ? -1 : Math.min(todayAt, length);
  const board = boardDays(sprint, members, last, todayAt !== null && todayAt > length);

  // The board now stands in before the sprint starts, or without dates.
  const now = storyProgress(stories, sprint.id);
  const lastDay = last >= 0 ? last : null;
  const initialScope = lastDay === null ? now.scope : board.scope[0];
  // Without a commitment, and with every point arriving after day 0 (all of
  // it scope added once the work began), the line starts from the first
  // scope there was rather than lying flat at 0.
  const startScope = initialScope > 0 ? initialScope : (board.scope.find((s) => s > 0) ?? 0);
  const lineBase = idealBase(sprint, startScope);
  const ideal = idealLine(sprint, lineBase, calendar);
  const days: BurnDay[] = [];
  for (let day = 0; day <= length; day++) {
    const read = day <= last;
    const remaining = read ? addPoints(board.scope[day], -board.done[day]) : null;
    days.push({
      ...dayShell(sprint, day, ideal, calendar),
      remaining,
      gap: remaining === null ? null : gapOf(remaining, ideal[day] ?? 0),
      done: read ? board.done[day] : null,
      scope: read ? board.scope[day] : null,
      added: read ? board.added[day] : 0,
      removed: read ? board.removed[day] : 0,
      from: read ? "stories" : null,
      ...notesOf(series, day),
    });
  }
  return {
    source: "stories",
    ...base,
    base: lineBase,
    workingDays: sprintWorkingDays(sprint, calendar),
    lastDay,
    days,
    committed: sprint.pointsPlanned,
    initialScope,
    scopeNow: lastDay === null ? now.scope : board.scope[lastDay],
    scopeAdded: sum(board.added),
    scopeRemoved: sum(board.removed),
    done: lastDay === null ? now.done : board.done[lastDay],
    remaining:
      lastDay === null ? now.remaining : addPoints(board.scope[lastDay], -board.done[lastDay]),
    unpointedOpen: openUnpointed(stories, sprint.id),
    openZero: stories.filter(
      (s) => s.sprintId === sprint.id && s.status !== "done" && s.points === 0
    ).length,
    undatedDone: board.undatedDone,
    unknownJoin,
    storyCount: now.count,
    doneCount: now.doneCount,
  };
}

function fromLog(
  input: BurnInput,
  base: Base,
  source: BurnSource,
  calendar: WorkingCalendar | undefined
): BurnSeries {
  const { sprint, series, stories } = input;
  const { lengthDays: length, todayAt } = base;
  // Readings up to today count (every one without dates), as remainingToday reads them.
  const limit = todayAt === null ? length : Math.min(length, todayAt);
  const initialScope = scopeAt(sprint, series, 0);
  const ideal = idealLine(sprint, idealBase(sprint, initialScope), calendar);
  const days: BurnDay[] = [];
  let lastReading: number | null = null;
  for (let day = 0; day <= length; day++) {
    const log = logDay(sprint, series, day);
    const scope = scopeAt(sprint, series, day);
    const step = day > 0 ? addPoints(scope, -scopeAt(sprint, series, day - 1)) : 0;
    if (day <= limit && log.reading) lastReading = day;
    const remaining = log.remaining;
    days.push({
      ...dayShell(sprint, day, ideal, calendar),
      remaining,
      gap: remaining === null ? null : gapOf(remaining, ideal[day] ?? 0),
      done: log.done,
      ...(dayEntry(series, day)?.completed != null ? { doneTyped: true } : {}),
      scope,
      added: Math.max(0, step),
      removed: Math.max(0, -step),
      from: log.from,
      ...notesOf(series, day),
    });
  }
  const lastDay = source === "log" ? lastReading : null;
  // The scope's moves up to the day the rest is read on, so the churn, the
  // scope now, the done points and the % all describe one day (a scope typed
  // on a later day counts once that day has a reading).
  const read = lastDay === null ? [] : days.slice(1, lastDay + 1);
  const progress = storyProgress(stories, sprint.id);
  return {
    source,
    ...base,
    base: idealBase(sprint, initialScope),
    workingDays: sprintWorkingDays(sprint, calendar),
    lastDay,
    days,
    committed: sprint.pointsPlanned,
    initialScope,
    scopeNow: scopeAt(sprint, series, lastDay ?? 0),
    scopeAdded: sum(read.map((d) => d.added)),
    scopeRemoved: sum(read.map((d) => d.removed)),
    done: lastDay === null ? null : days[lastDay].done,
    remaining: lastDay === null ? null : days[lastDay].remaining,
    unpointedOpen: 0,
    undatedDone: 0,
    unknownJoin: 0,
    storyCount: progress.count,
    doneCount: progress.doneCount,
  };
}

/* ── Where it stands ──────────────────────────────────────────────────── */

export interface BurnStatus {
  /** Where the ideal line is on the last day read, to one decimal. */
  idealRemaining: number | null;
  /** Remaining minus ideal (lib/sprints/metrics gap): positive is behind. */
  gap: number | null;
  /** "Behind by 3 points", "Ahead by 1.5 points", "On the ideal line". */
  gapLabel: string | null;
  /** Done as a share of the current scope (completionPct). */
  completionPct: number | null;
  /** The calendar day the points left reach 0 at this pace (may be past the end). */
  projectedFinishDay: number | null;
  /** The same day in Burnup's words: when the points done reach the current scope. */
  projectedMeetDay: number | null;
  /** The finish falls on or before the last day; null without a projection. */
  willFinishOnTime: boolean | null;
  willMeetOnTime: boolean | null;
  /**
   * The finish is projected one working day past the end: over simulated
   * sprints that came true about half the time, where a longer overrun in
   * the second half did in three of four or more.
   */
  closeCall: boolean;
  /**
   * Zero remaining points cannot establish a finish while stories without
   * estimates or explicitly sized at zero are open.
   */
  cantTell: boolean;
  /** Plain-language explanation when an open story was explicitly sized at zero. */
  openAtZero?: string;
  /**
   * Why neither day is projected while work is left: too few days read,
   * nothing finished yet or lately, or a log that is behind. Null with a
   * projection, and once the sprint is over.
   */
  noProjection: NoProjection | null;
  /**
   * No day is named, yet the pace the sprint had ends more than a working day
   * after the last one: its average since day 0, idle days and all, for work
   * that stopped, or the pace up to the last number of a log that is behind.
   */
  headedLate: boolean;
  /** The sprint is closed, cancelled or past its last day: whether it finishes in time is settled. */
  settled: boolean;
  /** One sentence on the pace: the burndown's. */
  verdict: string;
  /** One sentence on done against the scope and how the scope moved: the burnup's. */
  scopeVerdict: string;
}

/**
 * What was left on a day, as the pace counts it, from the points left or the
 * points done (`by`): against today's scope, not that day's (./metrics
 * paceScope). Only what was done, or cut from the plan, is pace. Points added
 * since are more to do. In the points left they are also days that went
 * backwards: 8 points added on day 3 put a team that finishes 4 every day,
 * and does it all by day 11, at "day 17, 4 days late" the next morning, while
 * Burnup said day 11.
 */
export function paceLeft(
  burn: Pick<BurnSeries, "initialScope" | "scopeNow">,
  d: DayReading,
  by: "remaining" | "done"
): number | null {
  const y = by === "done" ? doneForPace(d) : d.remaining;
  if (y === null || d.scope === null) return null;
  const scope = paceScope(d.scope, burn.initialScope, burn.scopeNow);
  return by === "done" ? addPoints(scope, -y) : addPoints(y, addPoints(scope, -d.scope));
}

/** Whether the pace starts from the plan: not when a log starts above it (./metrics startsFromPlan). */
export function paceFromPlan(burn: Pick<BurnSeries, "days" | "committed">): boolean {
  const first = burn.days.find((d) => d.from === "typed" || d.from === "derived");
  return !first || startsFromPlan(first, first.from === "typed", burn.committed);
}

/**
 * The readings a pace is taken from: what `pick` stood at after each whole
 * working day so far, oldest first, starting from the plan (paceFromPlan).
 * One reading a working day, so a weekend is not two more days without
 * progress, and only real ones: a day nobody logged says nothing about the
 * pace.
 *
 * Both sources give the end of a day: the pages ask for the log "at the end
 * of each day", so day 0's number has the first day's work in it. Read as
 * what a day starts with, every finish came out a day early, and a team
 * that would miss by one was told each evening that it finishes on the last
 * day. Today is not one of them while the sprint runs off the board: it
 * isn't over. `now` is where it stands, for the pace to carry on from.
 *
 * Read as days without progress, the weekend and the morning of today told
 * a team that finishes the same amount every working day, the last of it
 * on the last day, that it would be late: every morning of the sprint.
 */
export function trendPoints(
  burn: BurnSeries,
  sprint: Sprint,
  pick: "remaining" | "done" | ((d: DayReading) => number | null)
): Point[] & { now?: Point } {
  if (burn.lastDay === null) return [];
  const read = typeof pick === "function" ? pick : (d: DayReading) => d[pick];
  const cal = burn.calendar;
  const board = burn.source === "stories";
  const today = burn.phase === "running" ? burn.todayDay : null;
  const plan = burn.initialScope;
  const byDay = new Map<number, number>();
  if (paceFromPlan(burn)) byDay.set(0, read({ remaining: plan, done: 0, scope: plan }) ?? plan);
  let now: Point | undefined;
  for (let d = 0; d <= burn.lastDay; d++) {
    // Day 0 of a log that starts later holds the plan (logDay), not a reading.
    const day = burn.days[d]?.from === "plan" ? undefined : burn.days[d];
    const y = day ? read(day) : null;
    if (y === null) continue;
    if (board && d === today) now = { x: elapsedWorkingDays(sprint, d, cal), y };
    else byDay.set(elapsedWorkingDays(sprint, d + 1, cal), y);
  }
  const out: Point[] & { now?: Point } = Array.from(byDay, ([x, y]) => ({ x, y }));
  if (now) out.now = now;
  return out;
}

/** "on day 16, 2 days late", "on day 12, inside the sprint", "on the last day". */
export function whenLine(day: number, length: number): string {
  const d = Math.ceil(day);
  if (d === length) return "on the last day";
  return d > length
    ? `on day ${d}, ${plural(d - length, "day")} late`
    : `on day ${d}, inside the sprint`;
}

/** " (not counting 1 story without points)": the board's numbers leave them out. */
const notCounting = (n: number) =>
  n > 0 ? ` (not counting ${plural(n, "story", "stories")} without points)` : "";

type StatusNumbers = Omit<BurnStatus, "verdict" | "scopeVerdict">;

/**
 * A log this many working days behind says nothing about today, whatever day
 * its pace named. One kept every second or third working day never gets there.
 */
const STALE_DAYS = 3;

/** Working days over since the last number on the log; none on the board, which keeps itself. */
function missedDays(burn: BurnSeries, sprint: Sprint): number {
  if (burn.source !== "log" || burn.lastDay === null || burn.todayDay === null) return 0;
  const cal = burn.calendar;
  return (
    elapsedWorkingDays(sprint, burn.todayDay, cal) -
    elapsedWorkingDays(sprint, burn.lastDay + 1, cal)
  );
}

/** Why there is no finish day while work is left, read off the points done. */
function noFinishYet(burn: BurnSeries, sprint: Sprint, cantTell: boolean): NoProjection | null {
  if (cantTell || burn.done === null || burn.remaining === null || burn.remaining <= 0) return null;
  const read = trendPoints(burn, sprint, doneForPace);
  // Against what is in the sprint now, so work added late is not a stall.
  return noProjectionYet(read.now ? [...read, read.now] : read, {
    target: Math.max(burn.scopeNow, burn.done + 1),
    workingDays: burn.onWorkingDays,
  });
}

/** Stopped work has no recent pace left to judge it by: its average since day 0 does. */
function lateOnAverage(burn: BurnSeries, sprint: Sprint): boolean {
  const read = trendPoints(burn, sprint, "done");
  const over = read[read.length - 1].x;
  const pace = (burn.done ?? 0) / over;
  const end = elapsedWorkingDays(sprint, burn.lengthDays + 1, burn.calendar);
  return pace <= 0 || Math.ceil(over + (burn.remaining ?? 0) / pace - 1e-9) - end > 1;
}

/**
 * Where the sprint stands against its burn: the gap, the % done, the
 * projections and the verdicts, on the calendar the burn was built with.
 */
export function burnStatus(burn: BurnSeries, sprint: Sprint): BurnStatus {
  const cal = burn.calendar;
  const length = burn.lengthDays;
  const at = burn.lastDay;
  const left = burn.remaining;
  const idealRaw =
    at !== null && left !== null ? idealRemainingAt(sprint, burn.base, at, cal) : null;
  // The day's own gap (BurnDay.gap), the one the chart's text quotes too.
  const gap =
    idealRaw !== null && left !== null
      ? (burn.days[at as number]?.gap ?? gapOf(left, idealRaw))
      : null;
  const zeros = burn.openZero ?? 0;
  const cantTell =
    burn.source === "stories" && (burn.unpointedOpen > 0 || zeros > 0) && (left ?? 0) <= 0;
  const openAtZero =
    cantTell && zeros > 0
      ? `${plural(zeros, "zero-point story", "zero-point stories")} ${zeros === 1 ? "is" : "are"} still open${notCounting(burn.unpointedOpen)}`
      : undefined;
  const settled =
    burn.phase === "over" || sprint.status === "completed" || sprint.status === "cancelled";

  const numbers: StatusNumbers = {
    idealRemaining: idealRaw === null ? null : round1(idealRaw),
    gap,
    gapLabel: gap === null ? null : gapLabelOf(gap),
    completionPct: burn.done === null ? null : completionPct(burn.done, burn.scopeNow),
    projectedFinishDay: null,
    projectedMeetDay: null,
    willFinishOnTime: null,
    willMeetOnTime: null,
    closeCall: false,
    cantTell,
    ...(openAtZero ? { openAtZero } : {}),
    noProjection: settled ? null : noFinishYet(burn, sprint, cantTell),
    headedLate: false,
    settled,
  };
  if (numbers.noProjection?.why === "stalled") {
    numbers.headedLate = lateOnAverage(burn, sprint);
  }
  if (at !== null && left !== null && !cantTell) {
    // The day the last of the work is done on.
    const dayOf = (t: number) => finishDayFor(sprint, t, cal);
    const finishAt = (by: "remaining" | "done") => {
      const read = trendPoints(burn, sprint, (d) => paceLeft(burn, d, by));
      return projectFinish(read, { from: read.now });
    };
    if (left <= 0) {
      numbers.projectedFinishDay = at;
      numbers.willFinishOnTime = at <= length;
    } else if (settled) {
      numbers.willFinishOnTime = sprint.status === "cancelled" ? null : false;
    } else {
      const finish = finishAt("remaining");
      if (finish !== null && !numbers.noProjection) {
        numbers.projectedFinishDay = dayOf(finish);
        numbers.willFinishOnTime = numbers.projectedFinishDay <= length;
        numbers.closeCall =
          !numbers.willFinishOnTime &&
          Math.ceil(finish) - elapsedWorkingDays(sprint, length + 1, cal) <= 1;
      }
    }
    if (burn.done !== null && burn.scopeNow > 0) {
      if (burn.done >= burn.scopeNow) {
        numbers.projectedMeetDay = at;
        numbers.willMeetOnTime = at <= length;
      } else if (settled) {
        numbers.willMeetOnTime = sprint.status === "cancelled" ? null : false;
      } else {
        const meet = finishAt("done");
        if (meet !== null && !numbers.noProjection) {
          numbers.projectedMeetDay = dayOf(meet);
          numbers.willMeetOnTime = numbers.projectedMeetDay <= length;
        }
      }
    }
    // A log nobody has kept up: the pace it had can end before today, and
    // then the day it names has passed with work still left. Work it last
    // showed as stopped stays that: silence is no better news.
    const missed = missedDays(burn, sprint);
    const why = numbers.noProjection?.why;
    const passed = [numbers.projectedFinishDay, numbers.projectedMeetDay].some(
      (d) => d !== null && d < (burn.todayDay ?? 0)
    );
    if (
      !settled &&
      left > 0 &&
      missed > 0 &&
      (passed || why === "early" || (!why && missed >= STALE_DAYS))
    ) {
      numbers.headedLate = numbers.willFinishOnTime === false && !numbers.closeCall;
      numbers.noProjection = { why: "stale", days: missed, workingDays: burn.onWorkingDays };
      numbers.projectedFinishDay = null;
      numbers.projectedMeetDay = null;
      numbers.willFinishOnTime = null;
      numbers.willMeetOnTime = null;
      numbers.closeCall = false;
    }
  }
  return {
    ...numbers,
    verdict: paceVerdict(burn, sprint, numbers),
    scopeVerdict: scopeVerdict(burn, sprint, numbers),
  };
}

/**
 * What both sentences open with ("Day 5 of 14", "Sprint 4 is closed"), or a
 * whole sentence when there is nothing to read yet.
 */
function leadIn(
  burn: BurnSeries,
  sprint: Sprint,
  unit: "left" | "done"
): { lead: string } | { sentence: string } {
  const name = sprint.name.trim() || "This sprint";
  if (sprint.status === "cancelled") return { sentence: `${name} was cancelled.` };
  if (burn.phase === "undated") {
    return { sentence: `${name} has no dates yet, so its days can't be charted.` };
  }
  if (burn.phase === "before") {
    const planned = burn.source === "stories" ? burn.scopeNow : burn.committed;
    const days = plural(-(burn.todayAt as number), "day");
    return {
      sentence: `${name} starts in ${days} with ${
        planned > 0 ? `${points(planned)} planned` : "no commitment recorded"
      }.`,
    };
  }
  const when =
    burn.phase === "running"
      ? `Day ${burn.todayDay} of ${burn.lengthDays}`
      : sprint.status === "completed"
        ? `${name} is closed`
        : `${name} ended ${plural((burn.todayAt as number) - burn.lengthDays, "day")} ago`;
  // The log's numbers are its last reading's: name that day when it isn't
  // the one the sentence opens with, so a missed day doesn't read as today.
  const readOn = burn.phase === "running" ? burn.todayDay : burn.lengthDays;
  const lead =
    burn.lastDay !== null && readOn !== null && burn.lastDay < readOn
      ? `${when} (last logged day ${burn.lastDay})`
      : when;
  if (burn.source === "none" || burn.done === null || burn.remaining === null) {
    return {
      sentence:
        burn.phase === "running"
          ? `${lead}: nothing recorded yet. Point the sprint's stories and move them on the board, or log the points ${unit} each day.`
          : `${lead} with nothing recorded.`,
    };
  }
  return { lead };
}

function paceVerdict(burn: BurnSeries, sprint: Sprint, s: StatusNumbers): string {
  const opened = leadIn(burn, sprint, "left");
  if ("sentence" in opened) return opened.sentence;
  const { lead } = opened;
  const done = burn.done as number;
  const left = burn.remaining as number;
  if (s.openAtZero) return `${lead}: ${s.openAtZero}.`;
  if (s.cantTell) {
    const n = burn.unpointedOpen;
    return `${lead}: every pointed story is done, but ${plural(n, "open story", "open stories")} ${
      n === 1 ? "has" : "have"
    } no points yet, so what's left can't be told.`;
  }
  if (
    left <= 0 &&
    burn.source === "stories" &&
    !burn.scopeNow &&
    burn.doneCount === burn.storyCount
  )
    return `${lead}: every story is done.`;
  if (left <= 0) return `${lead}: all ${points(burn.scopeNow)} done.`;
  const pace = s.gapLabel ? `, ${lower(s.gapLabel)}` : "";
  const finish = s.settled
    ? ""
    : s.noProjection
      ? `; ${noProjectionWords(s.noProjection).clause}`
      : s.projectedFinishDay === null
        ? "; there's no trend to project a finish from yet"
        : `; at this pace it finishes ${whenLine(s.projectedFinishDay, burn.lengthDays)}`;
  return `${lead}: ${done} of ${points(burn.scopeNow)} done${pace}${notCounting(
    burn.unpointedOpen
  )}${finish}.`;
}

/** "the scope grew by 8 and lost 3 points since day 0", or that it held. */
export function churnLine(burn: Pick<BurnSeries, "scopeAdded" | "scopeRemoved">): string {
  const { scopeAdded: a, scopeRemoved: r } = burn;
  if (a === 0 && r === 0) return "the scope hasn't changed since day 0";
  if (r === 0) return `the scope grew by ${points(a)} since day 0`;
  if (a === 0) return `the scope lost ${points(r)} since day 0`;
  return `the scope grew by ${a} and lost ${points(r)} since day 0`;
}

function scopeVerdict(burn: BurnSeries, sprint: Sprint, s: StatusNumbers): string {
  const opened = leadIn(burn, sprint, "done");
  if ("sentence" in opened) return opened.sentence;
  const { lead } = opened;
  const done = burn.done as number;
  const pct = s.completionPct === null ? "" : ` (${s.completionPct}%)`;
  if (s.openAtZero) {
    const progress =
      burn.scopeNow > 0
        ? `${done} of ${points(burn.scopeNow)} done${pct}`
        : `${burn.doneCount} of ${plural(burn.storyCount, "story", "stories")} done`;
    return `${lead}: ${progress}, but ${s.openAtZero}.`;
  }
  const meet = s.cantTell
    ? "; what's left can't be told while open stories have no points"
    : burn.scopeNow > 0 && done >= burn.scopeNow
      ? "; the work has met the scope"
      : s.settled
        ? ""
        : s.noProjection
          ? `; ${noProjectionWords(s.noProjection).clause}`
          : s.projectedMeetDay === null
            ? "; there's no trend to project from yet"
            : `; at this pace the work meets the scope ${whenLine(s.projectedMeetDay, burn.lengthDays)}`;
  return `${lead}: ${done} of ${points(burn.scopeNow)} done${pct}${notCounting(
    burn.unpointedOpen
  )}; ${churnLine(burn)}${meet}.`;
}

/**
 * How a chart's projection is made and what it assumes about the scope, in
 * plain words, for the page (under the tiles) and the Markdown, after "How
 * the finish is projected:" or "How the done day is projected:". Null when
 * the chart shows no projection (no trend yet, can't tell, or the work is
 * already done).
 *
 * Burndown (`"finish"`) counts down to 0 and Burnup (`"meet"`) up to today's
 * scope, at the same pace from the same reading (`paceLeft`), so they name
 * the same day. They named different ones once the scope had moved, and each
 * said the other's could differ (audit V3 T014, J06); the goal check only
 * said "At risk". Now that takes a log typed on both pages with numbers that
 * contradict each other, and then the note says so.
 */
export function forecastNote(
  burn: BurnSeries,
  status: BurnStatus,
  kind: "finish" | "meet"
): string | null {
  if (status.cantTell || burn.done === null || burn.remaining === null) return null;
  const projected =
    kind === "finish"
      ? status.projectedFinishDay !== null && burn.remaining > 0
      : status.projectedMeetDay !== null && burn.done < burn.scopeNow;
  if (!projected) return null;
  // The scope Burnup holds is the last reading's: on the typed log that may
  // be an earlier day than today, so it names that day (as the verdict does).
  const readOn = burn.phase === "running" ? burn.todayDay : burn.lengthDays;
  const scope =
    burn.lastDay !== null && readOn !== null && burn.lastDay < readOn
      ? `the scope of ${points(burn.scopeNow)} logged on day ${burn.lastDay}`
      : `the current scope of ${points(burn.scopeNow)}`;
  const to =
    kind === "finish" ? "what is left now down to 0" : `what is done now until it meets ${scope}`;
  const cut = burn.scopeNow < burn.initialScope;
  const [own, other] =
    kind === "finish"
      ? [status.projectedFinishDay, status.projectedMeetDay]
      : [status.projectedMeetDay, status.projectedFinishDay];
  return `the pace of the points done on ${
    burn.onWorkingDays ? "each working day" : "each day"
  } so far (a straight line fitted to them), carried on from ${to}. It assumes no more scope is added${
    cut ? "" : " or removed"
  }.${burn.scopeAdded > 0 ? " Points added since day 0 are more work, not a slower pace." : ""}${
    cut ? " Points cut from the plan count in the pace, like points done." : ""
  }${
    other !== null && other !== own
      ? ` ${kind === "finish" ? "Burnup" : "Burndown"} says day ${Math.ceil(other)}: the points left and done in the log don't add up to its scope.`
      : ""
  }`;
}

/* ── Charts and agents ────────────────────────────────────────────────── */

/**
 * Runs of days off as x-axis spans, for shading a chart: a day off runs
 * from its tick to the next one, where the ideal line is flat.
 */
export function offDayRanges(
  burn: Pick<BurnSeries, "days" | "lengthDays">
): Array<{ from: number; to: number; off: BurnOff }> {
  const out: Array<{ from: number; to: number; off: BurnOff }> = [];
  for (const d of burn.days) {
    if (d.working || d.day >= burn.lengthDays) continue;
    const prev = out[out.length - 1];
    if (prev && prev.to === d.day && prev.off === d.off) prev.to = d.day + 1;
    else out.push({ from: d.day, to: d.day + 1, off: d.off });
  }
  return out;
}

/** One sprint's burn as `tool.burndown.status` and `tool.burnup.status` return it. */
export interface BurnReport {
  sprintId: string;
  sprintName: string;
  sprintStatus: Sprint["status"];
  source: BurnSource;
  available: BurnSeries["available"];
  phase: BurnPhase;
  lengthDays: number;
  workingDays: number;
  onWorkingDays: boolean;
  todayDay: number | null;
  lastDay: number | null;
  committed: number;
  base: number;
  initialScope: number;
  scopeNow: number;
  scopeAdded: number;
  scopeRemoved: number;
  done: number | null;
  remaining: number | null;
  completionPct: number | null;
  idealRemaining: number | null;
  gap: number | null;
  gapLabel: string | null;
  projectedFinishDay: number | null;
  willFinishOnTime: boolean | null;
  projectedMeetDay: number | null;
  willMeetOnTime: boolean | null;
  noProjection: NoProjection | null;
  cantTell: boolean;
  openZero?: number;
  unpointedOpen: number;
  caveats: string[];
  verdict: string;
  scopeVerdict: string;
  days: Array<
    Pick<
      BurnDay,
      | "day"
      | "date"
      | "working"
      | "off"
      | "ideal"
      | "remaining"
      | "gap"
      | "done"
      | "scope"
      | "added"
      | "removed"
      | "from"
    >
  >;
}

/** The burn and its status for an agent: the page's numbers, the days, and what to read them with. */
export function burnReport(input: BurnInput): BurnReport {
  const burn = burnSeries(input);
  const s = burnStatus(burn, input.sprint);
  return {
    sprintId: input.sprint.id,
    sprintName: input.sprint.name,
    sprintStatus: input.sprint.status,
    source: burn.source,
    available: burn.available,
    phase: burn.phase,
    lengthDays: burn.lengthDays,
    workingDays: burn.workingDays,
    onWorkingDays: burn.onWorkingDays,
    todayDay: burn.todayDay,
    lastDay: burn.lastDay,
    committed: burn.committed,
    base: burn.base,
    initialScope: burn.initialScope,
    scopeNow: burn.scopeNow,
    scopeAdded: burn.scopeAdded,
    scopeRemoved: burn.scopeRemoved,
    done: burn.done,
    remaining: burn.remaining,
    completionPct: s.completionPct,
    idealRemaining: s.idealRemaining,
    gap: s.gap,
    gapLabel: s.gapLabel,
    projectedFinishDay: s.projectedFinishDay,
    willFinishOnTime: s.willFinishOnTime,
    projectedMeetDay: s.projectedMeetDay,
    willMeetOnTime: s.willMeetOnTime,
    noProjection: s.noProjection,
    cantTell: s.cantTell,
    ...(burn.openZero ? { openZero: burn.openZero } : {}),
    unpointedOpen: burn.unpointedOpen,
    caveats: burnCaveats(burn, input.sprint),
    verdict: s.verdict,
    scopeVerdict: s.scopeVerdict,
    days: burn.days.map((d) => ({
      day: d.day,
      date: d.date,
      working: d.working,
      off: d.off,
      ideal: d.ideal,
      remaining: d.remaining,
      gap: d.gap,
      done: d.done,
      scope: d.scope,
      added: d.added,
      removed: d.removed,
      from: d.from,
    })),
  };
}

/**
 * What an agent should read with the numbers: what they leave out or guess,
 * and why this source (`sprint`: whether it is closed decides that).
 */
export function burnCaveats(burn: BurnSeries, sprint?: Pick<Sprint, "status">): string[] {
  const out: string[] = [];
  const closed = sprint?.status === "completed";
  if (!burn.dated) out.push("The sprint has no real dates, so its days can't be charted.");
  if (burn.source === "stories" && closed) {
    out.push(
      burn.available.log
        ? "Rebuilt from the stories' sprint moves, as asked: the sprint is closed, and its typed daily log holds what was recorded."
        : "Rebuilt from the stories' sprint moves: the sprint is closed and no daily log was typed for it."
    );
  }
  if (burn.source === "log") {
    out.push(
      burn.available.stories
        ? closed
          ? "Read from the typed daily log, as the sprint is closed (closing can move its stories)."
          : "Read from the typed daily log, as asked; the board has pointed stories too."
        : closed
          ? "Read from the typed daily log: the sprint is closed, and its stories' sprint moves can't rebuild its board."
          : "Read from the typed daily log: the sprint has no pointed stories."
    );
  }
  if (burn.source === "none") {
    out.push(
      closed
        ? "Nothing is recorded: no daily log was typed, and the stories' sprint moves can't rebuild the board."
        : "Nothing is recorded yet: no pointed stories, no log."
    );
  }
  if (burn.unpointedOpen > 0) {
    out.push(
      `${plural(burn.unpointedOpen, "open story", "open stories")} without points: the board's points left are a floor.`
    );
  }
  if (burn.source === "stories" && burn.unknownJoin > 0) {
    out.push(
      `${plural(burn.unknownJoin, "story", "stories")} with no record of joining the sprint count from day 0.`
    );
  }
  if (burn.source === "stories" && burn.undatedDone > 0) {
    out.push(
      `${plural(burn.undatedDone, "done story", "done stories")} with no done date count from the day they arrived.`
    );
  }
  if (!burn.onWorkingDays) out.push("The ideal line counts calendar days.");
  return out;
}
