/**
 * What of a tracker's file is here already, so that importing next month's
 * file adds next month's work and nothing twice.
 *
 * Stories are matched by ticket key. A table without keys is matched by
 * title and the day the work was done (or started, while it is open), one
 * story to one row. Sprints are matched by the work finished in them first:
 * a sprint renamed here is still the one its stories are in. Work finished
 * again after that sprint was opened again since, and tells nothing about
 * the sprint it is in now. Then by name, when the days agree ("Sprint 1" may
 * be last year's), by the open work in them, and by days. Pure.
 */

import type { Sprint, Story } from "@/lib/stores/workspace-types";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { hasSyntheticDates, localDay } from "@/lib/sprints/series";
import { cutText } from "@/lib/utils/cut-text";
import type { HistoryItem } from "./read";
import { byNumbers, nameMatch, type SprintDates, type SprintGroup } from "./windows";

/** The longest title a story keeps. */
export const STORY_TITLE_MAX = 200;
/** An item's title as the story of it is saved. */
export const savedTitle = (title: string) => cutText(title, STORY_TITLE_MAX).trimEnd();

/** A ticket key as matched: "pay-12" is "PAY-12". */
const keyMatch = (key: string) => key.trim().replace(/\s+/g, " ").toUpperCase();
const titleMatch = (title: string) => nameMatch(savedTitle(title));

/** The story each item of the file is here as. No story stands for two items. */
export function matchStories(
  items: readonly HistoryItem[],
  stories: readonly Story[]
): Map<HistoryItem, Story> {
  const found = new Map<HistoryItem, Story>();
  const free = new Set(stories);
  const take = (item: HistoryItem, story: Story) => {
    found.set(item, story);
    free.delete(story);
  };

  const byKey = new Map<string, Story>();
  for (const story of stories) {
    const key = story.ticketKey?.trim();
    if (key && !byKey.has(keyMatch(key))) byKey.set(keyMatch(key), story);
  }
  for (const item of items) {
    const story = item.key ? byKey.get(keyMatch(item.key)) : undefined;
    if (story && free.has(story)) take(item, story);
  }

  /** Pairs what is left by `mark`; two tickets with different keys are never one. */
  const pair = (
    ofItem: (item: HistoryItem) => string | null,
    ofStory: (story: Story) => string | null,
    fits: (item: HistoryItem, story: Story) => boolean = () => true
  ) => {
    const shelf = new Map<string, Story[]>();
    free.forEach((story) => {
      const mark = ofStory(story);
      if (mark !== null) shelf.set(mark, [...(shelf.get(mark) ?? []), story]);
    });
    if (shelf.size === 0) return;
    for (const item of items) {
      if (found.has(item)) continue;
      const mark = ofItem(item);
      const story = (mark === null ? undefined : shelf.get(mark))?.find(
        (s) => free.has(s) && !(item.key && s.ticketKey?.trim()) && fits(item, s)
      );
      if (story) take(item, story);
    }
  };
  const on = (title: string, iso: string | undefined) => {
    const day = localDay(iso);
    return day ? `${titleMatch(title)}\n${day}` : null;
  };
  const isOpen = (story: Story) => story.status !== "done";

  // Done under the same title on the same day.
  pair(
    (item) => (item.state === "done" ? on(item.title, item.doneAt) : null),
    (story) => (isOpen(story) ? null : on(story.title, story.doneAt))
  );
  // Open here, and begun on the same day by the file.
  pair(
    (item) => on(item.title, item.startedAt),
    (story) => (isOpen(story) ? on(story.title, story.startedAt) : null)
  );
  // Open here with no start to compare: by title, unless it was done before it was written here.
  pair(
    (item) => (item.key ? null : titleMatch(item.title)),
    (story) => (isOpen(story) ? titleMatch(story.title) : null),
    (item, story) =>
      !(item.startedAt && story.startedAt) &&
      !(item.doneAt && story.createdAt && item.doneAt < story.createdAt.slice(0, 10))
  );
  return found;
}

/** How a sprint of the file was recognised here. */
export type MatchedBy = "picked" | "stories" | "name" | "days";

export interface SprintMatch {
  sprint: Sprint;
  by: MatchedBy;
}

/** Sprints of the file by the work they hold: which story here each of its items is. */
export interface FileSprint extends SprintGroup {
  key: string;
  /** Its next longer name ("R4 Sprint 1"), which an earlier file may have needed. */
  longer?: string;
  items: HistoryItem[];
}

/**
 * Whether the file has a story done here as finished on that same day. On
 * another day it was finished again, and may be in another sprint by now.
 */
export const sameFinish = (story: Story, item: HistoryItem) =>
  story.status === "done" &&
  item.doneAt !== undefined &&
  localDay(item.doneAt) === localDay(story.doneAt);

/**
 * Whether work done in a sprint here was finished in it by the file too: on
 * that same day, or on another of the sprint's days, as a board kept by hand
 * can be a day behind. Finished after it, it was opened again since.
 */
function finishedIn(sprint: Sprint, story: Story, item: HistoryItem): boolean {
  if (sameFinish(story, item)) return true;
  const day = localDay(item.doneAt);
  if (story.status !== "done" || !day || hasSyntheticDates(sprint)) return false;
  const { start, end } = daysHere(sprint);
  return day >= start && day <= end;
}

/**
 * Whether a sprint here can be this one by when its work was finished, give
 * or take `slack` days. With nothing finished, it can't when all its work
 * began after the sprint here was over, or, with nothing begun, when some of
 * it wasn't written until then: names start again at 1 each year.
 */
function sameTime(group: FileSprint, sprint: Sprint, slack: number): boolean {
  if (hasSyntheticDates(sprint)) return true;
  const ended = (isoDayNumber(sprint.endDate) as number) + slack;
  if (group.doneDays.length === 0) {
    const daysOf = (stamp: "startedAt" | "createdAt") =>
      group.items.flatMap((i) => isoDayNumber(localDay(i[stamp])) ?? []);
    const began = daysOf("startedAt");
    return began.length > 0
      ? began.some((day) => day <= ended)
      : daysOf("createdAt").every((day) => day <= ended);
  }
  const days = [...group.doneDays].sort((a, b) => a - b);
  const mid = days[Math.floor((days.length - 1) / 2)];
  return mid >= (isoDayNumber(sprint.startDate) as number) - slack && mid <= ended;
}
/** A name tells enough that late work, or dates typed a week off, don't break the match. */
const NAME_SLACK = 14;

/**
 * Whether open work says that the sprint it is in here is this one. It may
 * have moved on since: only when the days agree, or, in a sprint nothing is
 * finished in yet, when this is the one sprint the file ever had it in. A
 * sprint with another number is the next one, whatever is in it now.
 */
const openWorkTells = (group: FileSprint, item: HistoryItem, sprint: Sprint) =>
  byNumbers(group.name, sprint.name) === 0 &&
  (group.doneDays.length > 0 ? sameTime(group, sprint, 0) : item.sprints.length < 2);

/**
 * The sprints of the file that are here, by what the person picked, by
 * their stories and by name. `picked` holds a sprint's id, or "" for one
 * that is to be made new.
 */
export function matchSprints(
  groups: readonly FileSprint[],
  sprints: readonly Sprint[],
  found: ReadonlyMap<HistoryItem, Story>,
  picked: Readonly<Record<string, string>> = {}
): Map<string, SprintMatch> {
  const out = new Map<string, SprintMatch>();
  const free = new Map(sprints.map((s) => [s.id, s]));
  const take = (key: string, id: string, by: MatchedBy) => {
    const sprint = free.get(id);
    if (!sprint || out.has(key) || picked[key] === "") return;
    out.set(key, { sprint, by });
    free.delete(id);
  };
  for (const g of groups) if (picked[g.key]) take(g.key, picked[g.key], "picked");

  /** Each group's sprint by its stories here: those `finishedIn` it, or the open ones that can tell. */
  const takeByStories = (finished: boolean) => {
    const shares = groups.flatMap((g) => {
      if (out.has(g.key)) return [];
      const held = g.items.flatMap((item) => {
        const story = found.get(item);
        const sprint = story?.sprintId ? free.get(story.sprintId) : undefined;
        return story && sprint
          ? [{ item, sprint, open: story.status !== "done", done: finishedIn(sprint, story, item) }]
          : [];
      });
      if (!finished && held.some((h) => h.done)) return [];
      const proof = held.filter((h) =>
        finished ? h.done : h.open && openWorkTells(g, h.item, h.sprint)
      );
      const tally = new Map<string, number>();
      for (const { sprint } of proof) tally.set(sprint.id, (tally.get(sprint.id) ?? 0) + 1);
      // Most of them: a few were put elsewhere since.
      return Array.from(tally)
        .filter(([, n]) => n > proof.length / 2)
        .map(([id, n]) => ({ key: g.key, id, n }));
    });
    for (const s of shares.sort((a, b) => b.n - a.n)) take(s.key, s.id, "stories");
  };
  // Work finished in a sprint here was finished in that sprint.
  takeByStories(true);

  const byName = new Map<string, Sprint[]>();
  for (const s of sprints) {
    byName.set(nameMatch(s.name), [...(byName.get(nameMatch(s.name)) ?? []), s]);
  }
  for (const g of groups) {
    const names = [g.key, ...(g.longer ? [nameMatch(g.longer)] : [])];
    const same = names
      .flatMap((name) => byName.get(name) ?? [])
      .find((s) => free.has(s.id) && sameTime(g, s, NAME_SLACK));
    if (same) take(g.key, same.id, "name");
  }
  takeByStories(false);
  return out;
}

/** Words any team's sprint can have in its name. */
const COMMON =
  /^(sprint|cycle|iteration|week|wk|pi|q|to|the|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)$/;

/** The words of a sprint's name that tell a team or a goal, not "Sprint 12, 7–20 Dec". */
function ownWords(name: string): string[] {
  return (nameMatch(name).match(/[^\W\d_]{2,}/g) ?? []).filter((w) => !COMMON.test(w));
}

/** Whether two sprints' names can be one team's: they share a word of their own, or one has none. */
export function namesAgree(a: string, b: string): boolean {
  const [x, y] = [ownWords(a), ownWords(b)];
  return x.length === 0 || y.length === 0 || x.some((w) => y.includes(w));
}

/** What stands before a sprint's own number, in any year or quarter: "team 1 sprint" in "Team 1 Sprint 7 of 9". */
function beforeNumber(name: string): string {
  const plain = nameMatch(name)
    .replace(/\(.*\)|\b20\d\d\b/g, "")
    .replace(/\b(q|pi ?)\d+/g, "$1");
  const own = /^.*?\b(sprint|cycle|iteration)\W*(?=\d)/.exec(plain)?.[0];
  return (own ?? plain.replace(/\d+\D*$/, "")).trim();
}

/**
 * Whether two sprints' names are one team's for sure: the same before their
 * number, and what is a word of their own after it isn't another one. "Team
 * 1" and "Team 2" are two, and so are "Sprint 12 - Pay" and "- Search".
 */
export function sameTeam(a: string, b: string): boolean {
  if (beforeNumber(a) !== beforeNumber(b)) return false;
  const [x, y] = [ownWords(a), ownWords(b)];
  return x.length === 0 ? y.length === 0 : x.some((w) => y.includes(w));
}

/**
 * Whether what stands before two sprints' numbers can be one team: the same,
 * less of it or nothing, as in "PAY Web", "PAY" and "Sprint 7", but not
 * "Team 1" and "Team 2".
 */
function teamsAgree(a: string, b: string): boolean {
  const [x, y] = [a, b].map(beforeNumber).map((before) =>
    // Only before the word is a number a team's: "Pay, 16 to 29 Nov" has none.
    /(sprint|cycle|iteration)\W*$/.test(before)
      ? (before.match(/[^\W_]+/g) ?? []).filter((w) => !COMMON.test(w))
      : ownWords(before)
  );
  return x.every((w) => y.includes(w)) || y.every((w) => x.includes(w));
}

/** The days two spans of dates share. */
export function sharedDays(a: SprintDates, b: SprintDates): number {
  const from = Math.max(isoDayNumber(a.start) ?? 0, isoDayNumber(b.start) ?? 0);
  const to = Math.min(isoDayNumber(a.end) ?? -1, isoDayNumber(b.end) ?? -1);
  return Math.max(0, to - from + 1);
}

/** A sprint here's own days. */
export const daysHere = (s: Sprint): SprintDates => ({
  start: s.startDate.slice(0, 10),
  end: s.endDate.slice(0, 10),
});

/** Whether a sprint here is of another team than `name`: that one's sprints here ran beside this one's. */
function ranBeside(name: string, sprint: Sprint, all: readonly Sprint[]): boolean {
  if (sameTeam(name, sprint.name)) return false;
  const dated = all.filter((s) => s.status !== "cancelled" && !hasSyntheticDates(s));
  const own = dated.filter((s) => sameTeam(name, s.name));
  return dated.some(
    (s) =>
      sameTeam(sprint.name, s.name) && own.some((o) => sharedDays(daysHere(o), daysHere(s)) > 3)
  );
}

/**
 * The one of `sprints` that ran on the same days (a weekend at the end
 * doesn't count) under a name that can be the same team's: a sprint the
 * team called "Sprint 3" here and its tracker "PAY Sprint 3". Not where
 * those are two teams by `all` the sprints here.
 */
export function sameDays(
  name: string,
  dates: SprintDates,
  sprints: readonly Sprint[],
  all: readonly Sprint[] = sprints
): Sprint | undefined {
  const [start, end] = [isoDayNumber(dates.start), isoDayNumber(dates.end)];
  if (start === null || end === null) return undefined;
  return sprints.find(
    (s) =>
      !hasSyntheticDates(s) &&
      Math.abs((isoDayNumber(s.startDate) as number) - start) <= 1 &&
      Math.abs((isoDayNumber(s.endDate) as number) - end) <= 3 &&
      namesAgree(name, s.name) &&
      teamsAgree(name, s.name) &&
      !ranBeside(name, s, all)
  );
}
