/**
 * What this browser has read of the comic, and where each story's question was
 * sent. One record under the `agile-toolkit:` prefix, so a backup carries it to
 * another device and "Clear data on this browser" removes it
 * (lib/utils/clear-local-data). Nothing here leaves the browser: it only decides
 * whether this browser's view, finish or love is a first, for the anonymous
 * counts (lib/comics/stats), and feeds "Your reading".
 *
 * A story counts as read once, the first time its end is reached
 * (components/story-actions), which is what the reading trophies count.
 *
 * Once the new weekly editions have replaced the old stories (WEEKLY_RESET_AT),
 * the marks on the old ones (episodes 27 on, dated before that moment) move out
 * of the record, so the new story under the same number starts unread and
 * unloved. Their reads and reading time go to a key of their own (RETIRED_KEY):
 * they still count in the stories read, the streak, the time and the reading
 * trophies, but not in the cast met, since that number's cast is now another
 * story's.
 */

import type { HandoffLink } from "@/lib/handoffs/types";
import { FIRST_WEEKLY_EP, isEditionSourceId } from "./entry";
import { WEEKLY_RESET_AT } from "./weekly-reset";

export { WEEKLY_RESET_AT } from "./weekly-reset";

export const READING_KEY = "agile-toolkit:comics:reading";

/**
 * The old weekly stories' reads and reading time, moved out of the reading
 * record at WEEKLY_RESET_AT. A key of its own, never a field of the record: a
 * tab still running an older build rewrites the record with only the fields it
 * knows, and would wipe it. It travels in backups like the record
 * (lib/data/backup), and a restore removes it when the file lacks it, so the
 * reads of a file from before the reset are moved again at the next load.
 */
export const RETIRED_KEY = "agile-toolkit:comics:retired";

export interface Retired {
  /** The reset moment they were moved at: the move runs once per moment. */
  at: string;
  /** Each old story read and when, as the record had it. */
  reads: { ep: number; at: string }[];
  /** Their active reading time, all added up. */
  seconds: number;
}

/** About 30 years: a damaged or hand-edited total stays a sane number. */
const MAX_RETIRED_SECONDS = 1e9;

/** The reading record, as kept under READING_KEY. */
export interface Reading {
  /** Story number → when it was first read (ISO). */
  read: Record<string, string>;
  /** Story number → its question's hand-off links (the retro topic). */
  sent: Record<string, HandoffLink[]>;
  /** Story number → when its question first went to a retro (ISO): the trophy's count. */
  asked: Record<string, string>;
  /** Story number → "Seen this at work?": 0 yes, 1 not yet. */
  seen: Record<string, number>;
  /** Story number → when this browser first opened it (ISO). */
  viewed: Record<string, string>;
  /** Story number → when it was loved (ISO). Taking the love back removes it. */
  loved: Record<string, string>;
  /** Story number → seconds of active reading, all visits added up. */
  seconds: Record<string, number>;
}

const empty = (): Reading => ({
  read: {},
  sent: {},
  asked: {},
  seen: {},
  viewed: {},
  loved: {},
  seconds: {},
});

/** Ten minutes a visit, so even years of weekly reading stays a sane number. */
const MAX_STORED_SECONDS = 1_000_000;

const isLink = (v: unknown): v is HandoffLink =>
  isRecord(v) && typeof v.route === "string" && typeof v.targetId === "string";

const choices = (v: unknown, min: number) =>
  Object.fromEntries(
    Object.entries(isRecord(v) ? v : {}).filter(
      (e): e is [string, number] =>
        Number.isInteger(e[1]) && (e[1] as number) >= min && (e[1] as number) <= 3
    )
  );

const dates = (v: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string")
  );

const durations = (v: unknown) =>
  Object.fromEntries(
    Object.entries(isRecord(v) ? v : {}).filter(
      (e): e is [string, number] =>
        typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] >= 0 && e[1] <= MAX_STORED_SECONDS
    )
  );

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * The record as stored, or null when there is none. Storage can throw in a
 * private window or with site data blocked.
 */
function loadRecord(): Reading | null {
  try {
    const raw = localStorage.getItem(READING_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return empty();
    const sent = isRecord(parsed.sent) ? parsed.sent : {};
    return {
      read: dates(isRecord(parsed.read) ? parsed.read : {}),
      // A damaged or hand-restored entry is dropped, never handed to the hand-off code.
      sent: Object.fromEntries(
        Object.entries(sent).flatMap(([ep, links]) =>
          Array.isArray(links) ? [[ep, links.filter(isLink)]] : []
        )
      ),
      asked: dates(isRecord(parsed.asked) ? parsed.asked : {}),
      // An old record's guesses (the guess is gone) are left out, so the next write drops them.
      seen: choices(parsed.seen, 0),
      viewed: dates(isRecord(parsed.viewed) ? parsed.viewed : {}),
      loved: dates(isRecord(parsed.loved) ? parsed.loved : {}),
      seconds: durations(parsed.seconds),
    };
  } catch {
    return empty();
  }
}

function getItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function save(reading: Reading): boolean {
  return setItem(READING_KEY, JSON.stringify(reading));
}

/** The retired reads in `raw`, or null when there are none or the value is damaged. */
function parseRetired(raw: string | null): Retired | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.at !== "string" || !Array.isArray(parsed.reads)) {
      return null;
    }
    const { seconds } = parsed;
    return {
      at: parsed.at,
      // A damaged entry or total is dropped, and the rest kept.
      reads: parsed.reads.flatMap((r: unknown) =>
        isRecord(r) &&
        typeof r.ep === "number" &&
        Number.isInteger(r.ep) &&
        typeof r.at === "string" &&
        !Number.isNaN(Date.parse(r.at))
          ? [{ ep: r.ep, at: r.at }]
          : []
      ),
      seconds:
        typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0
          ? Math.min(MAX_RETIRED_SECONDS, seconds)
          : 0,
    };
  } catch {
    return null;
  }
}

/** The reset moment in ms once it has come by `nowMs`; else null (unset, still ahead, or unreadable). */
function resetMoment(resetAt: string | null, nowMs: number): number | null {
  if (resetAt === null) return null;
  const resetMs = Date.parse(resetAt);
  return nowMs >= resetMs ? resetMs : null;
}

/** Story `ep` (a record key) is a weekly one: from 27 on. */
const isWeeklyKey = (ep: string) => Number(ep) >= FIRST_WEEKLY_EP;

/** `map` without the weekly stories' entries that `drop` says go; the book's are never touched. */
function keepEntries<T>(map: Record<string, T>, drop: (value: T) => boolean): Record<string, T> {
  return Object.fromEntries(Object.entries(map).filter(([ep, v]) => !(isWeeklyKey(ep) && drop(v))));
}

/**
 * Moves the old weekly stories' marks out of `reading` once the reset moment
 * (`resetAt`) has come, and only once for that moment or a later one
 * (`retired.at`): a tab still running a build with an earlier moment then does
 * nothing, instead of undoing the later move and dropping Seen answers. "Old" is
 * by date: a mark from before the moment, or with no date it can read. So a mark
 * on a new edition stays, even if a tab still running an older build made it.
 * For each weekly story (27 on):
 * - an old read moves to `retired.reads`, and its reading time (undated, so all
 *   of it) to `retired.seconds`;
 * - an old view, love or retro question goes, and so does each old retro link,
 *   with the story's entry once none are left;
 * - its Seen this at work answer goes: it has no date.
 * The book's stories (1-26) are never touched: their retro links and questions
 * are still theirs. An earlier `retired` is added to, a read never twice.
 * Pure: `changed` says whether there is anything to write.
 */
export function retireWeekly(
  reading: Reading,
  retired: Retired | null,
  resetAt: string | null,
  nowMs: number
): { reading: Reading; retired: Retired | null; changed: boolean } {
  const resetMs = resetMoment(resetAt, nowMs);
  const doneMs = retired ? Date.parse(retired.at) : Number.NaN;
  if (resetAt === null || resetMs === null || retired?.at === resetAt || doneMs >= resetMs) {
    return { reading, retired, changed: false };
  }
  const old = (at: string | undefined) => !(Date.parse(at ?? "") >= resetMs);

  const moved = Object.entries(reading.read)
    .filter(([ep, at]) => isWeeklyKey(ep) && old(at))
    .map(([ep, at]) => ({ ep: Number(ep), at }))
    .filter((r) => Number.isInteger(r.ep) && !Number.isNaN(Date.parse(r.at)));
  const before = retired?.reads ?? [];
  const known = new Set(before.map((r) => `${r.ep}|${r.at}`));
  const reads = [...before, ...moved.filter((r) => !known.has(`${r.ep}|${r.at}`))].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.ep - b.ep
  );
  const seconds = Object.entries(reading.seconds)
    .filter(([ep]) => isWeeklyKey(ep))
    .reduce((sum, [, s]) => sum + s, retired?.seconds ?? 0);

  const sent = Object.fromEntries(
    Object.entries(reading.sent).flatMap(([ep, links]): [string, HandoffLink[]][] => {
      if (!isWeeklyKey(ep)) return [[ep, links]];
      const kept = links.filter((link) => !old(link.at));
      return kept.length > 0 ? [[ep, kept]] : [];
    })
  );
  return {
    reading: {
      read: keepEntries(reading.read, old),
      sent,
      asked: keepEntries(reading.asked, old),
      seen: keepEntries(reading.seen, () => true),
      viewed: keepEntries(reading.viewed, old),
      loved: keepEntries(reading.loved, old),
      seconds: keepEntries(reading.seconds, () => true),
    },
    retired: { at: resetAt, reads, seconds: Math.min(MAX_RETIRED_SECONDS, seconds) },
    changed: true,
  };
}

/**
 * The retired reads are written before the record they came out of, and put
 * back as they were when the record can't be written: a move that fails is
 * tried again at the next load, never lost or counted twice. A browser with no
 * record still gets the retired key, so a Seen this at work answer given after
 * the reset is never taken for an old one. True when both were kept.
 */
function keepRetired(retired: Retired, reading: Reading | null, previous: string | null): boolean {
  if (!setItem(RETIRED_KEY, JSON.stringify(retired))) return false;
  if (reading === null || save(reading)) return true;
  try {
    if (previous === null) localStorage.removeItem(RETIRED_KEY);
    else localStorage.setItem(RETIRED_KEY, previous);
  } catch {
    // Storage gave way between two writes: nothing more can be done.
  }
  return false;
}

interface Loaded {
  reading: Reading;
  retired: Retired | null;
  /**
   * A move this load made but storage didn't keep. The record in hand has the
   * old reads moved out, so it may only be saved together with them
   * (saveLoaded): saved alone, it would lose them for good.
   */
  unkept: { retired: Retired; previous: string | null } | null;
}

/**
 * The reading record and the retired reads, the old weekly stories moved out
 * first once WEEKLY_RESET_AT has come. Read fresh each time, never cached: a
 * restore replaces both (lib/data/backup). When storage won't keep the move, the
 * record is still the moved one, so the page behaves as after the reset.
 */
function loadAll(): Loaded {
  const stored = loadRecord();
  const previous = getItem(RETIRED_KEY);
  const run = retireWeekly(stored ?? empty(), parseRetired(previous), WEEKLY_RESET_AT, Date.now());
  const kept =
    !run.changed ||
    run.retired === null ||
    keepRetired(run.retired, stored ? run.reading : null, previous);
  return {
    reading: run.reading,
    retired: run.retired,
    unkept: kept || run.retired === null ? null : { retired: run.retired, previous },
  };
}

function load(): Reading {
  return loadAll().reading;
}

/** Saves a loaded record, with the move its load couldn't keep written first, or nothing at all. */
function saveLoaded(loaded: Loaded): boolean {
  if (loaded.unkept === null) return save(loaded.reading);
  return keepRetired(loaded.unkept.retired, loaded.reading, loaded.unkept.previous);
}

/** When each story was read, the retired ones included: what the count and the streak go by. */
function readDates(reading: Reading, retired: Retired | null): string[] {
  return [
    ...Object.values(reading.read).filter((at) => !Number.isNaN(Date.parse(at))),
    ...(retired?.reads ?? []).map((r) => r.at),
  ];
}

/**
 * Weeks run Sunday to Saturday in UTC, like the releases (Sundays at 07:00 UTC),
 * so each week holds one story. Day 0 of the epoch was a Thursday, hence the 4.
 */
export function weekNumber(at: Date): number {
  return Math.floor((Math.floor(at.getTime() / 86_400_000) + 4) / 7);
}

/** How many weeks in a row, up to `now`'s, have at least one story read. */
export function weekStreak(readAt: readonly string[], now: Date): number {
  const weeks = new Set(readAt.map((iso) => weekNumber(new Date(iso))));
  let week = weekNumber(now);
  let streak = 0;
  while (weeks.has(week)) {
    streak += 1;
    week -= 1;
  }
  return streak;
}

/**
 * Every story this browser has read and when, oldest first. Not the retired
 * reads: an old story's number now names a new story, with another cast.
 */
export function readStories(): { ep: number; at: string }[] {
  return Object.entries(load().read)
    .map(([ep, at]) => ({ ep: Number(ep), at }))
    .filter((r) => Number.isInteger(r.ep) && !Number.isNaN(Date.parse(r.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.ep - b.ep);
}

/**
 * How many stories this browser has read and when each was (for the streak),
 * the old weekly stories retired at the reset included.
 */
export function readingTotals(): { stories: number; readAt: string[] } {
  const { reading, retired } = loadAll();
  const readAt = readDates(reading, retired);
  return { stories: readAt.length, readAt };
}

/**
 * The XP ledger's key for reading story `ep`, which pays once per key: a weekly
 * edition's own source id ("story:AAW-004"), so the new story under an old
 * story's number still pays, else the number ("story:30"), as every key was
 * before the editions.
 */
export function readXpKey(ep: number, sourceId: string | null | undefined): string {
  return isEditionSourceId(sourceId) ? `story:${sourceId}` : `story:${ep}`;
}

/** Sent on window after a story first counts as read, so the page's streak can update. */
export const READ_EVENT = "agile-toolkit:comics:read";

export function hasRead(ep: number): boolean {
  return Object.prototype.hasOwnProperty.call(load().read, String(ep));
}

export interface FirstRead {
  /** Stories read so far, this one and the retired ones included. */
  total: number;
  /** Weeks in a row with a story read, this one and the retired ones included. */
  weekStreak: number;
}

/** The reading milestones the trophies mark: the tenth story read, a fourth week running. */
export const MILESTONE_STORIES = 10;
export const MILESTONE_WEEKS = 4;

/**
 * Whether this very read reached a milestone: it made the tenth story, or it was
 * the first story of the fourth week running. `streakBefore` is the week streak
 * just before it, so a second story in that same week (still four) isn't one.
 */
export function reachedMilestone(first: FirstRead, streakBefore: number): boolean {
  return (
    first.total === MILESTONE_STORIES ||
    (first.weekStreak === MILESTONE_WEEKS && streakBefore !== MILESTONE_WEEKS)
  );
}

/**
 * Note that story `ep` has been read. Returns null if it already was, or if the
 * note couldn't be kept: a story is only ever counted once.
 */
export function markRead(ep: number, now = new Date()): FirstRead | null {
  const loaded = loadAll();
  const { reading, retired } = loaded;
  const key = String(ep);
  if (Object.prototype.hasOwnProperty.call(reading.read, key)) return null;
  reading.read[key] = now.toISOString();
  if (!saveLoaded(loaded)) return null;
  const dates = readDates(reading, retired);
  return { total: dates.length, weekStreak: weekStreak(dates, now) };
}

/**
 * Note that story `ep`'s question has gone to a retro. True the first time only:
 * a send, Undo and send again is still one question.
 */
export function markAsked(ep: number, now = new Date()): boolean {
  const loaded = loadAll();
  const { reading } = loaded;
  const key = String(ep);
  if (Object.prototype.hasOwnProperty.call(reading.asked, key)) return false;
  reading.asked[key] = now.toISOString();
  return saveLoaded(loaded);
}

/** This browser's "Seen this at work?" answer for story `ep`, or null. */
export function seenFor(ep: number): number | null {
  return load().seen[String(ep)] ?? null;
}

/**
 * Note the answer. True the first time only, so a reload or a second tab can't
 * count the same reader twice. False too when it couldn't be kept.
 */
export function markSeen(ep: number, choice: number): boolean {
  const loaded = loadAll();
  const { reading } = loaded;
  const key = String(ep);
  if (Object.prototype.hasOwnProperty.call(reading.seen, key)) return false;
  reading.seen[key] = choice;
  return saveLoaded(loaded);
}

/** Where story `ep`'s question has been sent. */
export function sentLinks(ep: number): HandoffLink[] {
  return load().sent[String(ep)] ?? [];
}

export function setSentLinks(
  ep: number,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
): void {
  const loaded = loadAll();
  const { reading } = loaded;
  const key = String(ep);
  const next = update(reading.sent[key]);
  if (next.length > 0) reading.sent[key] = next;
  else delete reading.sent[key];
  saveLoaded(loaded);
}

/**
 * Note that this browser has opened story `ep`. True the first time only, which
 * is what the anonymous "visitor" count adds up.
 */
export function markViewed(ep: number, now = new Date()): boolean {
  const loaded = loadAll();
  const { reading } = loaded;
  const key = String(ep);
  if (Object.prototype.hasOwnProperty.call(reading.viewed, key)) return false;
  reading.viewed[key] = now.toISOString();
  return saveLoaded(loaded);
}

export function isLoved(ep: number): boolean {
  return Object.prototype.hasOwnProperty.call(load().loved, String(ep));
}

/**
 * Love story `ep`, or take the love back: "changed" when it did and was kept,
 * "unchanged" when it already was so (another tab got there first), and
 * "unavailable" when this browser can't keep it (storage blocked or full).
 */
export function setLoved(
  ep: number,
  on: boolean,
  now = new Date()
): "changed" | "unchanged" | "unavailable" {
  const loaded = loadAll();
  const { reading } = loaded;
  const key = String(ep);
  const was = Object.prototype.hasOwnProperty.call(reading.loved, key);
  if (was === on) return "unchanged";
  if (on) reading.loved[key] = now.toISOString();
  else delete reading.loved[key];
  return saveLoaded(loaded) ? "changed" : "unavailable";
}

/**
 * Which loves the server counted from this device: story number → when (ISO).
 * Kept apart from the reading record, and out of backups (lib/data/backup):
 * only a love the server holds is ever taken back from its count, so a love it
 * never counted (the owner's, one that failed to send) can't cancel another
 * reader's, and a love restored onto a second device can't be taken back twice.
 * Once WEEKLY_RESET_AT has come, a mark on an old weekly story is ignored
 * (dropRetiredCounted) and falls away at the next write.
 */
export const COUNTED_KEY = "agile-toolkit:comics:counted";

/**
 * `counted` without its marks on the old weekly stories (27 on, dated before
 * the reset moment `resetAt`), once that moment has come: the count for that
 * number now belongs to the new story, so a love the server counted for the old
 * one must not stop this reader's love of the new one from being sent. By date
 * alone, with no marker: these marks stay on this device, while the retired
 * reads travel in backups.
 */
export function dropRetiredCounted(
  counted: Record<string, string>,
  resetAt: string | null,
  nowMs: number
): Record<string, string> {
  const resetMs = resetMoment(resetAt, nowMs);
  if (resetMs === null) return counted;
  return Object.fromEntries(
    Object.entries(counted).filter(([ep, at]) => !(isWeeklyKey(ep) && !(Date.parse(at) >= resetMs)))
  );
}

function loadCounted(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(COUNTED_KEY) ?? "{}");
    return isRecord(parsed) ? dropRetiredCounted(dates(parsed), WEEKLY_RESET_AT, Date.now()) : {};
  } catch {
    return {};
  }
}

/** Whether the server counted this device's love for story `ep`. */
export function isLoveCounted(ep: number): boolean {
  return Object.prototype.hasOwnProperty.call(loadCounted(), String(ep));
}

/** Note that the server now holds (or no longer holds) this device's love. */
export function setLoveCounted(ep: number, on: boolean, now = new Date()): boolean {
  const counted = loadCounted();
  const key = String(ep);
  if (on) counted[key] = now.toISOString();
  else delete counted[key];
  try {
    localStorage.setItem(COUNTED_KEY, JSON.stringify(counted));
    return true;
  } catch {
    return false;
  }
}

/** Every story this browser loves, most recent first. */
export function lovedStories(): { ep: number; at: string }[] {
  return Object.entries(load().loved)
    .map(([ep, at]) => ({ ep: Number(ep), at }))
    .filter((r) => Number.isInteger(r.ep) && !Number.isNaN(Date.parse(r.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.ep - a.ep);
}

/** Add one visit's active reading time to story `ep`. */
export function addSeconds(ep: number, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const loaded = loadAll();
  const { reading } = loaded;
  const key = String(ep);
  reading.seconds[key] = Math.min(
    MAX_STORED_SECONDS,
    Math.round((reading.seconds[key] ?? 0) + seconds)
  );
  saveLoaded(loaded);
}

/** This browser's active reading time, every story (the retired ones too) added up, in seconds. */
export function totalSeconds(): number {
  const { reading, retired } = loadAll();
  return Object.values(reading.seconds).reduce((sum, s) => sum + s, retired?.seconds ?? 0);
}
