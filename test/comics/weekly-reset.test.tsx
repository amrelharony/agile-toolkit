/**
 * The moment the new weekly editions replace the old stories, as a page load
 * meets it: the old stories' marks move out of the reading record once, their
 * reads and time are kept in a key of their own that travels in backups, and a
 * love the server counted for an old story never blocks the new one's.
 * (retireWeekly itself, with the moment given outright, is in reading.test.ts.)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ resetAt: null as string | null }));

// In place of test/setup.ts's unset moment: one each test can move.
vi.mock("@/lib/comics/weekly-reset", () => ({
  get WEEKLY_RESET_AT() {
    return h.resetAt;
  },
}));
vi.mock("@/lib/auth/use-is-owner", () => ({
  useOwnerState: () => ({ isOwner: false, settled: true, unverified: false, visitor: true }),
}));

import { LoveButton } from "@/app/(tools)/comics/components/love-button";
import {
  COUNTED_KEY,
  READING_KEY,
  RETIRED_KEY,
  WEEKLY_RESET_AT,
  addSeconds,
  hasRead,
  isLoveCounted,
  isLoved,
  markRead,
  markSeen,
  markViewed,
  readStories,
  readingTotals,
  seenFor,
  sentLinks,
  totalSeconds,
} from "@/lib/comics/reading";
import {
  collectBackup,
  isBackupKey,
  parseBackup,
  restoreBackup,
  serializeBackup,
  type BackupFileV1,
} from "@/lib/data/backup";

// A Sunday at 07:00 UTC, like a release.
const RESET = "2026-12-20T07:00:00.000Z";
const RESET_MS = Date.parse(RESET);
const at = (d: number) => new Date(RESET_MS + d * 86_400_000).toISOString();
const link = (ep: number, when: string) => ({
  route: "retro-topic",
  targetId: `card-${ep}`,
  at: when,
});

/**
 * A reader from before the reset: three old weekly stories read (and a book
 * episode), loves, a Seen answer, reading time, and retro questions from a
 * book page and a weekly story.
 */
const OLD_RECORD = {
  read: { 3: at(-40), 27: at(-21), 28: at(-14), 29: at(-7) },
  sent: { 3: [link(3, at(-40))], 29: [link(29, at(-7))] },
  asked: { 3: at(-40), 29: at(-7) },
  seen: { 28: 0 },
  viewed: { 27: at(-21), 28: at(-14), 29: at(-7), 30: at(-3) },
  loved: { 28: at(-14), 30: at(-3) },
  seconds: { 3: 100, 27: 200, 28: 300 },
};
const RETIRED = {
  at: RESET,
  reads: [
    { ep: 27, at: at(-21) },
    { ep: 28, at: at(-14) },
    { ep: 29, at: at(-7) },
  ],
  seconds: 500,
};

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null");
const parsed = (file: BackupFileV1) => {
  const result = parseBackup(serializeBackup(file));
  if (!result.ok) throw new Error(result.error);
  return result.backup;
};

beforeEach(() => {
  localStorage.clear();
  h.resetAt = RESET;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(RESET_MS + 3_600_000);
  localStorage.setItem(READING_KEY, JSON.stringify(OLD_RECORD));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the first load after the reset", () => {
  it("moves the old weekly stories' marks out, and keeps their reads and time", () => {
    expect(WEEKLY_RESET_AT).toBe(RESET);
    expect(hasRead(27)).toBe(false);
    expect(hasRead(3)).toBe(true);
    expect(stored(READING_KEY)).toEqual({
      read: { 3: at(-40) },
      sent: { 3: [link(3, at(-40))] },
      asked: { 3: at(-40) },
      seen: {},
      viewed: {},
      loved: {},
      seconds: { 3: 100 },
    });
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
    expect(readingTotals().stories).toBe(4);
    expect(totalSeconds()).toBe(600);
    // The cast met goes by this era's reads only.
    expect(readStories()).toEqual([{ ep: 3, at: at(-40) }]);
    // A book page's question still knows where it went.
    expect(sentLinks(3)).toEqual([link(3, at(-40))]);
    expect(sentLinks(29)).toEqual([]);
  });

  it("waits for the moment, and moves nothing while it's unset", () => {
    h.resetAt = null;
    expect(hasRead(27)).toBe(true);
    h.resetAt = RESET;
    vi.setSystemTime(RESET_MS - 1);
    expect(hasRead(27)).toBe(true);
    expect(localStorage.getItem(RETIRED_KEY)).toBeNull();
    vi.setSystemTime(RESET_MS);
    expect(hasRead(27)).toBe(false);
  });

  it("moves them once: later loads write nothing", () => {
    hasRead(27);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    expect(hasRead(29)).toBe(false);
    expect(isLoved(28)).toBe(false);
    expect(readingTotals().stories).toBe(4);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("counts a new story's read on top of the retired ones, the streak running across the reset", () => {
    // Story 27 again: the new edition under the old story's number.
    expect(markRead(27, new Date(at(0.5)))).toEqual({ total: 5, weekStreak: 4 });
    expect(hasRead(27)).toBe(true);
  });

  it("gives a browser with no record the moment too, so a Seen answer given since stays", () => {
    localStorage.clear();
    expect(seenFor(31)).toBeNull();
    expect(localStorage.getItem(READING_KEY)).toBeNull();
    expect(stored(RETIRED_KEY)).toEqual({ at: RESET, reads: [], seconds: 0 });
    expect(markSeen(31, 0)).toBe(true);
    expect(seenFor(31)).toBe(0);
  });
});

describe("after the move", () => {
  it("keeps the new stories' marks when a tab on an older build rewrites the record", () => {
    hasRead(27);
    // An older build writes back the fields it knows, with its own new marks.
    const record = stored(READING_KEY);
    localStorage.setItem(
      READING_KEY,
      JSON.stringify({
        ...record,
        read: { ...record.read, 30: at(1) },
        loved: { 30: at(1) },
        seen: { 31: 1 },
        guessed: {},
      })
    );
    expect(hasRead(30)).toBe(true);
    expect(isLoved(30)).toBe(true);
    expect(seenFor(31)).toBe(1);
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
    expect(readingTotals().stories).toBe(5);
    expect(totalSeconds()).toBe(600);
  });

  it("moves them again when the retired key is damaged, without throwing", () => {
    localStorage.setItem(RETIRED_KEY, "{not json");
    expect(() => hasRead(27)).not.toThrow();
    expect(hasRead(27)).toBe(false);
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
  });
});

describe("storage that won't keep the move", () => {
  it("still shows the page as after the reset, and moves them at a later load", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(hasRead(27)).toBe(false);
    expect(isLoved(28)).toBe(false);
    expect(readingTotals().stories).toBe(4);
    setItem.mockRestore();
    expect(localStorage.getItem(RETIRED_KEY)).toBeNull();
    expect(stored(READING_KEY)).toEqual(OLD_RECORD);
    expect(hasRead(27)).toBe(false);
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
  });

  it("puts the retired key back when the record can't be written, so nothing counts twice", () => {
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (key === READING_KEY) throw new Error("full");
      write.call(this, key, value);
    });
    expect(hasRead(27)).toBe(false);
    expect(localStorage.getItem(RETIRED_KEY)).toBeNull();
    vi.restoreAllMocks();
    expect(readingTotals().stories).toBe(4);
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
  });

  it("never saves the record without the reads moved out of it", () => {
    // Too full for the new key, yet a record that shrinks could still be written.
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (key === RETIRED_KEY) throw new Error("full");
      write.call(this, key, value);
    });
    expect(markViewed(31)).toBe(false);
    addSeconds(31, 30);
    expect(markSeen(31, 0)).toBe(false);
    expect(markRead(31)).toBeNull();
    expect(stored(READING_KEY)).toEqual(OLD_RECORD);
    vi.restoreAllMocks();
    expect(readingTotals().stories).toBe(4);
    expect(totalSeconds()).toBe(600);
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
    expect(markViewed(31)).toBe(true);
    expect(stored(READING_KEY).viewed).toEqual({ 31: new Date().toISOString() });
  });
});

describe("backups", () => {
  it("carry the retired reads, and a file from before the reset moves its reads again", () => {
    expect(isBackupKey(RETIRED_KEY)).toBe(true);
    expect(isBackupKey(COUNTED_KEY)).toBe(false);
    // A backup taken before the moment: the old record, no retired key.
    vi.setSystemTime(RESET_MS - 86_400_000);
    expect(hasRead(27)).toBe(true);
    const before = collectBackup(localStorage);
    expect(Object.keys(before.keys)).toEqual([READING_KEY]);

    // After it, the move, and a backup that has both.
    vi.setSystemTime(RESET_MS + 3_600_000);
    const totals = readingTotals();
    const after = collectBackup(localStorage);
    expect(Object.keys(after.keys).sort()).toEqual([READING_KEY, RETIRED_KEY].sort());

    // The older file takes the retired key away with everything it lacks...
    restoreBackup(parsed(before), localStorage);
    expect(localStorage.getItem(RETIRED_KEY)).toBeNull();
    expect(stored(READING_KEY)).toEqual(OLD_RECORD);
    // ...and the next load moves its reads again, to the same totals.
    expect(readingTotals()).toEqual(totals);
    expect(hasRead(27)).toBe(false);

    // The newer one brings both back as they were, with nothing to move.
    restoreBackup(parsed(after), localStorage);
    expect(stored(RETIRED_KEY)).toEqual(RETIRED);
    expect(readingTotals()).toEqual(totals);
    expect(totalSeconds()).toBe(600);
  });
});

describe("a love the server counted before the reset", () => {
  it("is forgotten by its date, even beside a record already moved", () => {
    // This device's counted marks never travel; the moved record and its
    // retired key can arrive from another device's backup.
    localStorage.setItem(
      READING_KEY,
      JSON.stringify({ read: { 3: at(-40) }, loved: { 3: at(-40) } })
    );
    localStorage.setItem(RETIRED_KEY, JSON.stringify(RETIRED));
    localStorage.setItem(COUNTED_KEY, JSON.stringify({ 3: at(-40), 28: at(-14), 31: at(0.01) }));
    expect(isLoveCounted(28)).toBe(false);
    expect(isLoveCounted(3)).toBe(true);
    expect(isLoveCounted(31)).toBe(true);
  });

  it("doesn't stop the new story's love from being sent", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ loves: 1, readers: 0 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem(COUNTED_KEY, JSON.stringify({ 28: at(-14) }));
    render(<LoveButton ep={28} initialLoves={0} />);
    const heart = screen.getByRole("button", { name: "Love this" });
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await act(async () => fireEvent.click(heart));
    const sent = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(
      ([, init]) => JSON.parse(String(init.body)) as { ep: number; events: string[] }
    );
    expect(sent).toEqual([{ ep: 28, events: ["love"] }]);
    expect(isLoved(28)).toBe(true);
    expect(isLoveCounted(28)).toBe(true);
    expect(stored(COUNTED_KEY)).toEqual({ 28: new Date(RESET_MS + 3_600_000).toISOString() });
  });
});
