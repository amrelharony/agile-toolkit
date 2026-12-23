import { describe, expect, it } from "vitest";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import {
  byLengthText,
  datesAfter,
  nextSprint,
  nextSprintDates,
  pointsAtLength,
  rangeText,
  sprintCycleDays,
  startAfter,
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
    expect(nextSprint(undated(0, 40, 0, 2))!.low80).toBe(0);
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
    expect(nextSprintDates(finished([14, 30], [7, 15]), DEFAULT_CADENCE, "2026-10-01")).toEqual({
      start: day(21),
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
    expect(pointsAtLength(sprints, 10)).toEqual({
      points: [30, 30, 30],
      at: { days: 10, shortest: 5, longest: 10 },
    });
    // The same history for one-week sprints.
    expect(pointsAtLength(sprints, 5).points).toEqual([15, 15, 15]);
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
