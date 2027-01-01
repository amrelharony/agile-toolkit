import { describe, expect, it } from "vitest";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import {
  byLengthText,
  comingSprint,
  comparablePoints,
  datesAfter,
  forecastNextSprint,
  nextSprint,
  nextSprintDates,
  pointsAtLength,
  rangeText,
  sprintAfter,
  sprintCycleDays,
  startAfter,
  teamCycleDays,
} from "@/lib/sprints/next-sprint";
import type { Sprint } from "@/lib/stores/workspace-types";

const day = (n: number) => new Date(Date.UTC(2026, 9, 5 + n)).toISOString().slice(0, 10);

/** Finished sprints back to back from Monday 5 October 2026, each `days` long. */
function finished(...sprints: [days: number, points: number][]): Sprint[] {
  let at = 0;
  return sprints.map(([days, points], i) => {
    const start = at;
    at += days;
    return {
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: day(start),
      endDate: day(at),
      pointsPlanned: points,
      pointsCompleted: points,
      status: "completed",
    } as Sprint;
  });
}

const undated = (...points: number[]): Sprint[] =>
  points.map((p, i) => ({
    id: `u${i}`,
    name: `Sprint ${i + 1}`,
    startDate: "",
    endDate: "",
    pointsPlanned: p,
    pointsCompleted: p,
    status: "completed",
  }));

/** The next sprint of `days`, after sprints that ran `after` days in all. */
const next = (after: number, days: number) => ({
  startDate: day(after),
  endDate: day(after + days),
});

describe("sprints of different lengths", () => {
  // Two 2-week sprints with 30 points and a 1-week one with 15: one pace.
  // The plan box used to suggest the plain average, 25, for either length.
  const mixed = finished([14, 30], [14, 30], [7, 15]);

  it("gives a one-week sprint one week's points", () => {
    const n = nextSprint(mixed, { next: next(35, 7) })!;
    expect(n.points).toBe(15);
    expect(byLengthText(n)).toBe(
      "3 points a working day over sprints of 5 to 10 working days, times the next one's 5"
    );
  });

  it("gives a two-week sprint two weeks' points", () => {
    expect(nextSprint(mixed, { next: next(35, 14) })!.points).toBe(30);
  });

  it("takes the team's usual length when nothing is planned yet", () => {
    expect(nextSprint(mixed)!.points).toBe(30);
    expect(
      nextSprint(mixed, { cadence: { ...DEFAULT_CADENCE, sprintLengthDays: 7 } })!.points
    ).toBe(15);
  });

  it("counts too when only the next sprint is shorter", () => {
    const n = nextSprint(finished([14, 30], [14, 32], [14, 28]), { next: next(42, 7) })!;
    expect(n.points).toBe(15);
    expect(byLengthText(n)).toBe(
      "3 points a working day over sprints of 10 working days, times the next one's 5"
    );
  });

  it.each([
    [0.1, 0.05],
    [0.25, 0.125],
    [0.04, 0.02],
  ])("scales a steady %s points to %s over half the working days", (points, half) => {
    const sprints = finished([14, points], [14, points], [14, points], [14, points]);
    const forecast = nextSprint(sprints, { next: next(56, 7) })!;
    expect(forecast).toMatchObject({ points: half, low80: half, high80: half });
    expect(byLengthText(forecast)).toContain(`${half / 5} points a working day`);
  });

  it("scales the range with the number", () => {
    const steady = finished([14, 30], [14, 36], [14, 24], [14, 30]);
    const long = nextSprint(steady, { next: next(56, 14) })!;
    const short = nextSprint(steady, { next: next(56, 7) })!;
    expect(short.points).toBe(long.points / 2);
    expect(short.high80! - short.points).toBeCloseTo((long.high80! - long.points) / 2, 0);
  });
});

describe("sprints of one length", () => {
  it("keeps the velocity, to the digit", () => {
    const n = nextSprint(finished([14, 18], [14, 41], [14, 25]), { next: next(42, 14) })!;
    expect(n).toMatchObject({ points: 28, count: 3, byLength: null, low80: null, rangeCount: 0 });
    expect(byLengthText(n)).toBeNull();
  });

  it("doesn't count a holiday in a two-week sprint as another length", () => {
    const cadence = { ...DEFAULT_CADENCE, holidays: ["2026-10-06"] };
    const n = nextSprint(finished([14, 30], [14, 30], [14, 30]), { next: next(42, 14), cadence })!;
    expect(n).toMatchObject({ points: 30, byLength: null });
  });

  it("averages sprints without dates as they are", () => {
    expect(nextSprint(undated(18, 41, 25))).toMatchObject({ points: 28, byLength: null });
    // One undated sprint can't be put on a pace, so none are.
    const mixed = [...undated(20), ...finished([14, 30], [7, 15])];
    expect(nextSprint(mixed)).toMatchObject({ points: 21.7, byLength: null });
  });
});

describe("the range", () => {
  it("comes from the fourth finished sprint on, around the same number", () => {
    expect(nextSprint(undated(30, 28, 32))!.low80).toBeNull();
    const n = nextSprint(undated(20, 22, 21, 30, 31, 32))!;
    // The velocity is 31. The page's chart said 26 (17 to 35) for this team.
    expect(n).toMatchObject({ points: 31, count: 3, rangeCount: 6 });
    expect(rangeText(n)).toBe("between 22 and 41 about 4 times in 5");
  });

  it("is never below 0, and says nothing for a team that never varies", () => {
    expect(nextSprint(undated(1, 40, 1, 2))!.low80).toBe(0);
    expect(rangeText(nextSprint(undated(10, 10, 10, 10))!)).toBeNull();
  });

  it("holds the next sprint about 4 times in 5", () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    for (const [team, points] of [
      ["steady", () => 30 + 6 * normal()],
      ["climbing", (i: number) => 22 + i + 6 * normal()],
    ] as const) {
      for (const n of [4, 6]) {
        let inside = 0;
        for (let run = 0; run < 1500; run++) {
          const history = Array.from({ length: n }, (_, i) => Math.max(0, points(i)));
          const then = Math.max(0, points(n));
          const { low80, high80 } = nextSprint(undated(...history))!;
          if (then >= low80! && then <= high80!) inside++;
        }
        const share = inside / 1500;
        expect(share, `${team}, ${n} sprints`).toBeGreaterThan(0.75);
        expect(share, `${team}, ${n} sprints`).toBeLessThan(0.86);
      }
    }
  });

  it("has nothing to say without a finished sprint", () => {
    expect(nextSprint([])).toBeNull();
    expect(nextSprint([{ ...undated(30)[0], status: "active" }])).toBeNull();
  });
});

describe("the next sprint's dates", () => {
  const dates = (startDate: string, endDate: string) => ({ startDate, endDate });

  it("keeps a two-week sprint two weeks, on its own weekdays", () => {
    // Monday to Monday (New sprint's default): 5 to 19 October, then
    // the 19th to 2 November. It used to be the 20th to the 3rd.
    expect(datesAfter(dates("2026-10-05", "2026-10-19"))).toEqual(
      dates("2026-10-19", "2026-11-02")
    );
    // Monday to Friday: the Monday after, not the Saturday to a Wednesday.
    expect(datesAfter(dates("2026-10-05", "2026-10-16"))).toEqual(
      dates("2026-10-19", "2026-10-30")
    );
    // Monday to Sunday.
    expect(datesAfter(dates("2026-10-05", "2026-10-18"))).toEqual(
      dates("2026-10-19", "2026-11-01")
    );
    // Wednesday to Tuesday.
    expect(datesAfter(dates("2026-10-07", "2026-10-20"))).toEqual(
      dates("2026-10-21", "2026-11-03")
    );
  });

  it("stays on the weekday over ten sprints", () => {
    let at = dates("2027-01-04", "2027-01-18");
    for (let i = 1; i < 10; i++) at = datesAfter(at, { cycleDays: 14 })!;
    // The app used to start the tenth on Wednesday the 19th.
    expect(at).toEqual(dates("2027-05-10", "2027-05-24"));
  });

  it("takes the cadence's length when it changed, and the team's own week", () => {
    expect(datesAfter(dates("2026-10-05", "2026-10-16"), { cycleDays: 7 })).toEqual(
      dates("2026-10-19", "2026-10-23")
    );
    const sundays = { workingDays: [0, 1, 2, 3, 4], holidays: [] };
    expect(datesAfter(dates("2026-10-04", "2026-10-15"), { calendar: sundays })).toEqual(
      dates("2026-10-18", "2026-10-29")
    );
    // A bank holiday doesn't move the team's Mondays.
    const holiday = { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-10-19"] };
    expect(startAfter(dates("2026-10-05", "2026-10-16"), holiday)).toBe("2026-10-19");
    expect(datesAfter(dates("", ""))).toBeNull();
  });

  it("suggests them after the latest sprint", () => {
    expect(nextSprintDates(finished([7, 15], [7, 15]), DEFAULT_CADENCE, "2026-10-01")).toEqual({
      start: day(14),
      lengthDays: 7,
    });
    expect(nextSprintDates([], DEFAULT_CADENCE, "2026-10-01")).toEqual({
      start: "2026-10-01",
      lengthDays: 14,
    });
  });
});

describe("the days between sprints", () => {
  const run = (...spans: [start: string, end: string][]): Sprint[] =>
    spans.map(([startDate, endDate], i) => ({
      id: `s${i}`,
      name: `Sprint ${i}`,
      startDate,
      endDate,
      pointsPlanned: 0,
      status: "completed",
    }));

  it("are three weeks for three-week sprints, whatever day they end on", () => {
    expect(
      sprintCycleDays(
        run(
          ["2026-08-03", "2026-08-21"],
          ["2026-08-24", "2026-09-11"],
          ["2026-09-14", "2026-10-02"]
        )
      )
    ).toBe(21);
    // Ending on a Thursday, followed on the Monday.
    expect(
      sprintCycleDays(
        run(
          ["2026-08-03", "2026-08-13"],
          ["2026-08-17", "2026-08-27"],
          ["2026-08-31", "2026-09-10"]
        )
      )
    ).toBe(14);
  });

  it("read the app's old 15-day spacing as two weeks", () => {
    expect(
      sprintCycleDays(
        run(
          ["2026-08-03", "2026-08-17"],
          ["2026-08-18", "2026-09-01"],
          ["2026-09-02", "2026-09-16"]
        )
      )
    ).toBe(14);
  });

  it("don't count a long break, or another team's sprints, as the length", () => {
    expect(
      sprintCycleDays(
        run(
          ["2026-06-01", "2026-06-12"],
          ["2026-07-06", "2026-07-17"],
          ["2026-09-07", "2026-09-18"]
        )
      )
    ).toBe(14);
    expect(
      sprintCycleDays(
        run(
          ["2026-08-03", "2026-08-14"],
          ["2026-08-10", "2026-08-21"],
          ["2026-08-17", "2026-08-28"],
          ["2026-08-24", "2026-09-04"]
        )
      )
    ).toBe(14);
  });

  it("need three dated sprints", () => {
    expect(
      sprintCycleDays(run(["2026-08-03", "2026-08-21"], ["2026-08-24", "2026-09-11"]))
    ).toBeNull();
    expect(sprintCycleDays(undated(10, 10, 10))).toBeNull();
  });
});

describe("points at one length", () => {
  it("puts sprints of other lengths on the plan's", () => {
    // 30, 30 and 15 points in two weeks, two weeks and one, for a two-week plan.
    const sprints = [
      { points: 30, days: 10 },
      { points: 30, days: 10 },
      { points: 15, days: 5 },
    ];
    // Each keeps its own working days as its weight: the short one counts half.
    expect(pointsAtLength(sprints, 10)).toEqual({
      points: [30, 30, 30],
      weights: [10, 10, 5],
      at: { days: 10, shortest: 5, longest: 10 },
    });
    // The same history for one-week sprints.
    expect(pointsAtLength(sprints, 5).points).toEqual([15, 15, 15]);
  });

  it("never rounds each sample before drawing sprints at the new length", () => {
    const { points } = pointsAtLength(
      [
        { points: 0.1, days: 10 },
        { points: 0.25, days: 10 },
        { points: 14, days: 3 },
      ],
      5
    );
    expect(points.slice(0, 2)).toEqual([0.05, 0.125]);
    expect(points[2]).toBeCloseTo(70 / 3, 10);
    expect(pointsAtLength([{ points: 1, days: 0 }], 5)).toEqual({ points: [1], at: null });
  });

  it("leaves them alone when they are alike, or one has no dates", () => {
    const holiday = [
      { points: 28, days: 9 },
      { points: 30, days: 10 },
    ];
    expect(pointsAtLength(holiday, 10)).toEqual({ points: [28, 30], at: null });
    const noDates = [
      { points: 15, days: 5 },
      { points: 30, days: null },
    ];
    expect(pointsAtLength(noDates, 10)).toEqual({ points: [15, 30], at: null });
    expect(pointsAtLength([], 10)).toEqual({ points: [], at: null });
  });
});

/** Finished Monday-to-Friday sprints from Monday 28 September 2026, `weeks` long each. */
function team(...sprints: [weeks: number, points: number][]): Sprint[] {
  let at = Date.UTC(2026, 8, 28);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return sprints.map(([weeks, points], i) => {
    const start = at;
    at += weeks * 7 * 86_400_000;
    return {
      id: `t${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: iso(start),
      endDate: iso(at - 3 * 86_400_000),
      pointsPlanned: points,
      pointsCompleted: points,
      status: "completed",
    } as Sprint;
  });
}

describe("one sprint of another length", () => {
  const CHRISTMAS = "2026-12-26";
  // Six two-week sprints up to 18 December, then the week before Christmas.
  const oneOff = team([2, 30], [2, 31], [2, 29], [2, 30], [2, 32], [2, 28], [1, 15]);

  it("doesn't set the length of the one after it", () => {
    // It was dated 28 December to 1 January and forecast at 15 (14 to 16).
    expect(nextSprintDates(oneOff, DEFAULT_CADENCE, CHRISTMAS)).toEqual({
      start: "2026-12-28",
      lengthDays: 11,
    });
    expect(forecastNextSprint(oneOff, DEFAULT_CADENCE, CHRISTMAS)).toMatchObject({
      points: 30,
      low80: 27.6,
      high80: 32.4,
    });
  });

  it("nor when it was longer", () => {
    const long = team([2, 30], [2, 29], [2, 30], [2, 31], [3, 45]);
    expect(teamCycleDays(long, DEFAULT_CADENCE, "2026-12-14")).toBe(14);
  });

  it("two in a row do: the team has moved to that length", () => {
    const moved = team([2, 30], [2, 31], [2, 29], [2, 30], [1, 15], [1, 14]);
    expect(teamCycleDays(moved, DEFAULT_CADENCE, "2026-12-07")).toBe(7);
    expect(forecastNextSprint(moved, DEFAULT_CADENCE, "2026-12-07")!.points).toBeCloseTo(14.8, 1);
  });

  it("gives way to a length the team picked, two weeks included", () => {
    const week = { ...DEFAULT_CADENCE, sprintLengthDays: 7 };
    expect(teamCycleDays(oneOff, week, CHRISTMAS)).toBe(7);
    // Two weeks is also what an untouched cadence holds: it counts once picked.
    const weekly = team([1, 15], [1, 15], [1, 15]);
    expect(teamCycleDays(weekly, DEFAULT_CADENCE, "2026-10-19")).toBe(7);
    expect(teamCycleDays(weekly, { ...DEFAULT_CADENCE, sprintLengthSet: true }, "2026-10-19")).toBe(
      14
    );
  });

  it("falls back to the cadence's sprint when two sprints are all there is, and they differ", () => {
    expect(teamCycleDays(team([2, 30], [1, 15]), DEFAULT_CADENCE, "2026-10-19")).toBe(14);
  });
});

describe("the range after a change of length", () => {
  it("puts the older sprints on the new length too", () => {
    // Three two-week sprints, then three of a week. "Between 1 and 30" before.
    const n = nextSprint(team([2, 31], [2, 28], [2, 32], [1, 15], [1, 16], [1, 14]), {
      next: { startDate: "2026-11-30", endDate: "2026-12-04" },
    })!;
    expect(n).toMatchObject({ points: 15, byLength: null, low80: 13.4, high80: 16.6 });
  });
});

describe("a planned sprint that never ran", () => {
  const steady = team([2, 30], [2, 31], [2, 29], [2, 30]); // to 20 November
  const hardening = {
    id: "h",
    name: "Hardening sprint",
    startDate: "2026-08-10",
    endDate: "2026-08-14",
    pointsPlanned: 0,
    status: "planned",
  } as Sprint;

  it("isn't the next sprint for good", () => {
    const coming = comingSprint([...steady, hardening], DEFAULT_CADENCE, "2026-11-22");
    expect(coming).toEqual({ startDate: "2026-11-23", endDate: "2026-12-04" });
    // One that has begun and waits for its Start button still is.
    const late = { ...hardening, startDate: "2026-11-23", endDate: "2026-11-27" };
    expect(comingSprint([...steady, late], DEFAULT_CADENCE, "2026-11-25").sprint?.id).toBe("h");
  });
});

describe("a sprint set up late", () => {
  const [last] = team([2, 30]); // Monday 28 September to Friday 9 October
  const at = (today: string) => sprintAfter(last, [last], DEFAULT_CADENCE, today);

  it("still starts on the team's weekday, the one nearest today", () => {
    expect(at("2026-10-05")).toEqual({ startDate: "2026-10-12", endDate: "2026-10-23" });
    expect(at("2026-10-13")).toEqual({ startDate: "2026-10-12", endDate: "2026-10-23" });
    // Friday: next Monday is nearer. A month's break: this week's Monday.
    expect(at("2026-10-16")).toEqual({ startDate: "2026-10-19", endDate: "2026-10-30" });
    expect(at("2026-11-10")).toEqual({ startDate: "2026-11-09", endDate: "2026-11-20" });
  });
});

describe("a team whose sprints leave a day out, or stopped early once", () => {
  type Row = [start: string, end: string, points: number];
  const ran = (...rows: Row[]): Sprint[] =>
    rows.map(([startDate, endDate, points], i) => ({
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate,
      endDate,
      pointsPlanned: points,
      pointsCompleted: points,
      status: "completed",
    }));
  const after = (sprints: Sprint[], today: string, cadence = DEFAULT_CADENCE) =>
    sprintAfter(sprints[sprints.length - 1], sprints, cadence, today);
  const dates = (startDate: string, endDate: string) => ({ startDate, endDate });

  // One-week sprints, Monday to Thursday, 26 October to 3 December 2026.
  const thursdays = ran(
    ["2026-10-26", "2026-10-29", 15],
    ["2026-11-02", "2026-11-05", 14],
    ["2026-11-09", "2026-11-12", 16],
    ["2026-11-16", "2026-11-19", 15],
    ["2026-11-23", "2026-11-26", 16],
    ["2026-11-30", "2026-12-03", 14]
  );

  it("starts again on its Monday, not on the Friday it doesn't work", () => {
    // It gave Friday 4 to Thursday 10 December, and Home 19 points for its 5 days.
    expect(after(thursdays, "2026-12-04")).toEqual(dates("2026-12-07", "2026-12-10"));
    const f = forecastNextSprint(thursdays, DEFAULT_CADENCE, "2026-12-04")!;
    expect(f).toMatchObject({ points: 15, byLength: null });
    expect(rangeText(f)).toBe("between 14 and 17 about 4 times in 5");
    // Two weeks, Monday to Thursday, also when it is set up on the Monday.
    const fortnights = ran(
      ["2026-08-03", "2026-08-13", 30],
      ["2026-08-17", "2026-08-27", 31],
      ["2026-08-31", "2026-09-10", 29]
    );
    for (const today of ["2026-09-11", "2026-09-14"]) {
      expect(after(fortnights, today)).toEqual(dates("2026-09-14", "2026-09-24"));
    }
    // Sunday to Thursday, by a team that never said so.
    const sundays = ran(
      ["2026-11-15", "2026-11-19", 15],
      ["2026-11-22", "2026-11-26", 15],
      ["2026-11-29", "2026-12-03", 15]
    );
    expect(after(sundays, "2026-12-04")).toEqual(dates("2026-12-06", "2026-12-10"));
  });

  it("goes back to the team's weekday and its Friday after one that stopped early", () => {
    const mondays: Row[] = [
      ["2026-11-09", "2026-11-20", 30],
      ["2026-11-23", "2026-12-04", 30],
      ["2026-12-07", "2026-12-18", 30],
    ];
    // Stopped on the Wednesday: the Thursday after it to a Wednesday, for good.
    const early = ran(...mondays, ["2026-12-21", "2026-12-23", 9]);
    expect(after(early, "2026-12-23")).toEqual(dates("2026-12-28", "2027-01-08"));
    // Closed on a Tuesday, two days over.
    const over = ran(...mondays.slice(0, 2), ["2026-12-07", "2026-12-22", 30]);
    expect(after(over, "2026-12-22")).toEqual(dates("2026-12-28", "2027-01-08"));
    // Monday to Sunday, and the last one to its Friday: to a Sunday again.
    const sundays = ran(
      ["2026-11-09", "2026-11-22", 30],
      ["2026-11-23", "2026-12-06", 30],
      ["2026-12-07", "2026-12-18", 30]
    );
    expect(after(sundays, "2026-12-18")).toEqual(dates("2026-12-21", "2027-01-03"));
    // With only one other sprint to go by, still the longer of the two.
    const two = ran(mondays[2], ["2026-12-21", "2026-12-23", 9]);
    expect(after(two, "2026-12-23")!.startDate).toBe("2026-12-28");
    expect(new Date(after(two, "2026-12-23")!.endDate).getUTCDay()).toBe(5);
  });

  it("follows a team that moves to another weekday at once", () => {
    const moved = ran(
      ["2026-11-02", "2026-11-13", 30],
      ["2026-11-16", "2026-11-27", 30],
      ["2026-12-03", "2026-12-16", 30]
    );
    expect(after(moved, "2026-12-16")).toEqual(dates("2026-12-17", "2026-12-30"));
    // Monday to Thursday, then twice Tuesday to Friday: the Tuesday it is.
    const later = ran(
      ["2026-10-26", "2026-10-29", 15],
      ["2026-11-02", "2026-11-05", 15],
      ["2026-11-09", "2026-11-12", 15],
      ["2026-11-17", "2026-11-20", 15],
      ["2026-11-24", "2026-11-27", 15]
    );
    expect(after(later, "2026-11-27")).toEqual(dates("2026-12-01", "2026-12-04"));
    // Once could be an exception: Monday, as before.
    expect(after(later.slice(0, 4), "2026-11-20")!.startDate).toBe("2026-11-23");
  });

  it("follows straight on after sprints that aren't whole weeks", () => {
    // Eleven days each. Thursday 15 to Sunday 25 October, after one that began on
    // a Monday: waiting for its own weekday would leave Monday to Wednesday out.
    const two = ran(["2026-09-21", "2026-10-01", 20], ["2026-10-15", "2026-10-25", 20]);
    expect(after(two, "2026-10-22")).toEqual(dates("2026-10-26", "2026-11-05"));
    // Eight in a row, from Monday 3 August on: the last one began on a Monday
    // again, and two of eight are no rule. Friday follows its Thursday.
    const iso = (days: number) => new Date(Date.UTC(2026, 7, 3 + days)).toISOString().slice(0, 10);
    const eight = Array.from({ length: 8 }, (_, i): Row => [iso(11 * i), iso(11 * i + 10), 20]);
    expect(after(ran(...eight), "2026-10-28")).toEqual(dates("2026-10-30", "2026-11-09"));
  });

  it("goes by the sprint itself when there is no other", () => {
    expect(after(ran(["2026-11-30", "2026-12-03", 10]), "2026-12-04")!.startDate).toBe(
      "2026-12-07"
    );
    // A first sprint that began on a Wednesday: Monday follows its Friday, not the next Wednesday.
    expect(after(ran(["2026-12-02", "2026-12-11", 10]), "2026-12-11")!.startDate).toBe(
      "2026-12-14"
    );
  });

  describe("and the team's holidays", () => {
    const off = (from: string, to: string) => {
      const holidays: string[] = [];
      for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
        holidays.push(new Date(t).toISOString().slice(0, 10));
      }
      return { ...DEFAULT_CADENCE, holidays };
    };
    const mondays: Row[] = [
      ["2026-10-26", "2026-11-06", 30],
      ["2026-11-09", "2026-11-20", 29],
      ["2026-11-23", "2026-12-04", 31],
      ["2026-12-07", "2026-12-18", 30],
    ];
    const january = dates("2027-01-04", "2027-01-15");

    it("waits for the week the team is back", () => {
      // It gave 21 December to 1 January, with no working day in it, and 3 points.
      const cadence = off("2026-12-21", "2027-01-01");
      const team = ran(...mondays);
      expect(after(team, "2026-12-18", cadence)).toEqual(january);
      expect(forecastNextSprint(team, cadence, "2026-12-18")).toMatchObject({ points: 30 });
      expect(nextSprintDates(team, cadence, "2026-12-18")).toEqual({
        start: "2027-01-04",
        lengthDays: 11,
      });
    });

    it("also after a short sprint before the break, whatever day it is", () => {
      // Thursday 24 December, a day off, to Wednesday 6 January; in January, Thursday the 7th.
      const cadence = off("2026-12-24", "2027-01-01");
      const team = ran(...mondays, ["2026-12-21", "2026-12-23", 9]);
      for (const today of ["2026-12-23", "2026-12-30", "2027-01-04"]) {
        expect(after(team, today, cadence)).toEqual(january);
      }
      // 70 points in the 23 working days of the last three, over 10 days.
      expect(forecastNextSprint(team, cadence, "2026-12-23")!.points).toBeCloseTo(30.4, 1);
    });

    it("keeps the dates of a week with some of it off", () => {
      // Good Friday and Easter Monday 2027: Monday stays the first day.
      const easter = { ...DEFAULT_CADENCE, holidays: ["2027-03-26", "2027-03-29"] };
      const team = ran(
        ["2027-02-15", "2027-02-26", 30],
        ["2027-03-01", "2027-03-12", 30],
        ["2027-03-15", "2027-03-25", 27]
      );
      expect(after(team, "2027-03-25", easter)).toEqual(dates("2027-03-29", "2027-04-09"));
    });

    it("counts nothing for a sprint the team dated over its own break", () => {
      const cadence = off("2026-12-21", "2027-01-01");
      const planned = { ...ran(["2026-12-21", "2027-01-01", 0])[0], id: "p", status: "planned" };
      const f = forecastNextSprint([...ran(...mondays), planned as Sprint], cadence, "2026-12-18")!;
      expect(f).toMatchObject({ points: 0, low80: 0, high80: 0 });
      expect(byLengthText(f)).toBe("no working day in it, as the team is off");
    });

    it("gives up looking after half a year without a working day", () => {
      const cadence = off("2026-12-19", "2027-12-31");
      expect(after(ran(...mondays), "2026-12-18", cadence)!.startDate).toBe("2027-06-21");
    });
  });
});

describe("points to compare sprints by", () => {
  it("are per working day once the lengths differ, so a steady team stays steady", () => {
    const moved = team([2, 30], [2, 31], [1, 15], [1, 16]);
    expect(comparablePoints(moved, moved)).toEqual({ values: [3, 3.1, 3, 3.2], perDay: true });
    const alike = team([2, 30], [2, 31]);
    expect(comparablePoints(alike, alike)).toEqual({ values: [30, 31], perDay: false });
    expect(comparablePoints(undated(30, 15), [])).toEqual({ values: [30, 15], perDay: false });
    expect(comparablePoints([], [])).toEqual({ values: [], perDay: false });
  });
});
