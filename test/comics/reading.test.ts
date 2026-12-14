/**
 * What this browser keeps of its reading: each story counted once, the week
 * streak the trophies read, where a story's question was sent, and the old
 * weekly stories' reads once the new editions replace them. How a page load
 * moves them is in weekly-reset.test.ts; here the moment is given outright.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  READING_KEY,
  RETIRED_KEY,
  dropRetiredCounted,
  hasRead,
  markAsked,
  markRead,
  readStories,
  readXpKey,
  readingTotals,
  retireWeekly,
  sentLinks,
  setSentLinks,
  totalSeconds,
  weekNumber,
  weekStreak,
  markSeen,
  seenFor,
  type Reading,
  type Retired,
} from "@/lib/comics/reading";

const SUNDAY = new Date("2026-11-01T07:00:00.000Z");
const days = (n: number) => new Date(SUNDAY.getTime() + n * 86_400_000);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("reading", () => {
  it("counts a story once, however often it's read", () => {
    expect(hasRead(30)).toBe(false);
    expect(markRead(30, SUNDAY)).toEqual({ total: 1, weekStreak: 1 });
    expect(markRead(30, days(1))).toBeNull();
    expect(markRead(31, days(1))).toEqual({ total: 2, weekStreak: 1 });
    expect(hasRead(30)).toBe(true);
  });

  it("keeps it under the agile-toolkit prefix, so Clear data and backups know it", () => {
    markRead(30, SUNDAY);
    expect(READING_KEY.startsWith("agile-toolkit:")).toBe(true);
    expect(JSON.parse(localStorage.getItem(READING_KEY)!).read).toEqual({
      "30": SUNDAY.toISOString(),
    });
  });

  it("counts nothing it couldn't remember", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(markRead(30, SUNDAY)).toBeNull();
  });

  it("survives a damaged record", () => {
    localStorage.setItem(READING_KEY, "{not json");
    expect(markRead(30, SUNDAY)).toEqual({ total: 1, weekStreak: 1 });
    localStorage.setItem(
      READING_KEY,
      JSON.stringify({ read: { 31: 5 }, sent: { 31: "x", 32: [null, { route: "retro-topic" }] } })
    );
    expect(hasRead(31)).toBe(false);
    expect(sentLinks(31)).toEqual([]);
    expect(sentLinks(32)).toEqual([]);
  });
});

describe("the week streak", () => {
  it("starts its weeks on Sunday, in UTC like the releases", () => {
    expect(weekNumber(new Date("2026-10-31T23:59:59.000Z"))).toBe(weekNumber(SUNDAY) - 1);
    expect(weekNumber(new Date("2026-11-01T00:00:00.000Z"))).toBe(weekNumber(SUNDAY));
    expect(weekNumber(new Date("2026-11-07T23:59:59.000Z"))).toBe(weekNumber(SUNDAY));
    expect(weekNumber(new Date("2026-11-08T00:00:00.000Z"))).toBe(weekNumber(SUNDAY) + 1);
  });

  it("counts weeks in a row up to this one", () => {
    const read = [days(-21), days(-14), days(-12), days(-7), days(0)].map((d) => d.toISOString());
    expect(weekStreak(read, days(2))).toBe(4);
  });

  it("starts again after a week with nothing read", () => {
    const read = [days(-21), days(-7), days(0)].map((d) => d.toISOString());
    expect(weekStreak(read, days(0))).toBe(2);
  });

  it("is nothing when this week has nothing read yet", () => {
    expect(weekStreak([days(-7).toISOString()], days(0))).toBe(0);
  });

  it("comes back with each new story read", () => {
    markRead(27, days(-21));
    markRead(28, days(-14));
    markRead(29, days(-7));
    expect(markRead(30, days(1))).toEqual({ total: 4, weekStreak: 4 });
  });
});

describe("a question sent to the retro", () => {
  it("is counted once per story", () => {
    expect(markAsked(30, SUNDAY)).toBe(true);
    expect(markAsked(30, days(1))).toBe(false);
    expect(markAsked(31, days(1))).toBe(true);
  });
});

describe("where a story's question went", () => {
  it("keeps each story's links apart, and forgets a story with none left", () => {
    const link = { route: "retro-topic" as const, targetId: "card-1", at: SUNDAY.toISOString() };
    setSentLinks(30, () => [link]);
    expect(sentLinks(30)).toEqual([link]);
    expect(sentLinks(31)).toEqual([]);
    setSentLinks(30, () => []);
    expect(JSON.parse(localStorage.getItem(READING_KEY)!).sent).toEqual({});
  });
});

describe("Seen this at work", () => {
  it("keeps each story's first answer only, so a reload can't count twice", () => {
    expect(seenFor(30)).toBeNull();
    expect(markSeen(30, 1)).toBe(true);
    expect(markSeen(30, 0)).toBe(false);
    expect(seenFor(30)).toBe(1);
    expect(markSeen(31, 0)).toBe(true);
    expect(seenFor(31)).toBe(0);
  });

  it("drops a damaged answer rather than trusting it", () => {
    localStorage.setItem(READING_KEY, JSON.stringify({ seen: { 30: -1, 31: 0, 32: "1", 33: 9 } }));
    expect(seenFor(30)).toBeNull();
    expect(seenFor(31)).toBe(0);
    expect(seenFor(32)).toBeNull();
    expect(seenFor(33)).toBeNull();
  });

  it("leaves the reading record's other parts alone", () => {
    markRead(30, SUNDAY);
    markSeen(30, 1);
    expect(hasRead(30)).toBe(true);
  });

  it("drops an old record's guesses at the next write, keeping the rest", () => {
    localStorage.setItem(
      READING_KEY,
      JSON.stringify({ read: { 30: SUNDAY.toISOString() }, guessed: { 30: 1, 31: -1 } })
    );
    expect(markSeen(30, 0)).toBe(true);
    const stored = JSON.parse(localStorage.getItem(READING_KEY)!);
    expect(stored).not.toHaveProperty("guessed");
    expect(stored.read).toEqual({ 30: SUNDAY.toISOString() });
    expect(stored.seen).toEqual({ 30: 0 });
  });
});

describe("retiring the old weekly stories", () => {
  // A Sunday at 07:00 UTC, like a release.
  const RESET = "2026-12-20T07:00:00.000Z";
  const RESET_MS = Date.parse(RESET);
  const at = (d: number) => new Date(RESET_MS + d * 86_400_000).toISOString();
  const record = (parts: Partial<Reading> = {}): Reading => ({
    read: {},
    sent: {},
    asked: {},
    seen: {},
    viewed: {},
    loved: {},
    seconds: {},
    ...parts,
  });
  const link = (when: string) => ({
    route: "retro-topic" as const,
    targetId: `card-${when}`,
    at: when,
  });

  it("does nothing while the moment is unset, before it comes, or when it can't be read", () => {
    const reading = record({ read: { 27: at(-7) }, seen: { 27: 0 } });
    expect(retireWeekly(reading, null, null, RESET_MS + 1)).toEqual({
      reading,
      retired: null,
      changed: false,
    });
    expect(retireWeekly(reading, null, RESET, RESET_MS - 1).changed).toBe(false);
    expect(retireWeekly(reading, null, "soon", RESET_MS).changed).toBe(false);
    expect(retireWeekly(reading, null, RESET, RESET_MS).changed).toBe(true);
  });

  it("moves a weekly read from before the moment and keeps one from after it", () => {
    const { reading, retired } = retireWeekly(
      record({ read: { 3: at(-30), 27: at(-7), 31: at(1), 32: "not a date" } }),
      null,
      RESET,
      RESET_MS
    );
    expect(reading.read).toEqual({ 3: at(-30), 31: at(1) });
    expect(retired).toEqual({ at: RESET, reads: [{ ep: 27, at: at(-7) }], seconds: 0 });
  });

  it("drops the old views, loves, questions and retro links by date, and every Seen answer", () => {
    const { reading } = retireWeekly(
      record({
        viewed: { 27: at(-7), 28: at(1) },
        loved: { 27: at(-7), 28: at(1) },
        asked: { 27: at(-7), 28: at(1) },
        sent: { 27: [link(at(-7))], 28: [link(at(-2)), link(at(1))] },
        seen: { 27: 0, 28: 1 },
      }),
      null,
      RESET,
      RESET_MS
    );
    expect(reading.viewed).toEqual({ 28: at(1) });
    expect(reading.loved).toEqual({ 28: at(1) });
    expect(reading.asked).toEqual({ 28: at(1) });
    expect(reading.sent).toEqual({ 28: [link(at(1))] });
    // An answer has no date: whichever story it was about, it goes.
    expect(reading.seen).toEqual({});
  });

  it("never touches a book episode's marks: its retro links are still its own", () => {
    const book = record({
      read: { 3: at(-30) },
      sent: { 3: [link(at(-30))] },
      asked: { 3: at(-30) },
      viewed: { 3: at(-30) },
      loved: { 3: at(-30) },
      seconds: { 3: 60 },
    });
    const { reading, retired } = retireWeekly(book, null, RESET, RESET_MS);
    expect(reading).toEqual(book);
    expect(retired).toEqual({ at: RESET, reads: [], seconds: 0 });
  });

  it("moves the old stories' reading time, so the total stays the same", () => {
    const { reading, retired } = retireWeekly(
      record({ seconds: { 3: 60, 27: 100, 31: 40 } }),
      null,
      RESET,
      RESET_MS
    );
    expect(reading.seconds).toEqual({ 3: 60 });
    expect(retired?.seconds).toBe(140);
  });

  it("adds to an earlier move without counting a read twice", () => {
    const earlier: Retired = {
      at: "2026-12-13T07:00:00.000Z",
      reads: [{ ep: 27, at: at(-21) }],
      seconds: 50,
    };
    const { retired } = retireWeekly(
      record({ read: { 27: at(-21), 28: at(-14) }, seconds: { 28: 10 } }),
      earlier,
      RESET,
      RESET_MS
    );
    expect(retired).toEqual({
      at: RESET,
      reads: [
        { ep: 27, at: at(-21) },
        { ep: 28, at: at(-14) },
      ],
      seconds: 60,
    });
  });

  it("runs once per moment: a Seen answer given since is the new story's", () => {
    const first = retireWeekly(
      record({ read: { 27: at(-7) }, seen: { 27: 0 } }),
      null,
      RESET,
      RESET_MS
    );
    const since = { ...first.reading, seen: { 27: 1 }, seconds: { 27: 30 } };
    expect(retireWeekly(since, first.retired, RESET, RESET_MS + 86_400_000)).toEqual({
      reading: since,
      retired: first.retired,
      changed: false,
    });
  });

  it("never runs for an earlier moment once a later one has: two builds' tabs don't undo each other", () => {
    const LATER = at(1);
    const first = retireWeekly(
      record({ read: { 27: at(-7) } }),
      null,
      RESET,
      RESET_MS + 2 * 86_400_000
    );
    // The later moment moves what came between the two, counting nothing twice.
    const between = {
      ...first.reading,
      read: { 28: at(0.5) },
      seen: { 28: 1 },
      seconds: { 28: 20 },
    };
    const later = retireWeekly(between, first.retired, LATER, RESET_MS + 2 * 86_400_000);
    expect(later.changed).toBe(true);
    expect(later.retired).toEqual({
      at: LATER,
      reads: [
        { ep: 27, at: at(-7) },
        { ep: 28, at: at(0.5) },
      ],
      seconds: 20,
    });
    // A tab with the earlier moment leaves a Seen answer given since alone.
    const since = { ...later.reading, seen: { 31: 0 } };
    expect(retireWeekly(since, later.retired, RESET, RESET_MS + 3 * 86_400_000)).toEqual({
      reading: since,
      retired: later.retired,
      changed: false,
    });
  });

  it("forgets the server's counted marks on the old stories by date, and only once the moment comes", () => {
    const counted = { 3: at(-30), 27: at(-7), 28: at(1) };
    expect(dropRetiredCounted(counted, null, RESET_MS)).toBe(counted);
    expect(dropRetiredCounted(counted, RESET, RESET_MS - 1)).toBe(counted);
    expect(dropRetiredCounted(counted, RESET, RESET_MS)).toEqual({ 3: at(-30), 28: at(1) });
  });
});

describe("the retired reads", () => {
  const retire = (value: unknown) => localStorage.setItem(RETIRED_KEY, JSON.stringify(value));

  it("count in the total and the week streak, and don't stop the new story being read", () => {
    retire({
      at: "2026-11-01T07:00:00.000Z",
      reads: [
        { ep: 27, at: days(-14).toISOString() },
        { ep: 28, at: days(-7).toISOString() },
      ],
      seconds: 600,
    });
    markRead(31, SUNDAY);
    // Story 27 again: the new story under the old one's number.
    expect(markRead(27, days(7))).toEqual({ total: 4, weekStreak: 4 });
    expect(readingTotals()).toEqual({
      stories: 4,
      readAt: [days(7), SUNDAY, days(-14), days(-7)].map((d) => d.toISOString()),
    });
    // The list the cast met is worked out from is this era's only.
    expect(readStories().map((r) => r.ep)).toEqual([31, 27]);
  });

  it("add their reading time to the total", () => {
    retire({ at: "2026-11-01T07:00:00.000Z", reads: [], seconds: 600 });
    localStorage.setItem(READING_KEY, JSON.stringify({ seconds: { 3: 60, 31: 40 } }));
    expect(totalSeconds()).toBe(700);
  });

  it("survive a damaged key, keeping what can be read", () => {
    localStorage.setItem(RETIRED_KEY, "{not json");
    expect(readingTotals()).toEqual({ stories: 0, readAt: [] });
    retire({ reads: [{ ep: 27, at: SUNDAY.toISOString() }], seconds: 5 });
    expect(readingTotals().stories).toBe(0);
    retire({
      at: "2026-11-01T07:00:00.000Z",
      reads: [
        { ep: "27", at: SUNDAY.toISOString() },
        { ep: 28, at: "never" },
        { ep: 29, at: SUNDAY.toISOString() },
        null,
      ],
      seconds: -5,
    });
    expect(readingTotals()).toEqual({ stories: 1, readAt: [SUNDAY.toISOString()] });
    expect(totalSeconds()).toBe(0);
  });
});

describe("the XP key for reading a story", () => {
  it("is a weekly edition's own id, else the story's number", () => {
    expect(readXpKey(27, "AAW-001")).toBe("story:AAW-001");
    expect(readXpKey(1652, "AAW-1626")).toBe("story:AAW-1626");
    expect(readXpKey(30, null)).toBe("story:30");
    expect(readXpKey(30, undefined)).toBe("story:30");
    expect(readXpKey(30, "N030")).toBe("story:30");
  });
});

describe("the reset moment", () => {
  it("ships unset, or as an exact ISO instant", async () => {
    const { WEEKLY_RESET_AT: shipped } = await vi.importActual<
      typeof import("@/lib/comics/weekly-reset")
    >("@/lib/comics/weekly-reset");
    expect(
      shipped === null ||
        (!Number.isNaN(Date.parse(shipped)) && new Date(shipped).toISOString() === shipped)
    ).toBe(true);
  });

  it("is unset in every test file, whatever the module says (test/setup.ts)", async () => {
    const used = await import("@/lib/comics/weekly-reset");
    // The setup's mock stands in for the module: not the module itself.
    expect(used).not.toBe(await vi.importActual("@/lib/comics/weekly-reset"));
    expect(used.WEEKLY_RESET_AT).toBeNull();
  });
});
