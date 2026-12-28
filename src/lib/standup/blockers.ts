/**
 * Standup blockers. Each day's update carries its own words, so a blocker
 * said on Monday, Tuesday and Wednesday is three entries. It is still one
 * blocker, raised on Monday: this is the one place that says so, for the
 * Standup page, its digest and weekly note, the Sprint Cockpit, the Team
 * Dashboard and the agent actions.
 *
 *   - The same blocker: the same person and the same words, whatever the
 *     capitals, spaces or closing full stop. Two people with the same words
 *     have one each.
 *   - It is as old as the first day it was said since it was last resolved.
 *   - Resolving any day's copy resolves the ones before it. Resolve writes
 *     that on every copy; in updates saved before it did, only the pressed
 *     copy carries the mark, and `settleBlockers` reads the older ones as
 *     resolved too.
 */

import type { StandupEntry } from "@/lib/stores/workspace-types";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { nameKey } from "@/lib/team/names";
import { saysNoBlocker } from "./no-blocker";

/** Whether an update names a blocker: "None", "n/a" and the like don't (`saysNoBlocker`). */
export const hasBlocker = (e: Pick<StandupEntry, "blockers">) =>
  (e.blockers ?? "").trim().length > 0 && !saysNoBlocker(e.blockers);

/** A blocker still in the way: one the team marked resolved isn't. */
export const hasOpenBlocker = (e: Pick<StandupEntry, "blockers" | "blockerResolved">): boolean =>
  hasBlocker(e) && !e.blockerResolved;

/** The same for every copy of a blocker: who said it, and its words. */
export function blockerKey(e: Pick<StandupEntry, "member" | "blockers">): string {
  const words = (e.blockers ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s.!…]+$/, "");
  return `${nameKey(e.member)}|${words}`;
}

/** One blocker, over every day it was said. */
export interface StandupBlocker {
  key: string;
  /** Its latest copy: the words as they were last said. */
  entry: StandupEntry;
  /** Every copy, oldest first. */
  copies: StandupEntry[];
  /** The day it was first said, YYYY-MM-DD. */
  since: string;
  /** On how many days it was said. */
  days: number;
  /** Who can clear it: the last name given for it, on any day. */
  dri?: string;
  /** The copy that was sent on (to Impediments), else the latest one. */
  sent: StandupEntry;
}

const byDay = (a: StandupEntry, b: StandupEntry) =>
  a.date.localeCompare(b.date) || a.timestamp - b.timestamp;

/** The last item `match` picks (lib target: no Array.findLast). */
function lastOf<T>(list: readonly T[], match: (x: T) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (match(list[i])) return list[i];
  return undefined;
}

function grouped(entries: readonly StandupEntry[]): StandupBlocker[] {
  const groups = new Map<string, StandupEntry[]>();
  for (const e of entries) {
    const key = blockerKey(e);
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }
  return Array.from(groups.entries()).map(([key, list]) => {
    const copies = list.sort(byDay);
    const entry = copies[copies.length - 1];
    const dri = lastOf(copies, (e) => Boolean(e.blockerDri?.trim()))?.blockerDri?.trim();
    return {
      key,
      entry,
      copies,
      since: copies[0].date,
      days: new Set(copies.map((e) => e.date)).size,
      ...(dri ? { dri } : {}),
      sent: lastOf(copies, (e) => (e.sentTo?.length ?? 0) > 0) ?? entry,
    };
  });
}

/** The blockers no one has resolved yet, each once, oldest first. */
export function openBlockers(entries: readonly StandupEntry[]): StandupBlocker[] {
  return grouped(entries.filter(hasOpenBlocker)).sort((a, b) => byDay(a.copies[0], b.copies[0]));
}

/** The resolved ones, each once, the latest first. */
export function resolvedBlockers(entries: readonly StandupEntry[]): StandupBlocker[] {
  return grouped(entries.filter((e) => hasBlocker(e) && e.blockerResolved)).sort((a, b) =>
    byDay(b.entry, a.entry)
  );
}

/** Each open copy's blocker, by the copy's id: what a day's card shows. */
export function openBlockersByEntry(
  entries: readonly StandupEntry[]
): ReadonlyMap<string, StandupBlocker> {
  const map = new Map<string, StandupBlocker>();
  for (const b of openBlockers(entries)) for (const e of b.copies) map.set(e.id, b);
  return map;
}

/**
 * The blockers said on `date` and still open, each once, in the order of
 * the day's updates and as they stood that day: a later copy doesn't count.
 */
export function openBlockersOn(entries: readonly StandupEntry[], date: string): StandupBlocker[] {
  const byEntry = openBlockersByEntry(entries.filter((e) => e.date <= date));
  const said = new Set<StandupBlocker>();
  for (const e of entries) {
    const b = e.date === date ? byEntry.get(e.id) : undefined;
    if (b) said.add(b);
  }
  return Array.from(said);
}

/** Every copy of `entry`'s blocker, resolved or not, oldest first; none without a blocker. */
export function blockerCopies(
  entries: readonly StandupEntry[],
  entry: Pick<StandupEntry, "member" | "blockers">
): StandupEntry[] {
  if (!hasBlocker(entry)) return [];
  const key = blockerKey(entry);
  return entries.filter((e) => hasBlocker(e) && blockerKey(e) === key).sort(byDay);
}

/** The entry with its blocker resolved, or reopened; the same object when it already is. */
export function withResolved(entry: StandupEntry, resolved: boolean): StandupEntry {
  if (Boolean(entry.blockerResolved) === resolved) return entry;
  if (resolved) return { ...entry, blockerResolved: true };
  const { blockerResolved, ...rest } = entry;
  void blockerResolved;
  return rest;
}

/**
 * The entries with every copy said up to a resolved one read as resolved.
 * One said again after that day is a new blocker and stays open. The same
 * list comes back when there is nothing to settle.
 */
export function settleBlockers(entries: StandupEntry[]): StandupEntry[] {
  const closed = new Map<string, string>();
  for (const e of entries) {
    if (!e.blockerResolved || !hasBlocker(e)) continue;
    const key = blockerKey(e);
    const day = closed.get(key);
    if (day === undefined || e.date > day) closed.set(key, e.date);
  }
  if (closed.size === 0) return entries;
  return entries.map((e) => {
    if (!hasOpenBlocker(e)) return e;
    const day = closed.get(blockerKey(e));
    return day !== undefined && e.date <= day ? withResolved(e, true) : e;
  });
}

/** How many days old a blocker first said on `since` is on `day`: 0 that same day. */
export function blockerAge(since: string, day: string): number {
  const from = isoDayNumber(since);
  const to = isoDayNumber(day);
  return from === null || to === null ? 0 : Math.max(0, to - from);
}

/** "today", "1 day", "4 days". */
export function ageLabel(days: number): string {
  if (days <= 0) return "today";
  return days === 1 ? "1 day" : `${days} days`;
}
