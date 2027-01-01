/**
 * What an import of a tracker's history would do to this workspace, before
 * anything is saved: the finished work and open work it adds, the stories
 * already here that it brings up to date (./match.ts), and the sprints it
 * makes. Pure.
 *
 * Sprints. An export names an item's sprint but, Linear aside, never its
 * dates, and no export says what a team committed to. So:
 *
 *   - dates are suggested from when each sprint's work was finished
 *     (./windows.ts) and shown to be checked, never saved unseen;
 *   - completed points are the points of the items finished in it;
 *   - the commitment stays unknown (0, which say/do and predictability
 *     leave out) until the person types it. Adding up everything tagged
 *     with the sprint would pass work added halfway off as committed;
 *   - a sprint comes in whole or not at all. Cut by the first day asked
 *     for, or by the most items one import takes, it would be saved as a
 *     finished sprint with half its points.
 *
 * Next month's file. The tracker is where the team moves its work, so an
 * item that has started, finished or changed sprint since the last import
 * does the same here, keeping the start it was first seen with. That is how
 * a Jira team gets real cycle times: an import while an item is in progress
 * keeps the day it started, and a later one adds the day it was done. A
 * story done here stays done, in the sprint it was done in: opened again and
 * finished in a later one, it still counts once. A size or a start day it
 * lacks is filled in (an export made again with the column that was
 * missing), and a size that changed in the tracker changes here, unless the
 * team gave it one of its own (`importedPoints` tells). A sprint that holds
 * nothing but imported work follows the file too: its points are added up
 * again, and it closes once its last day has passed. One the team closed or
 * added to here keeps its numbers, and the page says so. Where a closed
 * sprint's total stays, so do the sizes of the work it finished.
 */

import type { Sprint, Story, StorySprintChange } from "@/lib/stores/workspace-types";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { hasSyntheticDates, localDay, statusFromDates } from "@/lib/sprints/series";
import { STORY_SPRINT_HISTORY_CAP, withStoryStatus } from "@/lib/sprints/story-status";
import { STORY_TICKET_KEY_MAX } from "@/lib/stories/fields";
import { cutText } from "@/lib/utils/cut-text";
import {
  daysHere,
  matchSprints,
  matchStories,
  namesAgree,
  sameDays,
  sameFinish,
  sameTeam,
  savedTitle,
  sharedDays,
  type FileSprint,
  type MatchedBy,
} from "./match";
import { countsTwice, type HistoryItem, type HistoryRead, type Tracker } from "./read";
import {
  RHYTHM_SPRINTS,
  chooseRhythm,
  nameMatch,
  openWindows,
  rhythmHere,
  teamsOf,
  weekdayOf,
  windowsFor,
  type Rhythm,
  type SprintDates,
} from "./windows";

export type { SprintDates } from "./windows";

const SPRINT_NAME_MAX = 80;
/** The most items one import adds: whole sprints, newest first. */
export const HISTORY_MAX_ITEMS = 2000;

/** The tracker's own start and end moments as first and last day (Linear's end is the next start). */
function givenDates(item: HistoryItem): SprintDates | undefined {
  if (!item.sprintDates) return undefined;
  const half = 12 * 60 * 60_000;
  const start = localDay(new Date(Date.parse(item.sprintDates.start) + half).toISOString());
  const end = localDay(new Date(Date.parse(item.sprintDates.end) - half).toISOString());
  return start && end && end > start ? { start, end } : undefined;
}

export interface HistoryChoices {
  /** Item types to leave out, as the file writes them. Absent: the ones that would count work twice. */
  skipTypes?: ReadonlySet<string>;
  /** Only work finished on or after this day (YYYY-MM-DD), and the whole of a sprint that has some. */
  since?: string | null;
  /** Bring in work in progress, with the day it started. */
  active: boolean;
  /** Bring in work not started that was in no sprint, into the backlog. */
  waiting: boolean;
  /** Make the sprints the file names. */
  sprints: boolean;
  /** Days in a sprint, for the suggested dates; absent: worked out. */
  lengthDays?: number;
  /** The weekday sprints start on (0 = Sunday), for the suggested dates; absent: worked out. */
  startDay?: number;
  /** Dates the person typed, by `sprintKey`. */
  dates?: Readonly<Record<string, Partial<SprintDates>>>;
  /** Commitments the person typed, by `sprintKey`. */
  committed?: Readonly<Record<string, number>>;
  /** Which sprint here one of the file is, by `sprintKey`: its id, or "" for none of them. */
  same?: Readonly<Record<string, string>>;
}

/** How a sprint of the file is named in `HistoryChoices`. */
export const sprintKey = nameMatch;

/** A sprint here, for "the same sprint as". */
export interface SprintHere extends SprintDates {
  id: string;
  name: string;
}

export interface PlannedSprint {
  key: string;
  /** Its name: the one it has here, when it is here. */
  name: string;
  /** Its name in the file, when it is here under another. */
  fileName?: string;
  start: string;
  end: string;
  /** Where the dates came from. */
  dates: "tracker" | "suggested" | "typed" | "here";
  status: Sprint["status"];
  /** Items finished in it. */
  finished: number;
  /** Their points; null when none of them has any. */
  points: number | null;
  /** Finished items in it with no size. */
  unsized: number;
  committed: number;
  /** Finished items dated outside its days: a sign the dates are off. */
  outside: number;
  /** The sprint here that this is, and how it was recognised. */
  existingId?: string;
  matchedBy?: MatchedBy;
  /** What the import changes on it: only on a sprint that holds nothing but imported work. */
  change?: { points: number | null; was: number | null; closes: boolean };
  /** Work finishes in it, but it was closed or added to here, so its own total stands. */
  keeps?: { points: number | null };
  /** Sprints here that ran on some of the same days, or that it was matched to. */
  near: SprintHere[];
  /** The one of them that shares at least half its days, while it isn't matched. */
  overlaps?: SprintHere;
  error?: string;
}

export interface StoryUpdate {
  before: Story;
  item: HistoryItem;
  /**
   * What happens to it: it finishes, starts, goes back to waiting, only
   * changes sprint, only gets the size or start day it lacked, or only
   * changes size.
   */
  to: "done" | "active" | "waiting" | "moved" | "filled" | "resized";
  /** The size it gets, when it lacks one or its size changes. */
  points?: number;
}

export interface HistoryPlan {
  add: HistoryItem[];
  update: StoryUpdate[];
  /** Matched stories that stay as they are. */
  unchanged: number;
  sprints: PlannedSprint[];
  /** Rows left out, by why. */
  left: {
    /** Of a type that isn't ticked. */
    type: number;
    /** Closed without being delivered. */
    dropped: number;
    /** Finished before `since`. */
    old: number;
    active: number;
    waiting: number;
    /** Older than the newest `HISTORY_MAX_ITEMS`. */
    overMost: number;
  };
  /** Finished before `since`, and in all the same because their sprint wasn't over by then. */
  early: number;
  /** Finished items the import adds or finishes, and how many of them have a start. */
  finished: number;
  timed: number;
  lengthDays: number;
  /** The weekday the suggested sprints start on; null when none is suggested. */
  startDay: number | null;
}

/** The types that start unticked for a file. */
export function defaultSkippedTypes(read: HistoryRead): Set<string> {
  return new Set(read.types.map((t) => t.type).filter((t) => countsTwice(t, read.tracker)));
}

/** The sprint an item was finished in: the listed one whose days hold its finish, else the last listed. */
function sprintOf(item: HistoryItem, windows: ReadonlyMap<string, SprintDates>): string | null {
  if (item.sprints.length === 0) return null;
  const keys = item.sprints.map(nameMatch);
  const day = localDay(item.doneAt);
  if (day) {
    const hit = keys.filter((k) => {
      const w = windows.get(k);
      return w !== undefined && day >= w.start && day <= w.end;
    });
    if (hit.length > 0) return hit[hit.length - 1];
  }
  return keys[keys.length - 1];
}

/** The last sprint an item is listed in: where it is now, or where it was finished. */
const lastSprint = (item: HistoryItem): string | null =>
  item.sprints.length > 0 ? nameMatch(item.sprints[item.sprints.length - 1]) : null;

function dateError(d: SprintDates): string | undefined {
  if (isoDayNumber(d.start) === null) return "Pick its first day.";
  if (isoDayNumber(d.end) === null) return "Pick its last day.";
  if (d.end <= d.start) return "The last day comes after the first.";
  return undefined;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** The points of some work together; null when none of it has a size. */
function pointsOf(work: readonly { points?: number }[]): number | null {
  const sized = work.filter((w) => typeof w.points === "number" && Number.isFinite(w.points));
  return sized.length > 0 ? round2(sized.reduce((n, w) => n + (w.points as number), 0)) : null;
}
const latestOf = (days: readonly number[]) => days.reduce((a, b) => Math.max(a, b), -Infinity);

/** Whether an import put the story in the sprint it is in now. */
const putByImport = (story: Story) => story.sprintHistory?.slice(-1)[0]?.imported === true;
/** Whether nobody has placed the story here: it stands where an import put it, or in no sprint yet. */
const followsFile = (story: Story) =>
  (story.sprintHistory ?? []).length === 0 ? !story.sprintId : putByImport(story);

const isStarted = (story: Story) => story.status !== "todo" && story.status !== "backlog";
/** The day work on it began: the one seen first that can be, so none after its finish. */
const startFor = (story: Story, item: HistoryItem): string | undefined => {
  const done = item.doneAt ?? story.doneAt;
  return [story.startedAt, item.startedAt]
    .filter((t): t is string => Boolean(t) && !(done && (t as string) > done))
    .sort()[0];
};
/** Whether the file has a size or a start day that a story here lacks. */
const fills = (story: Story, item: HistoryItem) =>
  (story.points === undefined && item.points !== undefined) ||
  (!story.startedAt && isStarted(story) && startFor(story, item) !== undefined);

/**
 * The size a story here gets from the file: the one it lacks, or a changed
 * one while it still has the size an import gave it and is where an import
 * put it. Undefined when it keeps its own, as one that is `settled` does:
 * the size it was finished with is what its sprint finished.
 */
const newSize = (story: Story, item: HistoryItem, settled: boolean): number | undefined =>
  item.points !== story.points &&
  (story.points === undefined ||
    (story.points === story.importedPoints && followsFile(story) && !settled))
    ? item.points
    : undefined;

/**
 * Whether a sprint here goes by the file: it holds nothing but imported
 * work, and closed, its total is what that work adds up to. One the team
 * closed with another number, or put work of its own in, keeps its numbers.
 */
function goesByFile(sprint: Sprint, stories: readonly Story[]): boolean {
  const inIt = stories.filter((s) => s.sprintId === sprint.id);
  const done = pointsOf(inIt.filter((s) => s.status === "done"));
  return (
    inIt.length > 0 &&
    inIt.every((s) => s.sprintHistory?.some((m) => m.imported && m.sprintId === sprint.id)) &&
    (sprint.status !== "completed" || (sprint.pointsCompleted ?? 0) === (done ?? 0))
  );
}

export interface PlanContext {
  stories: readonly Story[];
  sprints: readonly Sprint[];
  today: string;
  /** The team's usual sprint length, when neither the file nor the sprints here can show one. */
  cadenceDays: number;
}

/** Every sprint the items name, with its work, in the order the file names them. */
function fileSprints(
  items: readonly HistoryItem[],
  longerNames: HistoryRead["longerNames"]
): Map<string, FileSprint> {
  const groups = new Map<string, FileSprint>();
  for (const item of items) {
    item.sprints.forEach((name, i) => {
      const key = nameMatch(name);
      const group = groups.get(key) ?? {
        key,
        name: cutText(name, SPRINT_NAME_MAX),
        longer: longerNames[key],
        doneDays: [],
        items: [],
      };
      groups.set(key, group);
      if (i < item.sprints.length - 1) return;
      group.items.push(item);
      group.given ??= givenDates(item);
      const day = item.state === "done" ? isoDayNumber(localDay(item.doneAt)) : null;
      if (day !== null) group.doneDays.push(day);
      else group.open = true;
    });
  }
  return groups;
}

/** Sprints whose finishes say how a team runs them: the latest dozen, or all that come in. */
const RHYTHM_FROM = 12;

interface Dated {
  windows: Map<string, SprintDates>;
  lengthDays: number;
  startDay: number | null;
}

/**
 * Dates for the file's sprints: the tracker's own, those of the sprint here
 * that each is, or worked out (./windows.ts). Each team in the file on its own.
 */
function dateSprints(
  groups: readonly FileSprint[],
  here: ReadonlyMap<string, { sprint: Sprint }>,
  choices: HistoryChoices,
  { stories, sprints, today, cadenceDays }: PlanContext
): Dated {
  const windows = new Map<string, SprintDates>();
  let first: { rhythm: Rhythm; startDay: number | null } | null = null;
  const teams = teamsOf(groups).sort((a, b) => b.length - a.length);
  const dated = sprints.filter((s) => s.status !== "cancelled" && !hasSyntheticDates(s));
  const closed = dated.filter((s) => s.status === "completed");
  const doneIn = new Map<string, number[]>();
  for (const { status, sprintId, doneAt } of stories) {
    const day = status === "done" ? isoDayNumber(localDay(doneAt)) : null;
    if (sprintId && day !== null) doneIn.set(sprintId, [...(doneIn.get(sprintId) ?? []), day]);
  }
  const isNamedLike = (s: Sprint, others: readonly { name: string }[]) =>
    others.some((x) => sameTeam(x.name, s.name));
  for (const team of teams) {
    const known = team.flatMap((g) => here.get(g.key)?.sprint ?? []);
    // All of this team's sprints here, not only those this file still names.
    const theirs = dated.filter(
      (s) =>
        known.includes(s) ||
        (isNamedLike(s, [...team, ...known]) && !teams.some((t) => t !== team && isNamedLike(s, t)))
    );
    // One sprint made here to try the app says nothing about the team's; two of its own do,
    // or two closed ones under any name.
    const own =
      theirs.length > 1 || known.length > 0
        ? rhythmHere(theirs)
        : teams.length === 1 && closed.length > 1
          ? rhythmHere(dated)
          : null;
    // What was finished in its latest sprints here counts beside the file: a month's finishes
    // alone can make a four-week team look like a two-week one.
    const past = theirs
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(-RHYTHM_SPRINTS)
      .filter((s) => !known.includes(s))
      .map((s) => ({ name: s.name, doneDays: doneIn.get(s.id) ?? [] }));
    const work = team.map((g) => {
      const days = doneIn.get(here.get(g.key)?.sprint.id ?? "") ?? [];
      return days.length > g.doneDays.length ? { ...g, doneDays: days } : g;
    });
    const auto = chooseRhythm([...past, ...work], own, cadenceDays);
    const rhythm: Rhythm = {
      lengthDays: choices.lengthDays ?? auto.lengthDays,
      startDay: choices.startDay ?? (choices.lengthDays === undefined ? auto.startDay : undefined),
      anchor: choices.startDay === undefined ? auto.anchor : undefined,
    };
    const suggested = windowsFor(
      team.filter((g) => !g.given),
      rhythm
    );
    const placed = new Map(suggested);
    for (const g of team) {
      const sprint = here.get(g.key)?.sprint;
      if (g.given) placed.set(g.key, g.given);
      if (sprint && !hasSyntheticDates(sprint)) placed.set(g.key, daysHere(sprint));
    }
    if (placed.size === 0 && teams.length === 1) {
      // Only open work in the file: its sprints follow the team's own here.
      const agree = (s: Sprint) => team.some((g) => namesAgree(g.name, s.name));
      for (const s of theirs.length > 0 ? theirs : dated.filter(agree)) {
        placed.set(nameMatch(s.name), daysHere(s));
      }
    }
    const open = team.filter((g) => g.open && !placed.has(g.key)).map((g) => g.name);
    openWindows(open, placed, rhythm.lengthDays, today).forEach((d, key) => suggested.set(key, d));
    suggested.forEach((d, key) => windows.set(key, d));
    if (!first) {
      const start = Array.from(suggested.values())[0]?.start;
      first = { rhythm, startDay: start ? weekdayOf(start) : null };
    }
  }
  return {
    windows,
    lengthDays: first?.rhythm.lengthDays ?? choices.lengthDays ?? cadenceDays,
    startDay: first?.startDay ?? null,
  };
}

/** "Sprint 1 (Nov 2026)": for a sprint whose plain name another one here has. */
function namedApart(name: string, longer: string | undefined, start: string): string {
  if (longer) return cutText(longer, SPRINT_NAME_MAX);
  const day = isoDayNumber(start);
  if (day === null) return name;
  const when = new Date(`${start}T12:00:00`).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
  });
  return `${cutText(name, SPRINT_NAME_MAX - 12)} (${when})`;
}

/** What importing `read` with `choices` would do. */
export function planWorkHistory(
  read: HistoryRead,
  choices: HistoryChoices,
  context: PlanContext
): HistoryPlan {
  const { stories, sprints, today } = context;
  const skip = choices.skipTypes ?? defaultSkippedTypes(read);
  const left = { type: 0, dropped: 0, old: 0, active: 0, waiting: 0, overMost: 0 };
  const items: HistoryItem[] = [];
  for (const item of read.items) {
    if (skip.has(item.type)) left.type++;
    else if (item.state === "dropped") left.dropped++;
    else items.push(item);
  }
  const found = matchStories(items, stories);
  const groups = choices.sprints
    ? fileSprints(items, read.longerNames)
    : new Map<string, FileSprint>();
  const sprintKeyOf = (item: HistoryItem) => (choices.sprints ? lastSprint(item) : null);

  // The first day asked for takes a sprint whole, by the last day work in it was finished.
  const out = new Set<string>();
  const isOld = (day: string | null) => Boolean(choices.since && day && day < choices.since);
  groups.forEach((g, key) => {
    if (g.doneDays.length > 0 && isOld(isoFromDayNumber(latestOf(g.doneDays)))) out.add(key);
  });
  let early = 0;
  let wanted: HistoryItem[] = [];
  for (const item of items) {
    const key = sprintKeyOf(item);
    if (item.state === "done") {
      const old = isOld(localDay(item.doneAt));
      if (key ? out.has(key) : old) {
        left.old++;
        continue;
      }
      if (old && !found.has(item)) early++;
    } else if (!found.has(item)) {
      if (item.state === "active" && !choices.active) {
        left.active++;
        continue;
      }
      // Work a sprint held but nobody started is that sprint's unfinished work:
      // without it the sprint would read as if nothing had been carried over.
      if (item.state === "waiting" && !choices.waiting && !(key && !out.has(key))) {
        left.waiting++;
        continue;
      }
    }
    wanted.push(item);
  }

  // The most one import adds: whole sprints, newest first, open work before any.
  const added = wanted.filter((item) => !found.has(item));
  if (added.length > HISTORY_MAX_ITEMS) {
    const units = new Map<string, { items: HistoryItem[]; last: number }>();
    for (const item of added) {
      const id = sprintKeyOf(item) ?? `line ${item.line}`;
      const unit = units.get(id) ?? { items: [], last: -Infinity };
      unit.items.push(item);
      const day = item.state === "done" ? isoDayNumber(localDay(item.doneAt)) : null;
      unit.last = Math.max(unit.last, day ?? Infinity);
      units.set(id, unit);
    }
    const drop = new Set<HistoryItem>();
    let room = HISTORY_MAX_ITEMS;
    let full = false;
    Array.from(units)
      .sort(([, a], [, b]) => (a.last === b.last ? 0 : b.last - a.last))
      .forEach(([id, unit], i) => {
        full ||= i > 0 && unit.items.length > room;
        if (!full) {
          room -= unit.items.length;
          return;
        }
        unit.items.forEach((item) => drop.add(item));
        if (groups.has(id)) out.add(id);
      });
    left.overMost = drop.size;
    if (drop.size > 0) wanted = wanted.filter((item) => !drop.has(item));
  }

  // Which sprints here the file's are, and when the others ran.
  const byLast = Array.from(groups.values()).sort(
    (a, b) => latestOf(b.doneDays) - latestOf(a.doneDays)
  );
  const dating = byLast.filter((g, i) => i < RHYTHM_FROM || !out.has(g.key));
  const here = matchSprints(byLast, sprints, found, choices.same);
  const dated = dateSprints(dating, here, choices, context);
  const oneTeam = teamsOf(dating).length <= 1;
  const free = () => {
    const taken = new Set(Array.from(here.values(), (m) => m.sprint.id));
    return sprints.filter((s) => !taken.has(s.id));
  };
  for (const g of byLast) {
    const dates = g.given ?? dated.windows.get(g.key);
    if (out.has(g.key) || here.has(g.key) || !dates || !oneTeam) continue;
    if (choices.same?.[g.key] === "" || choices.dates?.[g.key]) continue;
    const same = sameDays(g.name, dates, free(), sprints);
    if (same) here.set(g.key, { sprint: same, by: "days" });
  }

  const namesHere = new Set(sprints.map((s) => nameMatch(s.name)));
  const windows = new Map<string, SprintDates>();
  const planned: PlannedSprint[] = [];
  // Listed by the dates before any typing, so a row doesn't move while its date is typed.
  const listedBy = new Map<string, string>();
  for (const [key, group] of Array.from(groups)) {
    if (out.has(key)) continue;
    const match = here.get(key);
    const typed = choices.dates?.[key];
    const from = group.given ?? dated.windows.get(key) ?? { start: "", end: "" };
    const dates = match
      ? daysHere(match.sprint)
      : { start: typed?.start ?? from.start, end: typed?.end ?? from.end };
    listedBy.set(key, match ? dates.start : from.start);
    const error = match ? undefined : dateError(dates);
    if (!error) windows.set(key, dates);
    const name = match
      ? match.sprint.name
      : namesHere.has(key)
        ? namedApart(group.name, group.longer, dates.start)
        : group.name;
    planned.push({
      key,
      name,
      ...(match && nameMatch(match.sprint.name) !== key ? { fileName: group.name } : {}),
      ...dates,
      dates: match ? "here" : typed ? "typed" : group.given ? "tracker" : "suggested",
      status:
        match?.sprint.status ??
        statusFromDates({ startDate: dates.start, endDate: dates.end }, today),
      finished: 0,
      points: null,
      unsized: 0,
      committed: choices.committed?.[key] ?? 0,
      outside: 0,
      ...(match ? { existingId: match.sprint.id, matchedBy: match.by } : {}),
      near: [],
      ...(error ? { error } : {}),
    });
  }
  const byKey = new Map(planned.map((s) => [s.key, s]));
  // Done here and opened again in the tracker since: still open, or finished on another day in
  // another sprint. Its story stays as it was done here, and counts there.
  const isAgain = (story: Story, item: HistoryItem): boolean => {
    if (story.status !== "done" || sameFinish(story, item)) return false;
    if (item.state !== "done") return true;
    const key = sprintOf(item, windows);
    if (!key || !story.sprintId || choices.same?.[key] === "") return false;
    return byKey.get(key)?.existingId !== story.sprintId;
  };
  // Closed sprints here whose total stays: the file doesn't name them, or they have their own numbers.
  const named = new Set(planned.map((s) => s.existingId));
  const fixed = new Set(
    sprints
      .filter((s) => s.status === "completed" && !(named.has(s.id) && goesByFile(s, stories)))
      .map((s) => s.id)
  );
  const isSettled = (story: Story, item: HistoryItem) =>
    story.status === "done" && (fixed.has(story.sprintId ?? "") || isAgain(story, item));
  for (const item of wanted) {
    if (item.state !== "done") continue;
    const key = sprintOf(item, windows);
    const sprint = key ? byKey.get(key) : undefined;
    if (!key || !sprint) continue;
    const story = found.get(item);
    if (story && isAgain(story, item)) continue;
    const points = story
      ? (newSize(story, item, isSettled(story, item)) ?? story.points)
      : item.points;
    sprint.finished++;
    if (points === undefined) sprint.unsized++;
    else sprint.points = round2((sprint.points ?? 0) + points);
    const w = windows.get(key);
    const day = localDay(item.doneAt);
    if (w && day && (day < w.start || day > w.end)) sprint.outside++;
  }
  // A sprint that work only passed through has no finish to date it by and
  // nothing to count: a form to fill in for no number, so it is left out. So
  // is one that is over with nothing but open work left lying in it.
  const kept = planned.filter(
    (s) =>
      s.finished > 0 ||
      s.existingId ||
      s.dates === "tracker" ||
      (groups.get(s.key)?.open && (s.start || s.dates === "typed"))
  );
  const place = (s: PlannedSprint) => listedBy.get(s.key) ?? "";
  kept.sort((a, b) => (place(a) < place(b) ? -1 : place(a) > place(b) ? 1 : 0));
  const keptKeys = new Map(kept.map((s) => [s.key, s]));

  // What happens to each item.
  const add: HistoryItem[] = [];
  const update: StoryUpdate[] = [];
  let unchanged = 0;
  for (const item of wanted) {
    const story = found.get(item);
    if (!story) {
      if (item.state === "waiting" && !choices.waiting && !keptKeys.has(sprintKeyOf(item) ?? "")) {
        left.waiting++;
      } else {
        add.push(item);
      }
      continue;
    }
    const working = story.status === "in_progress" || story.status === "review";
    const to: StoryUpdate["to"] | null =
      story.status === "done"
        ? null
        : item.state === "done"
          ? "done"
          : item.state === "active" && !working
            ? "active"
            : item.state === "waiting" && working
              ? "waiting"
              : null;
    const points = newSize(story, item, isSettled(story, item));
    const change =
      to ??
      (changesSprint(story, item, keptKeys, windows, today)
        ? "moved"
        : fills(story, item)
          ? "filled"
          : points !== undefined
            ? "resized"
            : null);
    if (change)
      update.push({ before: story, item, to: change, ...(points !== undefined ? { points } : {}) });
    else unchanged++;
  }

  const overHalf = (s: PlannedSprint, days: SprintHere) =>
    sharedDays(s, days) * 2 >= (isoDayNumber(s.end) as number) - (isoDayNumber(s.start) as number);
  const open = free().filter((s) => !hasSyntheticDates(s) && s.status !== "cancelled");
  for (const s of kept) {
    const match = here.get(s.key)?.sprint;
    const ofSprint = (x: Sprint): SprintHere => ({ id: x.id, name: x.name, ...daysHere(x) });
    if (!s.error) {
      s.near = open.map(ofSprint).filter((x) => sharedDays(s, x) > 0);
      const clash = match ? undefined : s.near.find((x) => overHalf(s, x));
      if (clash) s.overlaps = clash;
    }
    if (match) {
      s.near = [ofSprint(match), ...s.near];
      Object.assign(s, changeOf(match, s, { stories, add, update, windows, items, found, today }));
    }
  }

  const finishing = [
    ...add.filter((i) => i.state === "done"),
    ...update.filter((u) => u.to === "done").map((u) => u.item),
  ];
  const timed = [
    ...add.filter((i) => i.state === "done" && i.startedAt),
    ...update.filter((u) => u.to === "done" && startFor(u.before, u.item)),
  ].length;
  return {
    add,
    update,
    unchanged,
    sprints: kept,
    left,
    early,
    finished: finishing.length,
    timed,
    lengthDays: dated.lengthDays,
    startDay: dated.startDay,
  };
}

/** Where the file has an item now: the sprint it is in, or "" for the backlog when that sprint is over. */
function sprintNow(
  item: HistoryItem,
  kept: ReadonlyMap<string, PlannedSprint>,
  windows: ReadonlyMap<string, SprintDates>,
  today: string
): PlannedSprint | "" | null {
  const key = sprintOf(item, windows);
  const sprint = key ? kept.get(key) : undefined;
  if (!sprint || sprint.error) return null;
  // Not started, and its last sprint is over: back in the backlog, as closing one here does it.
  return item.state === "waiting" && sprint.end < today ? "" : sprint;
}

/** Whether a story here that nobody has placed since goes to another sprint by the file. */
function changesSprint(
  story: Story,
  item: HistoryItem,
  kept: ReadonlyMap<string, PlannedSprint>,
  windows: ReadonlyMap<string, SprintDates>,
  today: string
): boolean {
  if (!followsFile(story)) return false;
  // Done here, it stays where it was done; in no sprint, it doesn't join one it is open again in.
  if (story.status === "done" && (story.sprintId || item.state !== "done")) return false;
  const now = sprintNow(item, kept, windows, today);
  if (now === null) return false;
  if (now === "")
    return (
      story.sprintId !== undefined &&
      kept.get(lastSprint(item) ?? "")?.existingId === story.sprintId
    );
  return story.sprintId === undefined || now.existingId !== story.sprintId;
}

/** What the import changes on a sprint here, whose numbers follow the file only while it `goesByFile`. */
function changeOf(
  sprint: Sprint,
  planned: PlannedSprint,
  p: {
    stories: readonly Story[];
    add: readonly HistoryItem[];
    update: readonly StoryUpdate[];
    windows: ReadonlyMap<string, SprintDates>;
    items: readonly HistoryItem[];
    found: ReadonlyMap<HistoryItem, Story>;
    today: string;
  }
): Pick<PlannedSprint, "change" | "keeps"> {
  const isIn = (item: HistoryItem) => sprintOf(item, p.windows) === planned.key;
  const inIt = p.stories.filter((s) => s.sprintId === sprint.id);
  const was = sprint.pointsCompleted ?? null;
  const byStory = new Map(p.update.map((u) => [u.before.id, u]));
  // Its stories as they will be, then what comes into it. One that only gets a size or a start
  // day stays in its sprint, wherever the tracker has it by now.
  const goes = (u: StoryUpdate) => u.to !== "filled" && u.to !== "resized";
  const stays = inIt.filter((s) => {
    const u = byStory.get(s.id);
    return !u || !goes(u) || isIn(u.item);
  });
  const joins = p.update.filter((u) => goes(u) && isIn(u.item) && u.before.sprintId !== sprint.id);
  const adds = p.add.filter(isIn);
  const isDone = (s: Story) => s.status === "done" || byStory.get(s.id)?.to === "done";
  const sizeOf = (s: Story) => ({ points: byStory.get(s.id)?.points ?? s.points });
  const work = [
    ...stays.filter(isDone).map(sizeOf),
    ...joins
      .filter((u) => u.to === "done" || u.before.status === "done")
      .map((u) => sizeOf(u.before)),
    ...adds.filter((i) => i.state === "done"),
  ];
  const isClosed = sprint.status === "completed";
  const points = pointsOf(work);
  if (!goesByFile(sprint, inIt)) {
    const finishes = work.length > inIt.filter((s) => s.status === "done").length;
    return finishes ? { keeps: { points: isClosed ? was : null } } : {};
  }
  if (isClosed)
    return (points ?? 0) === (was ?? 0) ? {} : { change: { points, was, closes: false } };
  // Unfinished work the file doesn't mention would be shut in: that sprint is the team's to close.
  const inFile = new Set(Array.from(p.found.values(), (s) => s.id));
  const shutIn = stays.some((s) => !isDone(s) && !inFile.has(s.id));
  const over = planned.end < p.today && sprint.status !== "cancelled";
  return over && !shutIn ? { change: { points, was, closes: true } } : {};
}

/* ── The records ─────────────────────────────────────────────────────── */

const noon = (day: string) => new Date(`${day}T12:00:00`).toISOString();

/**
 * Whether work that went from the sprint starting on `from` to the one
 * starting on `to`, by `at`, was carried over unfinished. Out of a sprint
 * that hadn't begun, or into an earlier one or one beside it, it was only
 * planned again.
 */
const carriesOver = (from: string, to: string, at: string) =>
  from < to && from < (localDay(at) as string);

/**
 * The sprint moves the file shows: each sprint it was in, in order. Dated
 * by the sprint's first day (or when the item was created, if that came
 * later; or now, when that day is still to come), since no export says when
 * it was added, and marked `imported`, so nothing reads them as a record of
 * scope changing.
 */
function sprintMoves(
  item: HistoryItem,
  last: string | null,
  plan: HistoryPlan,
  ids: ReadonlyMap<string, string>,
  now: string
): StorySprintChange[] {
  const known = item.sprints
    .map(nameMatch)
    .flatMap((key) => {
      const sprint = plan.sprints.find((s) => s.key === key);
      const id = ids.get(key);
      return sprint && id ? [{ key, id, start: sprint.start }] : [];
    })
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const upTo = known.findIndex((s) => s.key === last);
  const path = upTo >= 0 ? known.slice(0, upTo + 1) : known;
  let at = item.createdAt ?? "";
  return path.map((s, i) => {
    const start = noon(s.start);
    // Never before it existed, before the move before it, after it was done, or in days to come.
    if (!at || start > at) at = start;
    if (item.doneAt && at > item.doneAt) at = item.doneAt;
    if (at > now) at = now;
    const left = i > 0 ? path[i - 1] : null;
    return {
      sprintId: s.id,
      at,
      ...(left ? { from: left.id } : {}),
      ...(left && carriesOver(left.start, s.start, at) ? { carriedOver: true } : {}),
      ...(item.points !== undefined ? { points: item.points } : {}),
      imported: true,
    };
  });
}

export interface HistoryRecords {
  sprints: Sprint[];
  stories: Story[];
  /** The stories it changes, as they were. */
  before: Story[];
  /** Sprints here whose total or status it changes, as they were and as they become. */
  changed: { before: Sprint; after: Sprint }[];
}

/**
 * What the plan saves. The tracker is named as the new stories' source;
 * `existing` is the sprints already here.
 */
export function historyRecords(
  plan: HistoryPlan,
  tracker: Tracker,
  newId: (kind: "story" | "sprint") => string,
  existing: readonly Sprint[],
  now: string = new Date().toISOString()
): HistoryRecords {
  const ids = new Map<string, string>();
  const sprints: Sprint[] = [];
  const changed: HistoryRecords["changed"] = [];
  const windows = new Map<string, SprintDates>();
  for (const s of plan.sprints) {
    if (s.error) continue;
    const id = s.existingId ?? newId("sprint");
    ids.set(s.key, id);
    windows.set(s.key, { start: s.start, end: s.end });
    if (s.existingId) {
      const before = existing.find((e) => e.id === s.existingId);
      if (before && s.change) {
        const after: Sprint = { ...before, status: s.change.closes ? "completed" : before.status };
        if (s.change.points !== null) after.pointsCompleted = s.change.points;
        else delete after.pointsCompleted;
        changed.push({ before, after });
      }
      continue;
    }
    sprints.push({
      id,
      name: s.name,
      startDate: s.start,
      endDate: s.end,
      pointsPlanned: s.committed,
      status: s.status,
      // A running sprint is counted when it closes.
      ...(s.status === "completed" && s.points !== null ? { pointsCompleted: s.points } : {}),
    });
  }

  const today = localDay(now) ?? "";
  /** Where the file has it: its sprint's id, or that it went back to the backlog when that ended. */
  const place = (item: HistoryItem) => {
    const last = sprintOf(item, windows);
    const held = last ? ids.get(last) : undefined;
    const over = windows.get(last ?? "")?.end;
    const returned =
      item.state === "waiting" && held !== undefined && over !== undefined && over < today;
    return { last, held, over, returned };
  };
  const stories = plan.add.map((item): Story => {
    const { last, held, over, returned } = place(item);
    const moves = held ? sprintMoves(item, last, plan, ids, now) : [];
    const id = returned ? undefined : held;
    if (returned) {
      moves.push({
        from: held,
        at: noon(over as string),
        carriedOver: true,
        ...(item.points !== undefined ? { points: item.points } : {}),
        imported: true,
      });
    }
    const key = item.key && item.key.length <= STORY_TICKET_KEY_MAX ? item.key : undefined;
    // Never created after it was started or done, which a re-created ticket can say.
    const created = [item.createdAt, item.startedAt, item.doneAt].filter(Boolean).sort()[0] ?? now;
    return {
      id: newId("story"),
      title: savedTitle(item.title),
      status:
        item.state === "done"
          ? "done"
          : item.state === "active"
            ? "in_progress"
            : id
              ? "todo"
              : "backlog",
      createdAt: created,
      ...(item.points !== undefined ? { points: item.points, importedPoints: item.points } : {}),
      ...(item.owner ? { owner: item.owner } : {}),
      ...(item.workType ? { workType: item.workType } : {}),
      ...(item.startedAt && item.state !== "waiting" ? { startedAt: item.startedAt } : {}),
      ...(item.doneAt ? { doneAt: item.doneAt } : {}),
      // Date-only exports often give both transitions the same timestamp.
      // Preserve the explicit start so it isn't read as a jump from To do.
      ...(item.startedAt && item.doneAt && item.startedAt === item.doneAt && item.state === "done"
        ? {
            statusHistory: [
              { status: "in_progress" as const, from: "todo" as const, at: item.startedAt },
              { status: "done" as const, from: "in_progress" as const, at: item.doneAt },
            ],
          }
        : {}),
      ...(id ? { sprintId: id } : {}),
      ...(moves.length > 0 ? { sprintHistory: moves } : {}),
      ...(key ? { ticketKey: key, sourceRef: { tool: tracker, id: key } } : {}),
    };
  });

  const startOf = new Map(existing.map((s) => [s.id, s.startDate.slice(0, 10)]));
  const before: Story[] = [];
  for (const { before: was, item, to, points } of plan.update) {
    before.push(was);
    let next =
      to === "done" || to === "active" || to === "waiting"
        ? withFileStatus(was, item, to, now)
        : was;
    if (points !== undefined) next = { ...next, points };
    // Same as the file's: until somebody sizes it here, the next file may change it.
    if (next.points !== undefined && next.points === item.points) {
      next = { ...next, importedPoints: next.points };
    }
    const began = isStarted(next) && !next.startedAt ? startFor(next, item) : undefined;
    if (began) next = withStart(next, began);
    const { last, held, over, returned } = place(item);
    const size = next.points !== undefined ? { points: next.points } : {};
    const moveTo = (change: StorySprintChange) => {
      next = {
        ...next,
        sprintHistory: [...(next.sprintHistory ?? []), change].slice(-STORY_SPRINT_HISTORY_CAP),
      };
      if (change.sprintId) next.sprintId = change.sprintId;
      else delete next.sprintId;
    };
    if (to === "filled" || to === "resized") {
      stories.push(next);
      continue;
    }
    if (returned && next.sprintId === held) {
      moveTo({ from: held, at: noon(over as string), carriedOver: true, ...size, imported: true });
    } else if (last && held && !returned && next.sprintId !== held) {
      const from = next.sprintId;
      const { start } = windows.get(last) as SprintDates;
      const at = [noon(start), item.doneAt ?? now, now].sort()[0];
      const left = from ? startOf.get(from) : undefined;
      moveTo({
        sprintId: held,
        at,
        ...(from ? { from } : {}),
        ...(left && carriesOver(left, start, at) ? { carriedOver: true } : {}),
        ...size,
        imported: true,
      });
    }
    // A story waits in to do while it is in a sprint and in the backlog while it isn't.
    if (next.status === "todo" || next.status === "backlog") {
      next = withStoryStatus(next, next.sprintId ? "todo" : "backlog", now);
    }
    stories.push(next);
  }
  return { sprints, stories, before, changed };
}

/** `story` begun on `at`, in place of the day an import only found it begun. */
function withStart(story: Story, at: string): Story {
  const history = story.statusHistory?.map(({ seen, ...change }) =>
    seen && change.at > at ? { ...change, at } : { ...change, ...(seen ? { seen } : {}) }
  );
  return { ...story, startedAt: at, ...(history ? { statusHistory: history } : {}) };
}

/** `story` as far along as the file has it, with the dates the file and this workspace know. */
function withFileStatus(
  story: Story,
  item: HistoryItem,
  to: "done" | "active" | "waiting",
  now: string
): Story {
  if (to === "waiting") return withStoryStatus(story, story.sprintId ? "todo" : "backlog", now);
  const started = startFor(story, item);
  let next: Story = story;
  if (started || to === "active") {
    next = withStoryStatus(next, "in_progress", started ?? now);
    // In progress by today, since nobody knows when: seen, not started, today.
    if (!started && next.statusHistory && next !== story) {
      const history = next.statusHistory;
      next = {
        ...next,
        statusHistory: [...history.slice(0, -1), { ...history[history.length - 1], seen: true }],
      };
    }
  }
  if (to === "done" && item.doneAt) next = withStoryStatus(next, "done", item.doneAt);
  next = { ...next };
  if (started) next.startedAt = started;
  // Nobody saw it begin: work without a cycle time, not one counted from this import.
  else delete next.startedAt;
  return next;
}
