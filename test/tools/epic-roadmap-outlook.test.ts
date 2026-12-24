/**
 * An epic in its last quarter: "ends this quarter at 10%" read the same on
 * the quarter's first day and on its last. The sentence now says what is
 * left, and the day the team's own pace gets there when that is too late.
 */

import { describe, expect, it } from "vitest";
import type { Epic, Story } from "@/lib/stores/workspace-types";
import { quarterOutlook } from "@/lib/roadmap/outlook";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import { endingStories, epicViews, roadmapVerdict } from "@/app/(tools)/epic-roadmap/view";
import { toMarkdown } from "@/app/(tools)/epic-roadmap/markdown";

/** Tuesday 30 March 2027: two working days left in Q1. */
const LATE = new Date(2027, 2, 30, 10);
const EARLY = new Date(2027, 0, 5, 10);

const epic = (id: string, title: string, over: Partial<Epic> = {}): Epic =>
  ({
    id,
    title,
    startQuarter: "2026 Q4",
    endQuarter: "2027 Q1",
    progress: 0,
    ...over,
  }) as Epic;
const story = (id: string, epicId: string | undefined, over: Partial<Story> = {}): Story =>
  ({ id, title: id, status: "todo", points: 3, ...(epicId ? { epicId } : {}), ...over }) as Story;
const some = (n: number, epicId: string, over: Partial<Story> = {}) =>
  Array.from({ length: n }, (_, i) =>
    story(`${epicId}-${over.status ?? "todo"}-${i}`, epicId, over)
  );
/** Stories of other work: `perWeek` done in each of the `weeks` before `now`. */
const pace = (now: Date, weeks: number, perWeek: number) =>
  Array.from({ length: weeks * perWeek }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - 7 * (1 + Math.floor(i / perWeek)));
    return story(`w${i}`, undefined, { status: "done", doneAt: d.toISOString() });
  });

const say = (epics: Epic[], stories: Story[], now: Date, calendar?: WorkingCalendar) => {
  const views = epicViews(epics, stories, now);
  return roadmapVerdict(views, quarterOutlook(endingStories(views), stories, now, calendar));
};

describe("an epic in its last quarter", () => {
  const refunds = epic("r", "Refunds");
  const work = [...some(36, "r"), ...some(4, "r", { status: "done" })];

  it("says what is left, and when the team's pace gets there if that is too late", () => {
    // Before: "“Refunds” ends this quarter at 10%.", on 5 January and on 30 March alike.
    expect(say([refunds], [...work, ...pace(LATE, 8, 4)], LATE)).toBe(
      "“Refunds” ends this quarter at 10%: 36 stories left and 2 working days to go. At the team's pace they take until about 31 May 2027, even with nothing else to do."
    );
  });

  it("promises nothing when the pace could make it: the team has other work too", () => {
    expect(say([refunds], [...work, ...pace(EARLY, 8, 4)], EARLY)).toBe(
      "“Refunds” ends this quarter at 10%: 36 stories left and 62 working days to go."
    );
  });

  it("leaves the date out without four weeks of finished stories", () => {
    expect(say([refunds], [...work, ...pace(LATE, 3, 4)], LATE)).toBe(
      "“Refunds” ends this quarter at 10%: 36 stories left and 2 working days to go."
    );
    expect(say([refunds], work, LATE)).toMatch(/36 stories left and 2 working days to go\.$/);
  });

  it("keeps today's words for an epic with no stories linked", () => {
    expect(say([epic("t", "Typed", { progress: 40 })], pace(LATE, 8, 4), LATE)).toBe(
      "“Typed” ends this quarter at 40%."
    );
  });

  it("doesn't call the last days of every quarter too slow", () => {
    // Two stories finished every working day, one of forty left, Monday 29 March. The
    // forecast counts whole weeks, so it said "it takes until about 2 Apr 2027".
    const monday = new Date(2027, 2, 29, 10);
    const daily = Array.from({ length: 50 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(d.getDate() - 7 * (1 + Math.floor(i / 5)) + (i % 5));
      return [1, 2].map((k) =>
        story(`d${i}-${k}`, undefined, { status: "done", doneAt: d.toISOString() })
      );
    }).flat();
    const almost = [story("last", "r"), ...some(39, "r", { status: "done" })];
    expect(say([refunds], [...almost, ...daily], monday)).toBe(
      "“Refunds” ends this quarter at 98%: 1 story left and 3 working days to go."
    );
    // Thirty more at that pace is three weeks: that is said, with three days left too.
    expect(say([refunds], [...some(31, "r"), ...daily], monday)).toBe(
      "“Refunds” ends this quarter at 0%: 31 stories left and 3 working days to go. At the team's pace they take until about 23 Apr 2027, even with nothing else to do."
    );
  });

  it("goes by the likely day, not the cautious one", () => {
    // Half the runs are done by 26 March and 83 in 100 by the 31st. The day 85 in 100
    // are done, 2 April, was given as the team's pace.
    const now = new Date(2027, 2, 1, 10);
    const weeks = [2, 6, 4, 8, 3, 5, 4, 6];
    const uneven = weeks.flatMap((n, w) =>
      Array.from({ length: n }, (_, i) => {
        const d = new Date(now);
        d.setDate(d.getDate() - 7 * (weeks.length - w));
        return story(`u${w}-${i}`, undefined, { status: "done", doneAt: d.toISOString() });
      })
    );
    expect(say([refunds], [...some(16, "r"), ...uneven], now)).toBe(
      "“Refunds” ends this quarter at 0%: 16 stories left and 23 working days to go."
    );
  });

  it("reads one story, and a quarter that ends on a weekend", () => {
    // 2028 Q4 ends on Sunday 31 December.
    const sunday = new Date(2028, 11, 31, 10);
    const last = epic("l", "Last", { endQuarter: "2028 Q4" });
    expect(say([last], [story("one", "l"), ...pace(sunday, 6, 2)], sunday)).toBe(
      "“Last” ends this quarter at 0%: 1 story left and no working days to go. At the team's pace it takes until about 5 Jan 2029, even with nothing else to do."
    );
  });

  it("adds up the epics that end together, since one team works on them all", () => {
    const now = new Date(2027, 2, 1, 10);
    const both = [epic("a", "Search"), epic("b", "Export")];
    const stories = [...some(12, "a"), ...some(12, "b"), ...pace(now, 8, 4)];
    // Each alone would fit in the 23 working days left; the two together don't.
    expect(say(both, stories, now)).toBe(
      "2 epics end this quarter: “Search” at 0% and “Export” at 0%. Together they have 24 stories left and 23 working days to go. At the team's pace they take until about 9 Apr 2027, even with nothing else to do."
    );
    expect(say([both[0]], stories, now)).toBe(
      "“Search” ends this quarter at 0%: 12 stories left and 23 working days to go."
    );
  });

  it("says which epic has no stories to count, instead of “together”", () => {
    const now = new Date(2027, 2, 1, 10);
    const two = [epic("a", "Search"), epic("b", "Export")];
    expect(say(two, [story("s", "a"), ...some(9, "a", { status: "done" })], now)).toBe(
      "2 epics end this quarter: “Search” at 90% and “Export” at 0%. “Export” has no stories linked; the other has 1 story left and 23 working days to go."
    );
    const four = [...two, epic("c", "Audit"), epic("d", "Billing")];
    expect(say(four, [...some(2, "a"), ...some(2, "c")], now)).toMatch(
      / “Export” and “Billing” have no stories linked; the others have 4 stories left and 23 working days to go\.$/
    );
  });

  it("goes into the export", () => {
    const stories = [...work, ...pace(LATE, 8, 4)];
    const views = epicViews([refunds], stories, LATE);
    const outlook = quarterOutlook(endingStories(views), stories, LATE);
    expect(toMarkdown(views, LATE, outlook)).toContain("36 stories left and 2 working days to go");
  });

  it("has nothing to say when nothing is open", () => {
    expect(quarterOutlook([], [], LATE)).toBeNull();
    expect(quarterOutlook(some(3, "r", { status: "done" }), [], LATE)).toBeNull();
  });
});

describe("a company closure", () => {
  /** Monday 18 January 2027, after two weeks closed at Christmas. */
  const NOW = new Date(2027, 0, 18, 10);
  const off = (...holidays: string[]): WorkingCalendar => ({
    workingDays: [1, 2, 3, 4, 5],
    holidays,
  });
  const closed = off(
    ...["21", "22", "23", "24", "25", "28", "29", "30", "31"].map((d) => `2026-12-${d}`),
    "2027-01-01"
  );
  /** Stories of other work: so many done each week, last week's first. */
  const weekly = (...counts: number[]) =>
    counts.flatMap((n, w) =>
      Array.from({ length: n }, (_, i) =>
        story(`w${w}-${i}`, undefined, {
          status: "done",
          doneAt: new Date(2027, 0, 13 - 7 * w, 15).toISOString(),
        })
      )
    );
  const checkout = [epic("c", "Checkout", { startQuarter: "2027 Q1" })];
  const fours = weekly(4, 4, 0, 0, ...Array<number>(12).fill(4));

  it("isn't two weeks in which the team finished nothing", () => {
    const stories = [...some(38, "c"), ...fours];
    // It read "At the team's pace they take until about 9 Apr 2027, even with nothing else
    // to do", with ten weeks' work and ten weeks to go.
    expect(say(checkout, stories, NOW, closed)).toBe(
      "“Checkout” ends this quarter at 0%: 38 stories left and 53 working days to go."
    );
    // Weeks they worked and finished nothing in do count.
    expect(say(checkout, stories, NOW)).toBe(
      "“Checkout” ends this quarter at 0%: 38 stories left and 53 working days to go. At the team's pace they take until about 9 Apr 2027, even with nothing else to do."
    );
  });

  /** When 80 stories are done, after weeks in which so many were (last week's first). */
  const until = (weeks: number[], calendar?: WorkingCalendar) => {
    const stories = [...some(80, "c"), ...weekly(...weeks)];
    const views = epicViews(checkout, stories, NOW);
    return quarterOutlook(endingStories(views), stories, NOW, calendar)?.until;
  };
  const [a, b, ...before] = [4, 2, 6, 3, 5, 4, 1, 6, 2, 5, 3, 20];

  it("is a week they worked less than half of: a short one counts", () => {
    const stories = [...some(38, "c"), ...fours];
    const short = off("2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01");
    expect(say(checkout, stories, NOW, short)).toMatch(/until about 9 Apr 2027/);

    // The week of Monday 28 December, with so many of its five days worked and one story done.
    const week = ["2026-12-28", "2026-12-29", "2026-12-31", "2027-01-01", "2026-12-30"];
    const worked = (days: number, done = 1) =>
      until([a, b, done, ...before], off(...week.slice(0, 5 - days)));
    const counted = until([a, b, 1, ...before]);
    const leftOut = until([a, b, ...before]);
    expect(leftOut).not.toBe(counted);
    expect(worked(3)).toBe(counted);
    expect(worked(2)).toBe(leftOut);
    expect(worked(1)).toBe(leftOut);
    // With no working day at all, whatever was finished.
    expect(worked(0)).toBe(leftOut);
    expect(worked(0, 0)).toBe(leftOut);
  });

  it("may end on a Sunday, the first day of a team's next week", () => {
    // Weeks are counted from Monday, so Sunday 3 January is in the one from 28 December.
    const works = { workingDays: [0, 1, 2, 3, 4], holidays: [] };
    const holidays = ["28", "29", "30", "31"].map((d) => `2026-12-${d}`);
    const leftOut = until([a, b, ...before], works);
    expect(until([a, b, 0, ...before], works)).not.toBe(leftOut);
    expect(until([a, b, 0, ...before], { ...works, holidays })).toBe(leftOut);
  });

  it("is made up for: the pace is still read from twelve weeks they worked", () => {
    const worked = until([a, b, ...before]);
    expect(worked).toMatch(/^2027-/);
    expect(until([a, b, 0, 0, ...before], closed)).toBe(worked);
    // Someone finished 30 while the others were off: that isn't the team's pace.
    expect(until([a, b, 30, 0, ...before], closed)).toBe(worked);
    expect(until([a, b, 30, ...before])).not.toBe(worked);
  });
});
