import { beforeEach, describe, expect, it } from "vitest";
import { MEMORY_KEY } from "@/lib/agent/mascot/memory";
import { isBackupKey, parseBackup, restoreBackup } from "@/lib/data/backup";
import { LAST_RESTORE_KEY } from "@/lib/data/backup-meta";
import {
  BACKUP_STALE_MS,
  MIN_WORK_BYTES,
  REMIND_GAP_MS,
  backupReminderDue,
  recordBackupReminder,
  shouldRemindBackup,
} from "@/lib/data/backup-reminder";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-10-18T12:00:00Z");

beforeEach(() => localStorage.clear());

describe("shouldRemindBackup", () => {
  const base = {
    now: NOW,
    firstSeenAt: NOW - 30 * DAY,
    lastBackupAt: null,
    lastRemindedAt: null,
    workBytes: MIN_WORK_BYTES,
  };

  it("reminds once there is work and no recent backup", () => {
    expect(shouldRemindBackup(base)).toBe(true);
  });

  it("stays quiet with too little work to lose", () => {
    expect(shouldRemindBackup({ ...base, workBytes: MIN_WORK_BYTES - 1 })).toBe(false);
  });

  it("waits two weeks after the first visit or the last backup", () => {
    expect(shouldRemindBackup({ ...base, firstSeenAt: NOW - BACKUP_STALE_MS + DAY })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastBackupAt: NOW - 3 * DAY })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastBackupAt: NOW - BACKUP_STALE_MS })).toBe(true);
  });

  it("reminds at most once a week", () => {
    expect(shouldRemindBackup({ ...base, lastRemindedAt: NOW - 2 * DAY })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastRemindedAt: NOW - REMIND_GAP_MS })).toBe(true);
  });

  it("waits two weeks after restoring a whole file too, however old the file's last backup", () => {
    const restored = { ...base, lastBackupAt: NOW - 60 * DAY };
    expect(shouldRemindBackup({ ...restored, lastRestoreAt: NOW - 3 * DAY })).toBe(false);
    expect(shouldRemindBackup({ ...restored, lastRestoreAt: NOW - BACKUP_STALE_MS })).toBe(true);
    // A download since still counts.
    expect(
      shouldRemindBackup({ ...base, lastBackupAt: NOW - DAY, lastRestoreAt: NOW - 60 * DAY })
    ).toBe(false);
  });
});

/**
 * A restore sets "Last backup" to the file's own date, so restoring a file
 * more than two weeks old asked for a backup about 20 seconds after the
 * reload, though the file just picked holds everything here (audit V3
 * validation, review of the restore fixes).
 */
describe("the reminder after a restore", () => {
  const work = JSON.stringify({ state: { items: "x".repeat(MIN_WORK_BYTES) } });
  const restore = (fields: Record<string, unknown>) => {
    const parsed = parseBackup(
      JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        createdAt: new Date(NOW - 47 * DAY).toISOString(),
        keys: { "agile-toolkit:workspace": work },
        ...fields,
      })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    restoreBackup(parsed.backup, localStorage, new Date(NOW));
  };

  it("counts two weeks from restoring a whole file, not from the file's date", () => {
    restore({});
    expect(localStorage.getItem(LAST_RESTORE_KEY)).toBe(new Date(NOW).toISOString());
    expect(backupReminderDue(localStorage, NOW + 20_000)).toBe(false);
    expect(backupReminderDue(localStorage, NOW + BACKUP_STALE_MS - DAY)).toBe(false);
    expect(backupReminderDue(localStorage, NOW + BACKUP_STALE_MS)).toBe(true);
  });

  it("still counts from the last download when the file changed only part of the data", () => {
    localStorage.setItem("agile-toolkit:backup:first-seen", String(NOW - 90 * DAY));
    localStorage.setItem("agile-toolkit:backup:last", new Date(NOW - 30 * DAY).toISOString());
    restore({ partial: true });
    // What the file didn't hold was last downloaded 30 days ago.
    expect(localStorage.getItem(LAST_RESTORE_KEY)).toBeNull();
    expect(backupReminderDue(localStorage, NOW + 20_000)).toBe(true);
  });
});

describe("backupReminderDue", () => {
  const work = JSON.stringify({ state: { items: "x".repeat(MIN_WORK_BYTES) } });

  it("records the first visit and does not remind on it", () => {
    localStorage.setItem("agile-toolkit:workspace", work);
    expect(backupReminderDue(localStorage, NOW)).toBe(false);
    expect(localStorage.getItem("agile-toolkit:backup:first-seen")).toBe(String(NOW));
  });

  it("reminds two weeks later, then not again for a week", () => {
    localStorage.setItem("agile-toolkit:workspace", work);
    backupReminderDue(localStorage, NOW);
    const later = NOW + BACKUP_STALE_MS;
    expect(backupReminderDue(localStorage, later)).toBe(true);
    recordBackupReminder(localStorage, later);
    expect(backupReminderDue(localStorage, later + DAY)).toBe(false);
  });

  it("counts a backup taken since (ISO timestamp from the backup dialog)", () => {
    localStorage.setItem("agile-toolkit:workspace", work);
    localStorage.setItem("agile-toolkit:backup:first-seen", String(NOW - 60 * DAY));
    localStorage.setItem("agile-toolkit:backup:last", new Date(NOW - DAY).toISOString());
    expect(backupReminderDue(localStorage, NOW)).toBe(false);
  });

  it("doesn't count what Amr remembers as work: playing with him is nothing to lose yet", () => {
    // backup-reminder.ts names the key as a literal. If the memory's key changes, this fails.
    expect(MEMORY_KEY).toBe("mascot_memory");
    expect(isBackupKey(MEMORY_KEY)).toBe(true);
    localStorage.setItem(MEMORY_KEY, "x".repeat(MIN_WORK_BYTES * 2));
    backupReminderDue(localStorage, NOW);
    const later = NOW + BACKUP_STALE_MS;
    expect(backupReminderDue(localStorage, later)).toBe(false);
    // Real work beside it is still worth a nudge.
    localStorage.setItem("agile-toolkit:workspace", work);
    expect(backupReminderDue(localStorage, later)).toBe(true);
  });

  it("keeps its bookkeeping out of backup files", () => {
    expect(isBackupKey("agile-toolkit:backup:first-seen")).toBe(false);
    expect(isBackupKey("agile-toolkit:backup:last")).toBe(false);
    expect(isBackupKey(LAST_RESTORE_KEY)).toBe(false);
  });
});
