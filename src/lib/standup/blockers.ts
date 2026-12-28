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
 *     that on every copy, with one time for all of them; in updates saved
 *     before it did, only the pressed copy carries the mark, and
 *     `settleBlockers` reads the older ones as resolved too.
 *   - Said again after that it is another blocker. That time tells the two
 *     apart once both are resolved, so Reopen takes the last one only.
 */

import type { StandupEntry, StandupMode } from "@/lib/stores/workspace-types";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { nameKey } from "@/lib/team/names";
import { saysNoBlocker } from "./no-blocker";

/** Whether an update names a blocker: "None", "n/a" and the like don't (`saysNoBlocker`). */
export const hasBlocker = (e: Pick<StandupEntry, "blockers">) =>
  (e.blockers ?? "").trim().length > 0 && !saysNoBlocker(e.blockers);

/** A blocker still in the way: one the team marked resolved isn't. */
export const hasOpenBlocker = (e: Pick<StandupEntry, "blockers" | "blockerResolved">): boolean =>
  hasBlocker(e) && !e.blockerResolved;

/** A blocker's words as they are compared: no capitals, extra spaces or closing full stop. */
const wordsOf = (blockers: string | undefined): string =>
  (blockers ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s.!…]+$/, "");

/** The same for every copy of a blocker: who said it, and its words. */
export const blockerKey = (e: Pick<StandupEntry, "member" | "blockers">): string =>
  `${nameKey(e.member)}|${wordsOf(e.blockers)}`;

/** Whether one person's two texts name the same blocker (`blockerKey`). */
export const sameBlocker = (a: string | undefined, b: string | undefined): boolean =>
  wordsOf(a) === wordsOf(b);

/** The same for every copy of one time it was in the way: still open, or closed by one Resolve. */
export const timeKey = (
  e: Pick<StandupEntry, "member" | "blockers" | "blockerResolved" | "blockerResolvedAt">
): string => `${blockerKey(e)}|${e.blockerResolved ? `resolved ${e.blockerResolvedAt ?? ""}` : ""}`;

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
  /** Who can clear it, as its latest copy has it (`driOn`). */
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

/**
 * Who can clear the blocker, as of one of its copies: what the last copy up
 * to it that has the field says. An empty name was taken away in the editor;
 * a copy without the field says nothing (a new post starts blank, and a live
 * one never asks), so the name stays as it was.
 */
export function driOn(
  { copies }: Pick<StandupBlocker, "copies">,
  entry: StandupEntry
): string | undefined {
  const by = lastOf(copies, (e) => byDay(e, entry) <= 0 && typeof e.blockerDri === "string");
  return by?.blockerDri?.trim() || undefined;
}

function grouped(
  entries: readonly StandupEntry[],
  keyOf: (e: StandupEntry) => string = blockerKey
): StandupBlocker[] {
  const groups = new Map<string, StandupEntry[]>();
  for (const e of entries) {
    const key = keyOf(e);
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }
  return Array.from(groups.entries()).map(([key, list]) => {
    const copies = list.sort(byDay);
    const entry = copies[copies.length - 1];
    const dri = driOn({ copies }, entry);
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

/** The resolved ones, each once for every time it was resolved, the latest first. */
export function resolvedBlockers(entries: readonly StandupEntry[]): StandupBlocker[] {
  return grouped(
    entries.filter((e) => hasBlocker(e) && e.blockerResolved),
    timeKey
  ).sort((a, b) => byDay(b.entry, a.entry));
}

/** One as an agent's list gives it: its latest copy, with what an earlier day's copy adds. */
export const blockerRow = (b: StandupBlocker) => ({
  ...b.entry,
  raisedOn: b.since,
  ...(b.dri ? { blockerDri: b.dri } : {}),
  ...(b.sent.sentTo ? { sentTo: b.sent.sentTo } : {}),
});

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
 * `mode` takes only those said in one of that mode's updates.
 */
export function openBlockersOn(
  entries: readonly StandupEntry[],
  date: string,
  mode?: StandupMode
): StandupBlocker[] {
  const byEntry = openBlockersByEntry(entries.filter((e) => e.date <= date));
  const said = new Set<StandupBlocker>();
  for (const e of entries) {
    const asked = e.date === date && (!mode || (e.mode ?? "live") === mode);
    const b = asked ? byEntry.get(e.id) : undefined;
    if (b) said.add(b);
  }
  return Array.from(said);
}

/** Every copy of `entry`'s blocker, open or resolved, oldest first. */
function copiesOf(entries: readonly StandupEntry[], entry: StandupEntry): StandupEntry[] {
  const key = blockerKey(entry);
  return entries.filter((e) => hasBlocker(e) && blockerKey(e) === key).sort(byDay);
}

/** What Resolve on `entry` closes: every open copy; none when it is resolved already. */
export function copiesToResolve(
  entries: readonly StandupEntry[],
  entry: StandupEntry
): StandupEntry[] {
  return hasOpenBlocker(entry) ? copiesOf(entries, entry).filter(hasOpenBlocker) : [];
}

/**
 * What Reopen on `entry` opens: the copies the same Resolve closed, and any
 * resolved later (a blocker closed on a later day can't be open on this
 * one). Those of an earlier Resolve stay closed: that was another time.
 * With no time noted only `entry` itself is sure to belong.
 */
export function copiesToReopen(
  entries: readonly StandupEntry[],
  entry: StandupEntry
): StandupEntry[] {
  if (!hasBlocker(entry) || !entry.blockerResolved) return [];
  const closed = copiesOf(entries, entry).filter((e) => e.blockerResolved);
  const at = entry.blockerResolvedAt;
  const from = (at && closed.find((e) => e.blockerResolvedAt === at)?.date) || entry.date;
  return closed.filter((e) => e.date >= from);
}

/** The entry with its blocker resolved at `at` (ISO); the same object when it already is. */
export function resolvedEntry(entry: StandupEntry, at: string | undefined): StandupEntry {
  if (entry.blockerResolved) return entry;
  return { ...entry, blockerResolved: true, ...(at ? { blockerResolvedAt: at } : {}) };
}

/** The entry with its blocker open again; the same object when it already is. */
export function reopenedEntry(entry: StandupEntry): StandupEntry {
  if (!entry.blockerResolved) return entry;
  const { blockerResolved, blockerResolvedAt, ...rest } = entry;
  void blockerResolved;
  void blockerResolvedAt;
  return rest;
}

/**
 * The entries with every copy said up to a resolved one read as resolved,
 * by the first resolve after it. One said again after the last is a new
 * blocker and stays open. The same list comes back when there is nothing
 * to settle.
 */
export function settleBlockers(entries: StandupEntry[]): StandupEntry[] {
  const closed = new Map<string, StandupEntry[]>();
  for (const e of entries) {
    if (!e.blockerResolved || !hasBlocker(e)) continue;
    const key = blockerKey(e);
    closed.set(key, [...(closed.get(key) ?? []), e]);
  }
  if (closed.size === 0) return entries;
  closed.forEach((list) => list.sort(byDay));
  return entries.map((e) => {
    if (!hasOpenBlocker(e)) return e;
    const by = closed.get(blockerKey(e))?.find((c) => c.date >= e.date);
    return by ? resolvedEntry(e, by.blockerResolvedAt) : e;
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
