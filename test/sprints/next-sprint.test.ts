import { describe, expect, it } from "vitest";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { byLengthText, nextSprint, nextSprintDates, rangeText } from "@/lib/sprints/next-sprint";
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

describe("nextSprintDates", () => {
  it("starts the day after the latest sprint, with its length", () => {
    expect(nextSprintDates(finished([14, 30], [7, 15]), 14, "2026-10-01")).toEqual({
      start: day(22),
      lengthDays: 7,
    });
  });
});
