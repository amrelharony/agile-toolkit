/**
 * When to nudge a visitor to download a backup.
 *
 * Visitors' work lives only in this browser. Once there is real work in it
 * and it has gone a while without a backup, a single quiet toast offers one —
 * at most once a week, never during a live ceremony, never for the owner
 * (whose data also syncs to their account).
 *
 * Safari deletes what a site's scripts saved after 7 days of use without a
 * visit (WebKit's tracking prevention), the date of the first visit with it.
 * Counted from that date the reminder never came for the people who lost
 * their work: a team that opens the toolkit for its fortnightly retro starts
 * from nothing every time. There it goes by the work itself: how much of it
 * is in no file, however recent the last one is. It is said twice: by the
 * toast, once a week, and by a line at the foot of the tool (KeepWorkNote),
 * which also reaches the live tools, where a toast has to wait.
 */

import { workSize } from "@/lib/data/backup";
import {
  LAST_BACKUP_KEY,
  LAST_RESTORE_KEY,
  WORK_AT_BACKUP_KEY,
  daysSinceBackup,
  readBackupNote,
  saveBackupNote,
} from "@/lib/data/backup-meta";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Remind once the newest backup or restore of a whole file (or first visit) is this old. */
export const BACKUP_STALE_MS = 14 * DAY_MS;
/** How long a backup counts where unvisited data is deleted, when how much it holds wasn't kept. */
export const EVICT_STALE_MS = 7 * DAY_MS;
/** Never remind more often than this. */
export const REMIND_GAP_MS = 7 * DAY_MS;
/** Below this much work (workSize) there is nothing worth backing up yet: about eight retro cards. */
export const MIN_WORK_BYTES = 2048;
/** How often a browser that deletes unvisited data is looked at again while a page stays open. */
export const LOOK_AGAIN_MS = 60_000;

const FIRST_SEEN_KEY = "agile-toolkit:backup:first-seen";
const REMINDED_KEY = "agile-toolkit:backup:reminded";

export interface ReminderInput {
  now: number;
  /** First time this browser ran the toolkit with the reminder in place. */
  firstSeenAt: number;
  lastBackupAt: number | null;
  /**
   * When a whole backup file was last restored here (LAST_RESTORE_KEY).
   * "Last backup" then says the file's own date, but everything here was in
   * the file the visitor had just picked.
   */
  lastRestoreAt?: number | null;
  lastRemindedAt: number | null;
  /** How much work this browser holds (workSize). */
  workBytes: number;
  /** The same when a whole file was last downloaded or restored (WORK_AT_BACKUP_KEY); null when it wasn't kept. */
  workAtBackup?: number | null;
  /** The browser deletes what isn't visited for a week (deletesUnvisited). */
  deletes?: boolean;
}

/**
 * The work here that is in no backup file: all of it, what was added since
 * the last one, or too little to say (null). A number when an earlier version
 * of the toolkit made the last one: how much it holds wasn't kept, so nothing
 * says that work was added since, only how many days old it is.
 */
export type WorkOnlyHere = "all" | "added" | number | null;

export function workOnlyHere(
  i: Omit<ReminderInput, "firstSeenAt" | "lastRemindedAt" | "deletes">
): WorkOnlyHere {
  const filed = i.workAtBackup ?? null;
  if (i.workBytes - (filed ?? 0) < MIN_WORK_BYTES) return null;
  const filedAt = Math.max(i.lastBackupAt ?? -Infinity, i.lastRestoreAt ?? -Infinity);
  if (filedAt === -Infinity) return "all";
  if (filed !== null) return "added";
  if (i.now - filedAt < EVICT_STALE_MS) return null;
  // A restored file is as old as its own date, as "Last backup" says.
  return daysSinceBackup(new Date(i.lastBackupAt ?? filedAt).toISOString(), new Date(i.now));
}

export function shouldRemindBackup(i: ReminderInput): boolean {
  if (i.lastRemindedAt !== null && i.now - i.lastRemindedAt < REMIND_GAP_MS) return false;
  if (i.deletes) return workOnlyHere(i) !== null;
  if (i.workBytes < MIN_WORK_BYTES) return false;
  const since = Math.max(i.lastBackupAt ?? i.firstSeenAt, i.lastRestoreAt ?? -Infinity);
  return i.now - since >= BACKUP_STALE_MS;
}

/** Why Safari's reader needs a file, for the toast and the line at the foot of a tool. */
export function deletedAfterAWeekText(only: Exclude<WorkOnlyHere, null>): string {
  const what = only === "all" ? "your work" : "what you added since your last backup";
  const risk =
    typeof only === "number"
      ? `your last backup is ${only} days old`
      : `${what} is saved only here`;
  return `Safari deletes what a site saved after 7 days without a visit, and ${risk}.`;
}

/** The names other browsers put beside "Safari" in their user agent. */
const NOT_SAFARI =
  /(?:Chrome|Chromium|CriOS|FxiOS|Firefox|Edg|EdgiOS|OPR|OPiOS|OPT|GSA|DuckDuckGo|Ddg|YaBrowser|Android|SamsungBrowser)\//;

/**
 * Whether this browser deletes a site's saved data after 7 days of use
 * without a visit: Safari on a Mac, an iPhone or an iPad. Not an app added
 * to the home screen or the Dock, which counts its own days. Other browsers
 * on an iPhone share the engine, but nothing says they delete it too.
 */
export function deletesUnvisited(win: Window = window): boolean {
  const { userAgent, vendor } = win.navigator;
  const safari =
    /Safari\//.test(userAgent) && /^Apple/.test(vendor ?? "") && !NOT_SAFARI.test(userAgent);
  const installed =
    (win.navigator as { standalone?: boolean }).standalone === true ||
    win.matchMedia?.("(display-mode: standalone)").matches === true;
  return safari && !installed;
}

/** A stored time (ISO or a number), or any other stored number. */
function readTime(storage: Storage, key: string): number | null {
  const raw = readBackupNote(key, storage);
  if (raw === null) return null;
  const t = Number.isNaN(Number(raw)) ? Date.parse(raw) : Number(raw);
  return Number.isFinite(t) ? t : null;
}

/** What this browser holds, and when a file last held it. */
function readWork(storage: Storage, now: number) {
  const workBytes = workSize(storage);
  let workAtBackup = readTime(storage, WORK_AT_BACKUP_KEY);
  // Something was deleted since: the file still holds the rest, so what is made next counts from here.
  if (workAtBackup !== null && workBytes < workAtBackup) {
    workAtBackup = workBytes;
    saveBackupNote(WORK_AT_BACKUP_KEY, String(workBytes), storage);
  }
  return {
    now,
    lastBackupAt: readTime(storage, LAST_BACKUP_KEY),
    lastRestoreAt: readTime(storage, LAST_RESTORE_KEY),
    workBytes,
    workAtBackup,
  };
}

/** `workOnlyHere` as this browser stands now; null when storage is blocked. */
export function readWorkOnlyHere(
  storage: Storage = window.localStorage,
  now = Date.now()
): WorkOnlyHere {
  try {
    return workOnlyHere(readWork(storage, now));
  } catch {
    return null;
  }
}

/**
 * Read this browser's reminder state, recording the first visit if needed.
 * Returns false when storage is blocked.
 */
export function backupReminderDue(
  storage: Storage = window.localStorage,
  now = Date.now(),
  deletes = deletesUnvisited()
): boolean {
  try {
    let firstSeenAt = readTime(storage, FIRST_SEEN_KEY);
    if (firstSeenAt === null) {
      saveBackupNote(FIRST_SEEN_KEY, String(now), storage);
      firstSeenAt = now;
    }
    return shouldRemindBackup({
      ...readWork(storage, now),
      firstSeenAt,
      lastRemindedAt: readTime(storage, REMINDED_KEY),
      deletes,
    });
  } catch {
    return false;
  }
}

export function recordBackupReminder(storage: Storage = window.localStorage, now = Date.now()) {
  saveBackupNote(REMINDED_KEY, String(now), storage);
}
