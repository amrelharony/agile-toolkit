/**
 * When a tracker's sprints ran, worked out from when their work was
 * finished. Each case is a team the first rules dated wrongly.
 */
import { describe, expect, it } from "vitest";
import {
  chooseRhythm,
  inferSprintLength,
  openWindows,
  rhythmHere,
  suggestSprintDates,
  teamsOf,
  windowsFor,
  type SprintGroup,
} from "@/lib/work-history/windows";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { Sprint } from "@/lib/stores/workspace-types";

const day = (iso: string) => isoDayNumber(iso) as number;
/** A sprint whose work was finished on these days after `start`, 0 for its first. */
const sprint = (name: string, start: string, ...after: number[]): SprintGroup => ({
  name,
  doneDays: after.map((d) => day(start) + d),
});
const later = (start: string, days: number) => isoFromDayNumber(day(start) + days);
const starts = (dates: ReadonlyMap<string, { start: string }>) =>
  Array.from(dates.values(), (d) => d.start);

describe("the length of a sprint", () => {
  const EARLY_SECOND = [
    sprint("Sprint 1", "2026-11-02", 8, 9, 11),
    sprint("Sprint 2", "2026-11-16", 0, 1, 2),
    sprint("Sprint 3", "2026-11-30", 8, 10, 11),
    sprint("Sprint 4", "2026-12-14", 7, 9, 10),
  ];

  it("is what most pairs of sprints say, not one that closed its work early", () => {
    expect(inferSprintLength(EARLY_SECOND, 21)).toBe(14);
    // A sprint the file leaves out counts by its number.
    expect(inferSprintLength([EARLY_SECOND[0], ...EARLY_SECOND.slice(2)], 21)).toBe(14);
    // Names without a number are taken in the order they finished.
    const named = ["Login", "Search", "Cart", "Refunds"];
    expect(
      inferSprintLength(
        EARLY_SECOND.map((g, i) => ({ ...g, name: named[i] })),
        21
      )
    ).toBe(14);
  });

  it("is two weeks for sprints named by the week they start in", () => {
    const weeks = [
      sprint("2026 W14", "2026-03-30", 3, 8, 10),
      sprint("2026 W16", "2026-04-13", 2, 8, 11),
      sprint("2026 W18", "2026-04-27", 4, 9, 10),
    ];
    // By the numbers alone they are two sprints apart, and a week long.
    expect(inferSprintLength(weeks, 7)).toBe(14);
  });

  it("stays the one the sprints here have, when a short file can't tell", () => {
    const threeWeeks = { lengthDays: 21, startDay: 1, anchor: day("2026-11-02") };
    const file = [sprint("Sprint 5", "2026-11-23", 8, 10), sprint("Sprint 6", "2026-12-14", 1, 3)];
    expect(chooseRhythm(file, threeWeeks, 14)).toEqual(threeWeeks);
    // Read alone, those four finishes look like two-week sprints.
    expect(chooseRhythm(file, null, 14)).toEqual({ lengthDays: 14 });
  });

  it("gives way to the work of a sprint tried out here, and not to work closed a day late", () => {
    // Four two-week sprints from a Monday; each closes a third of its work on the Monday after.
    const late = [1, 2, 3, 4].map((n) =>
      sprint(`Sprint ${n}`, later("2026-11-02", (n - 1) * 14), 7, 8, 9, 10, 14, 14)
    );
    const mondays = { lengthDays: 14, startDay: 1, anchor: day("2026-11-02") };
    const from = suggestSprintDates(late, 14);
    expect(from.get("sprint 1")?.start).toBe("2026-11-03");
    // Several sprints here say Monday: that stands. One alone could be a trial.
    expect(chooseRhythm(late, { ...mondays, settled: true }, 14)).toMatchObject(mondays);
    const trial = { lengthDays: 7, startDay: 3, anchor: day("2026-11-04") };
    expect(chooseRhythm(late, trial, 14)).toEqual({ lengthDays: 14 });
    // Several of another length give way too, once the work says so plainly.
    expect(chooseRhythm(late, { ...trial, settled: true }, 14)).toEqual({ lengthDays: 14 });
  });

  it("is the team's usual one when the file holds a single sprint", () => {
    // Five items finished in one week don't make it a one-week sprint.
    expect(chooseRhythm([sprint("Sprint 1", "2026-12-14", 0, 1, 2, 3, 4)], null, 14)).toEqual({
      lengthDays: 14,
    });
    // Nor do five closed on one day, or two closed late a three-week one.
    for (const finished of [
      [3, 4, 4, 4, 4, 4],
      [0, 1, 15, 16],
    ])
      expect(chooseRhythm([sprint("Sprint 1", "2026-11-30", ...finished)], null, 14)).toEqual({
        lengthDays: 14,
      });
  });
});

describe("the rhythm of the sprints here", () => {
  /** Sprints of `length` days, by name and the days from the first one's start to theirs. */
  const here = (length: number, ...at: [name: string, after: number][]): Sprint[] =>
    at.map(([name, after]) => ({
      id: name,
      name,
      startDate: later("2026-06-01", after),
      endDate: later("2026-06-01", after + length - 1),
      pointsPlanned: 0,
      status: "completed",
    }));
  const lengthOf = (sprints: Sprint[]) => rhythmHere(sprints)?.lengthDays;

  it("is from start to start, on the latest one's weekday", () => {
    const two = here(12, ["Sprint 1", 0], ["Sprint 2", 14]);
    expect(rhythmHere(two)).toEqual({
      lengthDays: 14,
      startDay: 1,
      anchor: day("2026-06-15"),
      settled: true,
    });
    // One alone is as long as its days, and could be a trial.
    expect(rhythmHere(two.slice(1))).toMatchObject({ lengthDays: 14, settled: false });
    expect(rhythmHere([])).toBeNull();
    expect(rhythmHere([{ ...two[0], status: "cancelled" }])).toBeNull();
  });

  it.each<[string, number, number, [string, number][]]>([
    [
      "the numbers say how many are missing",
      14,
      14,
      [
        ["S 1", 0],
        ["S 2", 14],
        ["S 5", 56],
      ],
    ],
    [
      "two alone are two apart",
      14,
      14,
      [
        ["S 10", 0],
        ["S 12", 28],
      ],
    ],
    [
      "the names are weeks",
      14,
      14,
      [
        ["W14", 0],
        ["W16", 14],
        ["W18", 28],
      ],
    ],
    [
      "the names have no number",
      14,
      14,
      [
        ["Login", 0],
        ["Search", 42],
      ],
    ],
    [
      "there was one break",
      14,
      14,
      [
        ["S 1", 0],
        ["S 2", 28],
      ],
    ],
    [
      "there is a week off after each",
      14,
      21,
      [
        ["S 1", 0],
        ["S 2", 21],
        ["S 3", 42],
      ],
    ],
    // Seven weeks are neither one four-week sprint nor two.
    [
      "nothing says how many are missing",
      28,
      28,
      [
        ["Login", 0],
        ["Search", 49],
      ],
    ],
    // Nor are five weeks one two-week sprint, two or three.
    [
      "nothing says so twice",
      14,
      14,
      [
        ["Login", 0],
        ["Search", 35],
        ["Launch", 70],
      ],
    ],
    // By their days alone there would be room for one between any two.
    [
      "they run Monday to Friday, every two weeks",
      5,
      14,
      [
        ["S 1", 0],
        ["S 2", 14],
        ["S 4", 42],
      ],
    ],
  ])("counts the sprints that aren't here, when %s", (_, length, rhythm, at) => {
    expect(lengthOf(here(length, ...at))).toBe(rhythm);
  });

  it("isn't that of one long sprint with another missing before it", () => {
    const byNumber = [...here(14, ["S 1", 0], ["S 2", 14]), ...here(21, ["S 4", 42])];
    expect(lengthOf(byNumber)).toBe(14);
    const byLength = [...here(14, ["Login", 0], ["Search", 28]), ...here(21, ["Launch", 56])];
    expect(lengthOf(byLength)).toBe(14);
  });

  it("holds when most of the work is closed the morning after each sprint", () => {
    // Held against their Monday start, it had them taken for one-week sprints.
    const late = [3, 8, 10, 14, 14, 14, 14];
    const groups = [
      sprint("Sprint 7", "2026-11-02", ...late),
      sprint("Sprint 8", "2026-11-16", ...late),
    ];
    const own = rhythmHere(here(14, ["Sprint 5", 126], ["Sprint 6", 140]));
    expect(chooseRhythm(groups, own, 14)).toEqual(own);
  });

  it("is the latest sprints', so a changed length shows, and one odd sprint doesn't", () => {
    const twoWeeks = here(14, ["S 1", 0], ["S 2", 14], ["S 3", 28], ["S 4", 42]);
    const threeWeeks = here(21, ["S 5", 56], ["S 6", 77]);
    expect(lengthOf([...twoWeeks, threeWeeks[0]])).toBe(14);
    expect(lengthOf([...twoWeeks, ...threeWeeks])).toBe(21);
    // A last sprint of one week, before the holidays.
    expect(lengthOf([...twoWeeks, ...here(7, ["S 5", 56])])).toBe(14);
  });
});

describe("the first day of a sprint", () => {
  it("stays Monday when some work was closed the morning after", () => {
    const groups = [
      sprint("Sprint 1", "2026-11-02", 3, 4, 7, 8, 9, 10, 11, 11, 14),
      sprint("Sprint 2", "2026-11-16", 2, 4, 7, 9, 9, 10, 11, 11),
      sprint("Sprint 3", "2026-11-30", 3, 4, 8, 9, 10, 10, 11, 14),
    ];
    expect(starts(windowsFor(groups, chooseRhythm(groups, null, 14)))).toEqual([
      "2026-11-02",
      "2026-11-16",
      "2026-11-30",
    ]);
  });

  it("is a Sunday for a team that works Sunday to Thursday", () => {
    const groups = [0, 1, 2, 3].map((i) =>
      sprint(`Sprint ${i + 1}`, later("2026-10-04", 14 * i), 2, 7, 9, 11)
    );
    expect(suggestSprintDates(groups, 14).get("sprint 1")).toEqual({
      start: "2026-10-04",
      end: "2026-10-17",
    });
  });
});

describe("two teams in one file", () => {
  /** Two-week sprints of both, a week apart. */
  const team = (name: string, from: string) =>
    [0, 1, 2, 3, 4, 5].map((i) =>
      sprint(`${name} Sprint ${i + 1}`, later(from, 14 * i), 3, 8, 10, 11)
    );
  const PAY = team("Pay", "2026-09-28");
  const SEARCH = team("Search", "2026-10-05");

  it("are parted where their sprints ran side by side, and dated each on its own", () => {
    const teams = teamsOf([...PAY, ...SEARCH]);
    expect(teams.map((t) => t.map((g) => g.name)[0])).toEqual(["Pay Sprint 1", "Search Sprint 1"]);
    const first = teams.map((t) => starts(windowsFor(t, chooseRhythm(t, null, 14)))[0]);
    expect(first).toEqual(["2026-09-28", "2026-10-05"]);
    // Taken for one team they are twelve sprints of a week.
    const mixed = [...PAY, ...SEARCH];
    expect(chooseRhythm(mixed, null, 14)).toEqual({ lengthDays: 7 });
  });

  it("are one team when the names differ but the sprints follow each other", () => {
    const goals = ["Login", "Search", "Login", "Search"].map((goal, i) =>
      sprint(`Sprint ${i + 1} ${goal}`, later("2026-10-05", 14 * i), 3, 8, 10)
    );
    expect(teamsOf(goals)).toHaveLength(1);
  });
});

describe("a sprint only open work is in", () => {
  const PLACED = new Map([
    ["sprint 2", { start: "2026-11-30", end: "2026-12-13" }],
    ["sprint 3", { start: "2026-12-14", end: "2026-12-27" }],
  ]);

  it("starts as many sprints after the latest one as its number says", () => {
    const open = openWindows(["Sprint 5", "Sprint 1"], PLACED, 14, "2026-12-29");
    // Sprint 4 would run now; Sprint 1 is over, and gets no dates from work left in it.
    expect(Object.fromEntries(open)).toEqual({
      "sprint 5": { start: "2027-01-11", end: "2027-01-24" },
    });
  });

  it("counts a two-week team's week numbers two by two", () => {
    const placed = new Map([
      ["w14", { start: "2026-03-30", end: "2026-04-12" }],
      ["w16", { start: "2026-04-13", end: "2026-04-26" }],
    ]);
    expect(openWindows(["W18"], placed, 14, "2026-04-28").get("w18")?.start).toBe("2026-04-27");
  });

  it("takes the days running now when its name has no number", () => {
    const open = openWindows(["Hardening", "Launch"], PLACED, 14, "2027-01-12");
    expect(starts(open)).toEqual(["2027-01-11", "2027-01-25"]);
  });
});
