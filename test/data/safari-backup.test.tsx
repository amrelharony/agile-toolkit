import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * Safari deletes what a site saved after a week without a visit. A team that
 * opens the toolkit for its fortnightly retro and nothing else finds nothing
 * there each time, so the reminder has to come while the page is open, and
 * the Retro Board, where toasts wait, has to say it itself. The components as
 * they run, in a browser that says it is Safari, from empty storage.
 */

const page = vi.hoisted(() => ({ path: "/velocity", visitor: true }));
vi.mock("next/navigation", () => ({ usePathname: () => page.path }));
vi.mock("@/lib/auth/use-is-owner", () => ({
  useIsOwner: () => !page.visitor,
  useOwnerState: () => ({
    isOwner: !page.visitor,
    settled: true,
    unverified: false,
    visitor: page.visitor,
  }),
}));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));
vi.mock("@/lib/gamification/signal", () => ({ signalGamification: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), warning: vi.fn() }),
}));

import { saveAs } from "file-saver";
import { BackupReminder } from "@/components/data/backup-reminder";
import { KeepWorkNote } from "@/components/data/keep-work-note";
import { LAST_BACKUP_KEY, saveBackupNote } from "@/lib/data/backup-meta";
import { MIN_WORK_BYTES } from "@/lib/data/backup-reminder";
import { toast } from "@/lib/utils/toast";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.parse("2026-11-02T09:00:00Z");
const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const LOST =
  "Safari deletes what a site saved after 7 days without a visit, and your work is saved only here.";

const browser = (userAgent: string, vendor = "Apple Computer, Inc.") => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
  vi.spyOn(window.navigator, "vendor", "get").mockReturnValue(vendor);
};
const save = (retros: number) =>
  localStorage.setItem(
    "agile-toolkit:workspace",
    JSON.stringify({ state: { retros: "x".repeat(MIN_WORK_BYTES * retros) } })
  );
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const reminders = () => vi.mocked(toast.info).mock.calls;

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  localStorage.clear();
  page.path = "/velocity";
  page.visitor = true;
  browser(SAFARI);
  vi.mocked(toast.info)
    .mockReset()
    .mockImplementation((_text, options) => {
      // Shown at once, as on a page where nothing holds it.
      options?.onShow?.("id");
      return "id";
    });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a team that comes back every two weeks and finds nothing", () => {
  it("is told on every visit, though its work starts after the page has loaded", () => {
    for (let visit = 0; visit < 13; visit++) {
      localStorage.clear();
      vi.setSystemTime(START + visit * 14 * DAY);
      const { unmount } = render(<BackupReminder />);
      pass(MINUTE);
      expect(reminders(), `visit ${visit + 1}, before any work`).toHaveLength(visit);
      save(1);
      pass(2 * MINUTE);
      expect(reminders(), `visit ${visit + 1}`).toHaveLength(visit + 1);
      // Once is enough for the hour.
      pass(60 * MINUTE);
      expect(reminders()).toHaveLength(visit + 1);
      unmount();
    }
    expect(reminders()[0][1]).toMatchObject({
      description: `${LOST} A backup file lets you get it back.`,
    });
  });

  it("is told on the Retro Board too, where a toast would wait", () => {
    page.path = "/retro";
    render(
      <>
        <BackupReminder />
        <KeepWorkNote />
      </>
    );
    pass(MINUTE);
    expect(screen.queryByRole("complementary", { name: "Backup" })).toBeNull();
    save(1);
    pass(MINUTE);
    expect(reminders()).toHaveLength(0);
    const note = screen.getByRole("complementary", { name: "Backup" });
    expect(note).toHaveTextContent(LOST);

    // The button stays where it was pressed and says what happened.
    const button = within(note).getByRole("button", { name: "Download backup" });
    button.focus();
    fireEvent.click(button);
    expect(saveAs).toHaveBeenCalledOnce();
    expect(within(note).getByRole("status")).toHaveTextContent("Backup downloaded: 1 item saved.");
    expect(button).toHaveFocus();

    // The next retro isn't in that file, on the same day or not.
    save(2);
    pass(MINUTE);
    expect(within(note).getByRole("status")).toHaveTextContent(
      "Safari deletes what a site saved after 7 days without a visit, and what you added since your last backup is saved only here."
    );
  });
});

describe("what it says is only what the toolkit knows", () => {
  const both = () =>
    render(
      <>
        <BackupReminder />
        <KeepWorkNote />
      </>
    );
  const note = () => screen.queryByRole("complementary", { name: "Backup" });

  it("gives the age of a backup from an earlier version, which didn't keep what it holds", () => {
    save(3);
    localStorage.setItem(LAST_BACKUP_KEY, new Date(START - 8 * DAY).toISOString());
    both();
    pass(MINUTE);
    const old =
      "Safari deletes what a site saved after 7 days without a visit, and your last backup is 8 days old.";
    expect(note()).toHaveTextContent(old);
    expect(reminders().map(([, options]) => options?.description)).toEqual([
      `${old} A new backup file lets you get it back.`,
    ]);
  });

  it("says nothing of a tool's built-in example", () => {
    const row = (id: string) => ({ id, text: "x".repeat(MIN_WORK_BYTES) });
    const hold = (...ids: string[]) =>
      localStorage.setItem(
        "agile-toolkit:workspace",
        JSON.stringify({ state: { decisions: ids.map(row) } })
      );
    hold("example-adr-1", "example-adr-2");
    both();
    pass(10 * MINUTE);
    expect(note()).toBeNull();
    expect(reminders()).toHaveLength(0);
    hold("example-adr-1", "example-adr-2", "adr-1");
    pass(MINUTE);
    expect(note()).toHaveTextContent(LOST);
  });

  it("in a full store reminds once, and believes the backup just downloaded", () => {
    save(3);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    both();
    pass(10 * MINUTE);
    expect(reminders()).toHaveLength(1);
    fireEvent.click(within(note()!).getByRole("button", { name: "Download backup" }));
    pass(10 * MINUTE);
    expect(note()).toHaveTextContent("Backup downloaded: 1 item saved.");
    expect(reminders()).toHaveLength(1);
    // Nothing kept in memory for the next test.
    for (const note of ["last", "work", "reminded", "first-seen"]) {
      saveBackupNote(`agile-toolkit:backup:${note}`, null);
    }
  });
});

describe("everyone else", () => {
  it("sees nothing new in another browser, which keeps the work", () => {
    browser(CHROME, "Google Inc.");
    save(3);
    render(
      <>
        <BackupReminder />
        <KeepWorkNote />
      </>
    );
    pass(60 * MINUTE);
    expect(reminders()).toHaveLength(0);
    expect(screen.queryByRole("complementary", { name: "Backup" })).toBeNull();
  });

  it("isn't told as the owner, whose work is in the account", () => {
    page.visitor = false;
    save(3);
    render(
      <>
        <BackupReminder />
        <KeepWorkNote />
      </>
    );
    pass(60 * MINUTE);
    expect(reminders()).toHaveLength(0);
    expect(screen.queryByRole("complementary", { name: "Backup" })).toBeNull();
  });
});
