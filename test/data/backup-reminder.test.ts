import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildExample } from "@/app/(tools)/decision-log/example";
import { MEMORY_KEY } from "@/lib/agent/mascot/memory";
import { retroFormats } from "@/lib/constants/retro-formats";
import { isBackupKey, parseBackup, restoreBackup, workSize } from "@/lib/data/backup";
import {
  LAST_BACKUP_KEY,
  LAST_RESTORE_KEY,
  WORK_AT_BACKUP_KEY,
  lastBackupText,
  readLastBackupAt,
  recordBackup,
  saveBackupNote,
} from "@/lib/data/backup-meta";
import { blankRetroBoard } from "@/lib/retro/board";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  BACKUP_STALE_MS,
  EVICT_STALE_MS,
  MIN_WORK_BYTES,
  REMIND_GAP_MS,
  backupReminderDue,
  deletedAfterAWeekText,
  deletesUnvisited,
  readWorkOnlyHere,
  recordBackupReminder,
  shouldRemindBackup,
} from "@/lib/data/backup-reminder";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-10-18T12:00:00Z");

beforeEach(() => {
  useWorkspaceStore.setState({ retroBoards: [], decisions: [] });
  localStorage.clear();
});

/** The Retro Board with `cards` cards on it, as the page saves it. */
function holdCards(cards: number) {
  const card = (n: number) => ({
    id: `c${n}`,
    columnKey: "start",
    text: "Agree what ready means before planning",
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
  });
  useWorkspaceStore.setState({
    retroBoards: [
      {
        ...blankRetroBoard(retroFormats[0]),
        id: "retro:current",
        cards: Array.from({ length: cards }, (_, n) => card(n)),
      },
    ],
  });
}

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

describe("in a browser that deletes what isn't visited for a week (Safari)", () => {
  const base = {
    now: NOW,
    firstSeenAt: NOW,
    lastBackupAt: null,
    lastRemindedAt: null,
    workBytes: MIN_WORK_BYTES,
    deletes: true,
  };
  const work = JSON.stringify({ state: { items: "x".repeat(MIN_WORK_BYTES) } });

  it("speaks on the first visit with real work: the date it counted from is deleted too", () => {
    expect(shouldRemindBackup(base)).toBe(true);
    expect(shouldRemindBackup({ ...base, workBytes: 10 })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastRemindedAt: NOW - 2 * DAY })).toBe(false);
    // A file from before its size was kept counts for a week, downloaded or restored.
    expect(shouldRemindBackup({ ...base, lastBackupAt: NOW - 6 * DAY })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastBackupAt: NOW - EVICT_STALE_MS })).toBe(true);
    expect(shouldRemindBackup({ ...base, lastRestoreAt: NOW - 6 * DAY })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastRestoreAt: NOW - EVICT_STALE_MS })).toBe(true);
  });

  it("goes by what was added since the file, not by the file's date", () => {
    const filed = { ...base, workBytes: 9_000, workAtBackup: 9_000, lastBackupAt: NOW - 60 * DAY };
    // Two months old and still everything there is.
    expect(shouldRemindBackup(filed)).toBe(false);
    // From an hour ago, and a retro has been held since.
    const later = { ...filed, workBytes: 9_000 + MIN_WORK_BYTES, lastBackupAt: NOW - DAY / 24 };
    expect(shouldRemindBackup(later)).toBe(true);
    expect(shouldRemindBackup({ ...later, workBytes: later.workBytes - 1 })).toBe(false);
  });

  it("speaks of the retro held after a restore, which the restored file doesn't hold", () => {
    const retro = (n: number) => `retro ${n} ${"x".repeat(MIN_WORK_BYTES)}`;
    const save = (...retros: string[]) =>
      localStorage.setItem("agile-toolkit:workspace", JSON.stringify({ state: { retros } }));
    // Everything is gone, and the file of the first visit is restored.
    const parsed = parseBackup(
      JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        createdAt: new Date(NOW - 14 * DAY).toISOString(),
        keys: { "agile-toolkit:workspace": JSON.stringify({ state: { retros: [retro(1)] } }) },
      })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    restoreBackup(parsed.backup, localStorage, new Date(NOW));
    // It asked for a backup of what had just come out of one.
    expect(backupReminderDue(localStorage, NOW + 20_000, true)).toBe(false);
    save(retro(1), retro(2));
    expect(readWorkOnlyHere(localStorage, NOW + DAY / 24)).toBe("added");
    expect(backupReminderDue(localStorage, NOW + DAY / 24, true)).toBe(true);
    // Downloaded: nothing is only here until the next one.
    recordBackup(new Date(NOW + DAY / 24), workSize());
    expect(readWorkOnlyHere(localStorage, NOW + DAY / 24)).toBeNull();
    // An old retro is deleted, then a new one is held: the size is back where it was.
    save(retro(2));
    expect(readWorkOnlyHere(localStorage, NOW + 2 * DAY)).toBeNull();
    save(retro(2), retro(3));
    expect(readWorkOnlyHere(localStorage, NOW + 2 * DAY)).toBe("added");
  });

  it("says how old a backup made by an earlier version is, not that work was added since", () => {
    const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
    holdCards(20);
    // That version didn't keep how much the file holds. Nothing was added since.
    localStorage.setItem(LAST_BACKUP_KEY, ago(8));
    expect(readWorkOnlyHere(localStorage, NOW)).toBe(8);
    expect(backupReminderDue(localStorage, NOW, true)).toBe(true);
    expect(deletedAfterAWeekText(8)).toBe(
      "Safari deletes what a site saved after 7 days without a visit, and your last backup is 8 days old."
    );
    localStorage.setItem(LAST_BACKUP_KEY, ago(6));
    expect(readWorkOnlyHere(localStorage, NOW)).toBeNull();
    // Restored nine days ago, from a file that was older: as old as Your data says it is.
    localStorage.setItem(LAST_BACKUP_KEY, ago(20));
    localStorage.setItem(LAST_RESTORE_KEY, ago(9));
    expect(readWorkOnlyHere(localStorage, NOW)).toBe(20);
    expect(lastBackupText(readLastBackupAt(), new Date(NOW))).toBe("Last backup: 20 days ago");
    // From a backup whose size is known, what was added since is known too.
    recordBackup(new Date(NOW - 30 * DAY), workSize());
    expect(readWorkOnlyHere(localStorage, NOW)).toBeNull();
    holdCards(40);
    expect(readWorkOnlyHere(localStorage, NOW)).toBe("added");
  });

  it("doesn't take a tool's built-in example for work", () => {
    const example = buildExample("2026-10-18");
    useWorkspaceStore.setState({ decisions: example });
    expect(JSON.stringify(example).length).toBeGreaterThan(MIN_WORK_BYTES);
    expect(readWorkOnlyHere(localStorage, NOW)).toBeNull();
    // Nor its rows inside a document of one's own, wherever a tool keeps them.
    const KEY = "agile-toolkit:plan";
    for (const plan of [
      (row: object) => ({ plan: { id: "p1", members: [row] } }),
      (row: object) => ({ plan: row }),
    ]) {
      const row = { id: "example-ana", note: "x".repeat(MIN_WORK_BYTES) };
      localStorage.setItem(KEY, JSON.stringify(plan(row)));
      expect(readWorkOnlyHere(localStorage, NOW)).toBeNull();
      localStorage.setItem(KEY, JSON.stringify(plan({ ...row, id: "ana" })));
      expect(readWorkOnlyHere(localStorage, NOW)).toBe("all");
    }
    localStorage.removeItem(KEY);
    // A decision of one's own beside the example is work, whatever it is called.
    const own = { ...example[0], id: "d-example-1", context: "x".repeat(MIN_WORK_BYTES) };
    useWorkspaceStore.setState({ decisions: [...example, own] });
    expect(readWorkOnlyHere(localStorage, NOW)).toBe("all");
  });

  it("doesn't take an empty board, the visitor's points or the activity log for work", () => {
    useWorkspaceStore.setState({
      retroBoards: [{ ...blankRetroBoard(retroFormats[0]), id: "retro:current" }],
    });
    const stored = localStorage.getItem("agile-toolkit:workspace")!;
    expect(JSON.parse(stored).state.retroBoards).toHaveLength(1);
    // Most of it is a "name":[] for each kind of record.
    expect(stored.length).toBeGreaterThan(MIN_WORK_BYTES);
    localStorage.setItem("agile-toolkit:vdna", "x".repeat(14_000));
    localStorage.setItem("agile-toolkit:history", "x".repeat(5_000));
    expect(readWorkOnlyHere(localStorage, NOW)).toBeNull();
    // The other browsers' two weeks go by the same measure.
    backupReminderDue(localStorage, NOW, false);
    expect(backupReminderDue(localStorage, NOW + BACKUP_STALE_MS, false)).toBe(false);
    // A retro with ten cards is work.
    holdCards(10);
    expect(readWorkOnlyHere(localStorage, NOW)).toBe("all");
    useWorkspaceStore.setState({ retroBoards: [] });
  });

  it("warns before every loss for a team that comes back each fortnight", () => {
    // Half a year of visits 14 days apart, everything gone in between.
    let losses = 0;
    let warned = 0;
    for (let visit = 0; visit < 13; visit++) {
      const now = NOW + visit * 14 * DAY;
      localStorage.clear();
      localStorage.setItem("agile-toolkit:workspace", work);
      losses++;
      if (backupReminderDue(localStorage, now, true)) warned++;
    }
    expect([losses, warned]).toEqual([13, 13]);
    // Counted from the first visit, as elsewhere, nobody was ever told.
    localStorage.clear();
    localStorage.setItem("agile-toolkit:workspace", work);
    expect(backupReminderDue(localStorage, NOW, false)).toBe(false);
  });

  it("is told apart from the browsers that carry its name, and from an installed app", () => {
    const win = (userAgent: string, vendor: string, over: object = {}, standalone = false) =>
      ({
        navigator: { userAgent, vendor, ...over },
        matchMedia: () => ({ matches: standalone }),
      }) as unknown as Window;
    const mac =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15";
    const iphone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
    const apple = "Apple Computer, Inc.";
    expect(deletesUnvisited(win(mac, apple))).toBe(true);
    expect(deletesUnvisited(win(iphone, apple))).toBe(true);
    expect(deletesUnvisited(win(iphone, apple, { standalone: true }))).toBe(false);
    expect(deletesUnvisited(win(mac, apple, {}, true))).toBe(false);
    const chrome =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
    expect(deletesUnvisited(win(chrome, "Google Inc."))).toBe(false);
    expect(deletesUnvisited(win(iphone.replace("Version/19.1", "CriOS/142.0"), apple))).toBe(false);
    expect(deletesUnvisited(win("Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/146.0", ""))).toBe(
      false
    );
    // Opera, the Google app, DuckDuckGo and Yandex on an iPhone, and DuckDuckGo on a Mac.
    for (const name of ["OPT/6.2", "GSA/391.0", "DuckDuckGo/19", "YaBrowser/26.1"]) {
      const app = iphone.replace("Mobile/15E148", `${name} Mobile/15E148`);
      expect(deletesUnvisited(win(app, apple)), name).toBe(false);
    }
    expect(deletesUnvisited(win(`${mac} Ddg/19.1`, apple))).toBe(false);
  });
});

describe("in a store with no room left", () => {
  /** From now on it takes `room` more characters, as a full one would. */
  function fill(room: number) {
    const real = Storage.prototype.setItem;
    let left = room;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      const grows = value.length - (this.getItem(key)?.length ?? -key.length);
      if (grows > left) throw new DOMException("full", "QuotaExceededError");
      left -= grows;
      real.call(this, key, value);
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
    // Nothing kept in memory for the next test.
    for (const note of ["last", "work", "reminded", "first-seen"]) {
      saveBackupNote(`agile-toolkit:backup:${note}`, null);
    }
  });

  it("believes the backup that was just downloaded", () => {
    holdCards(20);
    expect(readWorkOnlyHere(localStorage, NOW)).toBe("all");
    fill(10);
    recordBackup(new Date(NOW), workSize());
    expect(localStorage.getItem(LAST_BACKUP_KEY)).toBeNull();
    expect(readWorkOnlyHere(localStorage, NOW)).toBeNull();
    expect(readLastBackupAt()).toBe(new Date(NOW).toISOString());
    // A backup another tab managed to save since is the newer one.
    vi.restoreAllMocks();
    const later = new Date(NOW + DAY).toISOString();
    localStorage.setItem(LAST_BACKUP_KEY, later);
    expect(readLastBackupAt()).toBe(later);
  });

  it.each([true, false])("reminds once, not every minute (first visit noted: %s)", (noted) => {
    holdCards(20);
    if (noted) localStorage.setItem("agile-toolkit:backup:first-seen", String(NOW));
    fill(0);
    let reminders = 0;
    for (let minute = 0; minute < 10; minute++) {
      const now = NOW + minute * 60_000;
      if (!backupReminderDue(localStorage, now, true)) continue;
      reminders++;
      recordBackupReminder(localStorage, now);
    }
    expect(reminders).toBe(1);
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
    expect(isBackupKey(WORK_AT_BACKUP_KEY)).toBe(false);
  });
});
