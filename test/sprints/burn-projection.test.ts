import { describe, expect, it } from "vitest";
import type { Sprint, SprintSeries, Story } from "@/lib/stores/workspace-types";
import { noDay } from "@/app/(tools)/burndown/markdown";
import { burndownTiles } from "@/app/(tools)/burndown/tiles";
import { burnupTiles } from "@/app/(tools)/burnup/tiles";
import { burnSeries, burnStatus, trendPoints } from "@/lib/sprints/burn";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { averageVelocity, completedSprints, hubTiles } from "@/lib/sprints/hub-view";
import { noProjectionYet, projectFinish, sprintStatus, stalledFor } from "@/lib/sprints/metrics";
import { sprintRisk } from "@/lib/sprints/risk";
import { finishDayFor } from "@/lib/sprints/series";
import { countWorkingDays, isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { burnAnalysis, forecastText, paceSentence } from "@/app/(tools)/burndown/analysis";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/burndown";
import "@/lib/actions/tools/burnup";

/**
 * A finish day is where the pace so far leads from today, never a place on
 * a line that has already been passed. Read on Thursday 17 December, a
 * sprint with 3 of 40 points left and nothing finished for six working
 * days was told "at this pace it finishes on day 9, inside the sprint":
 * yesterday.
 */

const SPRINT: Sprint = {
  id: "s",
  name: "Sprint 9",
  startDate: "2026-12-07", // Monday
  endDate: "2026-12-18", // Friday
  pointsPlanned: 40,
  status: "active",
};

/** One reading at the end of each working day from the Monday, as calendar days. */
function log(values: number[], key: "remaining" | "completed"): SprintSeries {
  const days = values.map((v, i) => ({ day: i + 2 * Math.floor(i / 5), [key]: v }));
  return { id: "s", days } as SprintSeries;
}

function read(values: number[], key: "remaining" | "completed" = "remaining") {
  const series = log(values, key);
  const day = series.days?.[values.length - 1]?.day ?? 0;
  const today = `2026-12-${String(7 + day).padStart(2, "0")}`;
  const burn = burnSeries({
    sprint: SPRINT,
    series,
    stories: [],
    calendar: DEFAULT_CALENDAR,
    today,
  });
  return { burn, status: burnStatus(burn, SPRINT), series, today };
}

const STALLED = [40, 4, 3, 3, 3, 3, 3, 3, 3];
const STALLED_HIGHER = [40, 20, 8, 7, 7, 7, 7, 7, 7];

describe("projectFinish", () => {
  it("carries the pace on from the latest reading", () => {
    // A straight burn reads as it always did.
    expect(projectFinish([40, 36, 32, 28])).toBe(10);
    expect(projectFinish([0, 5, 10], { target: 30 })).toBe(6);
  });

  it("never names a day that has passed while points are left", () => {
    // The fitted line met 0 on day 2.9; one point was still open on day 3.
    expect(projectFinish([100, 60, 20, 1])).toBe(3.1);
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i++) {
      const values = [30 + Math.floor(next() * 40)];
      const n = 2 + Math.floor(next() * 9);
      while (values.length < n) {
        const burned = next() < 0.4 ? 0 : Math.floor(next() * 14);
        values.push(Math.max(1, values[values.length - 1] - burned));
      }
      const day = projectFinish(values);
      if (day !== null) expect(day, JSON.stringify(values)).toBeGreaterThan(values.length - 1);
    }
  });

  it("names none once nothing has moved for three days and half the time so far", () => {
    expect(stalledFor(STALLED)).toBe(6);
    expect(projectFinish(STALLED)).toBeNull();
    expect(projectFinish(STALLED_HIGHER)).toBeNull();
    // The same sprint as points done, against its scope.
    expect(projectFinish([0, 36, 37, 37, 37, 37, 37, 37, 37], { target: 40 })).toBeNull();
    // Two quiet days, or three in a longer run, are a pause and not a stall.
    expect(stalledFor([40, 30, 20, 20, 20])).toBeNull();
    expect(stalledFor([40, 36, 32, 28, 24, 20, 20, 20, 20])).toBeNull();
    // Never moved is "no trend", and all done is done.
    expect(stalledFor([40, 40, 40, 40, 40])).toBeNull();
    expect(stalledFor([40, 0, 0, 0, 0])).toBeNull();
  });

  it("waits for as many days as any other forecast takes", () => {
    const at = (values: number[]) => values.map((y, x) => ({ x, y }));
    expect(noProjectionYet(at([40, 32]))).toMatchObject({ why: "early", days: 2 });
    expect(noProjectionYet(at([40, 32, 30]))).toMatchObject({ why: "early", days: 1 });
    expect(noProjectionYet(at([40, 32, 30, 25]))).toBeNull();
    // A weekend's readings are one working day, not three.
    expect(
      noProjectionYet([
        { x: 0, y: 40 },
        { x: 1, y: 32 },
        { x: 1, y: 32 },
        { x: 1, y: 32 },
      ])
    ).toMatchObject({ why: "early", days: 2 });
  });
});

describe.each([
  ["3 points left, nothing finished for six working days", STALLED, 6, 3],
  ["7 points left, nothing finished for five", STALLED_HIGHER, 5, 7],
])("a stalled sprint: %s", (_name, values, days, left) => {
  const { burn, status, series } = read(values);

  it("gives no finish day and says how long nothing has been finished", () => {
    expect(status.projectedFinishDay).toBeNull();
    expect(status.willFinishOnTime).toBeNull();
    expect(status.verdict).toContain(
      `; nothing has been finished for ${days} working days, so there's no pace to project from.`
    );
    expect(status.verdict).not.toMatch(/finishes/);
  });

  it("says so on both charts' tiles, in the export and on the hub", () => {
    for (const tiles of [
      burndownTiles(SPRINT, burn, status),
      burnupTiles(SPRINT, burn, status),
      hubTiles(
        SPRINT,
        sprintStatus(SPRINT, series, { calendar: DEFAULT_CALENDAR }),
        averageVelocity(completedSprints([]))
      ),
    ]) {
      expect(tiles.find((t) => t.id === "finish" || t.id === "meet")).toMatchObject({
        value: "Stalled",
        hint: `Nothing finished for ${days} working days`,
        tone: "warning",
      });
    }
    expect(noDay(burn, status)).toBe(`Stalled (nothing finished for ${days} working days)`);
  });

  it("puts the goal at risk, though the points left are under the ideal line", () => {
    const risk = sprintRisk({
      sprint: SPRINT,
      burn,
      status,
      blockedStories: 0,
      impediments: { open: 0, severe: 0, critical: 0, escalated: 0, overdue: 0 },
    });
    expect(risk.level).toBe("at_risk");
    expect(risk.reasons[0].text).toBe(
      `Nothing has been finished for ${days} working days, with ${left} points still to do.`
    );
  });
});

describe("the first days of a sprint", () => {
  it("names no finish day from one or two days' burn", () => {
    // Read "finishes on day 5, inside the sprint".
    const { burn, status } = read([36, 32]);
    expect(status.projectedFinishDay).toBeNull();
    expect(status.verdict).toMatch(/too early to project a finish \(1 more working day to go\)/);
    expect(burndownTiles(SPRINT, burn, status).find((t) => t.id === "finish")).toMatchObject({
      value: "Too early to say",
      hint: "Needs 1 more working day",
      empty: true,
    });
    // The pace against the ideal line is a fact, and is still there.
    expect(status.gapLabel).toBe("Ahead by 3.6 points");
  });

  it("names one from the third evening on", () => {
    const { status } = read([32, 30, 25]);
    expect(status.noProjection).toBeNull();
    // 25 left after three days at about 5 a working day: Thursday the 17th.
    expect(status.verdict).toMatch(/at this pace it finishes on day 10, inside the sprint\.$/);
  });

  it("tells an agent it is too early, not that the sprint will miss", async () => {
    const compute = (id: string, params: object) =>
      registry
        .get(id)!
        .handler(
          { startDate: "2026-12-07", endDate: "2026-12-18", ...params },
          { userId: "u", source: "agent", squadProfileIds: [] }
        );
    // Ahead of plan on the second evening; it answered `willFinishOnTime: false`.
    expect(
      await compute("tool.burndown.compute", { totalPoints: 40, remaining: [36, 32] })
    ).toMatchObject({
      onTrack: true,
      projectedCompletionDay: null,
      willFinishOnTime: null,
      noProjection: { why: "early", days: 1 },
    });
    expect(
      await compute("tool.burnup.compute", { scope: [40, 40], completed: [4, 8] })
    ).toMatchObject({
      forecastDoneDay: null,
      willMeetOnTime: null,
      noProjection: { why: "early", days: 1 },
    });
    // With enough days it answers either way.
    const late = await compute("tool.burndown.compute", {
      totalPoints: 40,
      remaining: [39, 38, 37, 36],
    });
    expect(late).toMatchObject({ willFinishOnTime: false, noProjection: null });
  });
});

/**
 * Ten 4-point stories, one finished every working day and the last on the
 * last day: the plan, kept. The weekend and today's unfinished hours were
 * read as days without progress, so every morning of it said the sprint
 * would be late, and the goal check said "At risk".
 */
describe("a team that finishes the same amount every working day", () => {
  const WORKDAYS = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
  const iso = (day: number) => `2026-12-${String(7 + day).padStart(2, "0")}`;
  const NO_IMPEDIMENTS = { open: 0, severe: 0, critical: 0, escalated: 0, overdue: 0 };

  function board(now: number, evening: boolean): Story[] {
    return WORKDAYS.map((day, i) => {
      const done = day < now || (evening && day === now);
      return {
        id: `st${i}`,
        title: `Story ${i}`,
        points: 4,
        sprintId: "s",
        status: done ? "done" : "todo",
        ...(done ? { doneAt: new Date(2026, 11, 7 + day, 16).toISOString() } : {}),
      } as Story;
    });
  }

  function readBoard(sprint: Sprint, now: number, evening: boolean) {
    const today = iso(now);
    const burn = burnSeries({
      sprint,
      series: undefined,
      stories: board(now, evening),
      calendar: DEFAULT_CALENDAR,
      today,
    });
    const status = burnStatus(burn, sprint);
    const risk = sprintRisk({
      sprint,
      burn,
      status,
      blockedStories: 0,
      impediments: NO_IMPEDIMENTS,
    });
    return { status, risk };
  }

  const DAYS = [3, 4, 7, 8, 9, 10, 11];

  it.each(DAYS)("is told on day %i that it finishes on the last day", (now) => {
    for (const evening of [false, true]) {
      if (evening && now === 11) continue; // all done by then
      const { status, risk } = readBoard(SPRINT, now, evening);
      expect(status.projectedFinishDay, evening ? "evening" : "morning").toBe(11);
      expect(status.projectedMeetDay).toBe(11);
      expect(status.willFinishOnTime).toBe(true);
      expect(risk.level).not.toBe("at_risk");
    }
  });

  it("is told the same when the sprint runs to the Monday after", () => {
    // The last work is done on Friday the 18th, day 11 of 14. On the ideal
    // line, this read "finishes on day 17, 3 days late".
    const sprint = { ...SPRINT, endDate: "2026-12-21" };
    for (const now of DAYS) {
      const { status } = readBoard(sprint, now, false);
      expect(status.projectedFinishDay, `day ${now}`).toBe(11);
      expect(status.gapLabel, `day ${now}`).toBe("On the ideal line");
    }
  });

  it("reads the typed log the same way: the number each day ends with", () => {
    const { status } = read([36, 32, 28, 24, 20, 16]);
    expect(status.projectedFinishDay).toBe(11);
    expect(status.willFinishOnTime).toBe(true);
  });

  it("isn't moved by a first day that nobody logged", () => {
    // 60 points over three weeks, logged from Tuesday on. Day 0 stood in the
    // pace as a day without progress, and Tuesday's as a big one: "day 17" on
    // Wednesday and Thursday.
    const sprint = { ...SPRINT, endDate: "2026-12-27", pointsPlanned: 60 };
    for (const now of [2, 3, 4]) {
      const days = Array.from({ length: now }, (_, i) => ({ day: i + 1, remaining: 52 - 4 * i }));
      const series: SprintSeries = { id: "s", days };
      const burn = burnSeries({
        sprint,
        series,
        stories: [],
        calendar: DEFAULT_CALENDAR,
        today: iso(now),
      });
      expect(burnStatus(burn, sprint).projectedFinishDay, `day ${now}`).toBe(18);
      expect(
        sprintStatus(sprint, series, { calendar: DEFAULT_CALENDAR }).projectedFinishDay,
        `day ${now}`
      ).toBe(18);
    }
  });

  it("a day's work done today leaves the finish where it was, and more brings it closer", () => {
    const week = [40, 36, 32, 28].map((y, x) => ({ x, y }));
    expect(projectFinish(week, { from: { x: 3, y: 28 } })).toBe(10);
    expect(projectFinish(week, { from: { x: 3, y: 24 } })).toBe(10);
    expect(projectFinish(week, { from: { x: 3, y: 26 } })).toBe(10);
    expect(projectFinish(week, { from: { x: 3, y: 16 } })).toBe(8);
  });

  it("one working day over is a watch, not at risk", () => {
    // 4 points more than the plan holds: the Monday after.
    const over = readBoard(SPRINT, 8, false);
    expect(over.risk.level).not.toBe("at_risk");
    const more = [...board(8, false), { ...board(8, false)[9], id: "extra" }] as Story[];
    const muchMore = [...more, { ...more[9], id: "extra-2" }, { ...more[9], id: "extra-3" }];
    const levelOf = (stories: Story[]) => {
      const burn = burnSeries({
        sprint: SPRINT,
        series: undefined,
        stories,
        calendar: DEFAULT_CALENDAR,
        today: iso(8),
      });
      const status = burnStatus(burn, SPRINT);
      const risk = sprintRisk({
        sprint: SPRINT,
        burn,
        status,
        blockedStories: 0,
        impediments: NO_IMPEDIMENTS,
      });
      return [status.projectedFinishDay, risk.reasons.find((r) => r.id === "finish-late")?.level];
    };
    expect(levelOf(more)).toEqual([14, "watch"]);
    expect(levelOf(muchMore)).toEqual([16, "at_risk"]);
  });
});

const NO_IMPEDIMENTS = { open: 0, severe: 0, critical: 0, escalated: 0, overdue: 0 };
const goalCheck = (sprint: Sprint, burn: ReturnType<typeof burnSeries>) =>
  sprintRisk({
    sprint,
    burn,
    status: burnStatus(burn, sprint),
    blockedStories: 0,
    impediments: NO_IMPEDIMENTS,
  });

/**
 * The plan is where a log starts only while the log agrees with it. Points
 * that came in before the first evening made that day one on which the work
 * grew: "day 24, 11 days late" on Thursday for a team that is done on day 16.
 */
describe("a log that starts above the commitment", () => {
  const WORKDAYS = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
  function evening(
    planned: number,
    now: number,
    values: number[],
    firstDay: object = {},
    key: "remaining" | "completed" = "remaining"
  ) {
    const sprint = { ...SPRINT, endDate: "2026-12-20", pointsPlanned: planned };
    const series = log(values.slice(0, WORKDAYS.indexOf(now) + 1), key);
    series.days = series.days?.map((d) => (d.day === 0 ? { ...d, ...firstDay } : d));
    const burn = burnSeries({
      sprint,
      series,
      stories: [],
      calendar: DEFAULT_CALENDAR,
      today: `2026-12-${String(7 + now).padStart(2, "0")}`,
    });
    const status = burnStatus(burn, sprint);
    const hub = sprintStatus(sprint, series, { calendar: DEFAULT_CALENDAR });
    return {
      status,
      days: [status.projectedFinishDay, status.projectedMeetDay, hub.projectedFinishDay],
      risk: goalCheck(sprint, burn),
    };
  }
  const from = (first: number) => Array.from({ length: 10 }, (_, i) => first - 4 * i);

  it.each([3, 4, 7, 8, 9])(
    "ends where 4 points a day lead, on every page: evening of day %i",
    (now) => {
      expect(evening(40, now, from(45)).days).toEqual([16, 16, 16]);
      // "Scope changed" ticked that evening: Burndown adds the rise to the scope.
      const ticked = { scope: 45, scopeChange: true };
      expect(evening(40, now, from(45), ticked).days).toEqual([16, 16, 16]);
    }
  );

  it("still counts a first day the log does tell about", () => {
    // Nothing finished on it: as many left as planned, or 0 done of Burnup's 48.
    expect(evening(40, 3, from(40)).days).toEqual([16, 16, 16]);
    expect(evening(40, 4, from(40)).days).toEqual([15, 15, 15]);
    const done = [0, 4, 8, 12];
    expect(evening(40, 3, done, { scope: 48 }, "completed").days).toEqual([21, 21, 21]);
    // 44 left of Burnup's 48: 4 done, so three days are read by Wednesday.
    expect(evening(40, 2, from(44), { scope: 48 }).days).toEqual([15, 15, 15]);
  });

  it("with no commitment recorded, doesn't say that nothing has been finished", () => {
    // Its points done read 0 whatever was finished, as there is no scope to
    // take the points left from.
    for (const now of [3, 7]) {
      const { status, risk } = evening(0, now, from(36));
      expect(status.verdict).toMatch(/; at this pace it finishes on day 11, inside the sprint\.$/);
      expect(risk).toMatchObject({ level: "none", reasons: [] });
    }
    const stopped = evening(0, 8, [36, 28, 20, 20, 20, 20, 20]);
    expect(stopped.status.noProjection).toMatchObject({ why: "stalled", days: 4 });
    expect(stopped.risk.reasons.map((r) => r.text)).toEqual([
      "Nothing has been finished for 4 working days, with 20 points still to do.",
    ]);
    // Points left that never moved still say so.
    const still = evening(0, 7, [36, 36, 36, 36, 36, 36]);
    expect(still.status.noProjection).toMatchObject({ why: "unstarted" });
    expect(still.risk.reasons.map((r) => r.text)).toEqual(["Nothing is done yet on day 7 of 13."]);
  });

  it.each([3, 4, 7, 8, 9])("a 0 typed on Burnup is nothing done: evening of day %i", (now) => {
    // 45 left and 0 done on the first evening, then 4 a day in both columns. On
    // day 3 Burnup said "day 11, inside the sprint": the 0 was read as 5 undone.
    const sprint = { ...SPRINT, endDate: "2026-12-20" };
    const days = WORKDAYS.filter((day) => day <= now).map((day, i) => ({
      day,
      remaining: 45 - 4 * i,
      completed: 4 * i,
    }));
    const status = burnStatus(
      burnSeries({
        sprint,
        series: { id: "s", days },
        stories: [],
        calendar: DEFAULT_CALENDAR,
        today: `2026-12-${String(7 + now).padStart(2, "0")}`,
      }),
      sprint
    );
    expect([status.projectedFinishDay, status.projectedMeetDay]).toEqual([16, 14]);
  });

  it("the advanced analysis reads that log's own days, as the headline does", () => {
    // First logged on Tuesday, 4 points a day since, read on the second Tuesday.
    const words = (planned: number, first: number) => {
      const sprint = { ...SPRINT, endDate: "2026-12-20", pointsPlanned: planned };
      const days = [1, 2, 3, 4, 7, 8].map((day, i) => ({ day, remaining: first - 4 * i }));
      const burn = burnSeries({
        sprint,
        series: { id: "s", days },
        stories: [],
        calendar: DEFAULT_CALENDAR,
        today: "2026-12-15",
      });
      const status = burnStatus(burn, sprint);
      const under = (["remaining", "done"] as const).flatMap((pick) => {
        const analysis = burnAnalysis(burn, pick, status);
        return [forecastText(analysis, pick).summary, paceSentence(analysis.halves!, pick)];
      });
      return [status.projectedFinishDay, ...under];
    };
    // It said 17.5 left on day 11, and "1 points a day came off over the first 3 working days".
    expect(words(40, 45)).toEqual([
      17,
      "At the pace of 5 working days: about 13 points left on day 11 (80% range 13–13).",
      "4 points a day came off over the first 2 working days, and 4 a day over the 3 since.",
      "At the pace of 5 working days: about 27 points done on day 11 (80% range 27–27).",
      "4 points a day were done over the first 2 working days, and 4 a day over the 3 since.",
    ]);
    // No commitment: 24 left on day 11, a pace of -9.3, and "about 0 points done on day 11". The first reading is its scope.
    expect(words(0, 36)).toEqual([
      14,
      "At the pace of 5 working days: about 4 points left on day 11 (80% range 4–4).",
      "4 points a day came off over the first 2 working days, and 4 a day over the 3 since.",
      "At the pace of 5 working days: about 32 points done on day 11 (80% range 32–32).",
      "4 points a day were done over the first 2 working days, and 4 a day over the 3 since.",
    ]);
  });
});

/**
 * The pages ask for the log "at the end of each day". Read as the number a
 * day starts with, every finish came out a working day early: a team one day
 * late was told every evening that it finishes on the last day.
 */
describe("a sprint that will miss by one working day", () => {
  const CALENDARS = [
    { name: "Monday to Friday", workingDays: [1, 2, 3, 4, 5], holidays: [], start: "2026-12-07" },
    {
      name: "with a holiday",
      workingDays: [1, 2, 3, 4, 5],
      holidays: ["2026-12-15"],
      start: "2026-12-07",
    },
    { name: "Monday to Thursday", workingDays: [1, 2, 3, 4], holidays: [], start: "2026-12-07" },
    {
      name: "Sunday to Thursday",
      workingDays: [0, 1, 2, 3, 4],
      holidays: [],
      start: "2026-12-06",
    },
  ];

  it.each(CALENDARS)("says so every evening, on the log and the board: $name", (c) => {
    const calendar = { workingDays: c.workingDays, holidays: c.holidays };
    const first = isoDayNumber(c.start) as number;
    const works = (day: number) => countWorkingDays(first + day, first + day + 1, calendar) === 1;
    for (const length of [4, 11, 18]) {
      const days = Array.from({ length: length + 1 }, (_, d) => d).filter(works);
      const lastWorkday = days[days.length - 1];
      let truth = lastWorkday + 1;
      while (!works(truth)) truth++;
      // One 4-point story each working day, and one more than the sprint holds.
      const total = 4 * (days.length + 1);
      const sprint: Sprint = {
        ...SPRINT,
        startDate: c.start,
        endDate: isoFromDayNumber(first + length),
        pointsPlanned: total,
      };
      days.forEach((today, i) => {
        const input = { sprint, calendar, today: isoFromDayNumber(first + today) };
        const log = burnSeries({
          ...input,
          stories: [],
          series: {
            id: "s",
            days: days.slice(0, i + 1).map((day, k) => ({ day, remaining: total - 4 * (k + 1) })),
          },
        });
        const board = burnSeries({
          ...input,
          series: undefined,
          stories: Array.from({ length: days.length + 1 }, (_, k) => ({
            id: `st${k}`,
            title: `Story ${k}`,
            points: 4,
            sprintId: "s",
            status: k <= i ? "done" : "todo",
            ...(k <= i ? { doneAt: `${isoFromDayNumber(first + days[k])}T12:00:00.000Z` } : {}),
          })) as Story[],
        });
        const say = `${length} days, evening of day ${today}`;
        const read = burnStatus(log, sprint);
        if (i < 2) {
          expect(read.noProjection, say).toMatchObject({ why: "early" });
          return;
        }
        expect(read.projectedFinishDay, say).toBe(truth);
        expect(read.willFinishOnTime, say).toBe(false);
        expect(
          sprintStatus(
            sprint,
            log.source === "log"
              ? {
                  id: "s",
                  days: days
                    .slice(0, i + 1)
                    .map((day, k) => ({ day, remaining: total - 4 * (k + 1) })),
                }
              : undefined,
            { calendar }
          ).projectedFinishDay,
          say
        ).toBe(truth);
        // The board counts a day once it is over: one evening later.
        if (i > 2) expect(burnStatus(board, sprint).projectedFinishDay, say).toBe(truth);
        expect(
          goalCheck(sprint, log).reasons.map((r) => r.id),
          say
        ).toContain("finish-late");
      });
    }
  });
});

describe("work that stopped", () => {
  /** The goal check on each evening of the log. */
  const levels = (remaining: number[]) =>
    remaining.map((_, i) => goalCheck(SPRINT, read(remaining.slice(0, i + 1)).burn).level);

  it("is no better a sign than the slow work it was a day before", () => {
    // 2 of 40 points on the first Monday and nothing since: at risk on
    // Wednesday, only "watch" on Thursday, when it was called a stall.
    expect(levels(Array(7).fill(38))).toEqual(["none", "none", ...Array(5).fill("at_risk")]);
    // Nothing at all: at risk on Thursday, "watch" on Friday.
    expect(levels(Array(7).fill(40))).toEqual([
      "none",
      "none",
      "watch",
      ...Array(4).fill("at_risk"),
    ]);
    const { burn } = read([38, 38, 38, 38, 38]);
    expect(goalCheck(SPRINT, burn).reasons[0].text).toBe(
      "Nothing has been finished for 4 working days, with 38 points still to do."
    );
  });

  it("is only worth watching early on, while the pace so far still gets there", () => {
    // 28 of 40 points on the first day, then nothing: at 7 a day on average
    // the last 12 still fit. Past the middle of the sprint it is at risk.
    const ahead = [12, 12, 12, 12, 12, 12];
    expect(read(ahead.slice(0, 4)).status.noProjection).toMatchObject({ why: "stalled", days: 3 });
    expect(levels(ahead)).toEqual(["none", "none", "none", "watch", "watch", "at_risk"]);
  });

  it("says when nothing has been finished at all", () => {
    // "No trend yet", in the tone of a sprint that hadn't begun.
    const { burn, status, series } = read([40, 40, 40, 40, 40, 40, 40]);
    expect(status.verdict).toMatch(
      /; nothing has been finished yet, so there's no pace to project from\.$/
    );
    for (const tiles of [
      burndownTiles(SPRINT, burn, status),
      hubTiles(SPRINT, sprintStatus(SPRINT, series, { calendar: DEFAULT_CALENDAR }), {
        average: null,
        count: 0,
      }),
    ]) {
      expect(tiles.find((t) => t.id === "finish")).toMatchObject({
        value: "Nothing finished yet",
        hint: "7 working days in",
        tone: "warning",
      });
    }
  });

  it("isn't work that was finished while as much was added", () => {
    const days = [0, 1, 2, 3, 4].map((day) => ({
      day,
      remaining: 40,
      completed: 4 * (day + 1),
      scope: 44 + 4 * day,
    }));
    const burn = burnSeries({
      sprint: SPRINT,
      series: { id: "s", days },
      stories: [],
      calendar: DEFAULT_CALENDAR,
      today: "2026-12-11",
    });
    expect(burnStatus(burn, SPRINT).noProjection).toBeNull();
  });
});

/** `tool.burndown.compute` and the hub read the log alone, through sprintStatus. */
describe("the log's own status", () => {
  const status = (days: SprintSeries["days"], over: Partial<Sprint> = {}) =>
    sprintStatus({ ...SPRINT, ...over }, { id: "s", days } as SprintSeries, {
      calendar: DEFAULT_CALENDAR,
    });

  it("doesn't take work finished as fast as scope is added for a stall", () => {
    // 4 points done every working day, and 4 added on each of the last five.
    const left = [36, 32, 28, 28, 28, 28, 28, 28];
    const days = left.map((remaining, i) => ({
      day: i + 2 * Math.floor(i / 5),
      remaining,
      completed: 4 * (i + 1),
    }));
    expect(status(days)).toMatchObject({ remaining: 28, done: 32, noProjection: null });
    // Without the points done rising it is one: nothing finished for five working days.
    const stalled = days.map((d) => ({ ...d, completed: Math.min(12, d.completed) }));
    expect(status(stalled).noProjection).toEqual({ why: "stalled", days: 5, workingDays: true });
  });

  it("says a closed sprint with work left did not finish, and nothing of a cancelled one", () => {
    const days = [36, 32, 28, 24].map((remaining, day) => ({ day, remaining }));
    expect(status(days, { status: "completed" })).toMatchObject({
      projectedFinishDay: null,
      willFinishOnTime: false,
    });
    expect(status(days, { status: "cancelled" })).toMatchObject({
      projectedFinishDay: null,
      willFinishOnTime: null,
    });
  });
});

describe("a log nobody has kept up", () => {
  const at = (today: string, remaining: number[]) => {
    const burn = burnSeries({
      sprint: SPRINT,
      series: { id: "s", days: remaining.map((r, day) => ({ day, remaining: r })) },
      stories: [],
      calendar: DEFAULT_CALENDAR,
      today,
    });
    return { burn, status: burnStatus(burn, SPRINT) };
  };

  it("names no day that has passed: it asks for today's number", () => {
    // Read "finishes on day 4, inside the sprint" on Wednesday the 16th.
    const { burn, status } = at("2026-12-16", [32, 24, 16, 8]);
    expect(status).toMatchObject({
      projectedFinishDay: null,
      projectedMeetDay: null,
      willFinishOnTime: null,
      noProjection: { why: "stale", days: 3, workingDays: true },
    });
    expect(status.verdict).toBe(
      "Day 9 of 11 (last logged day 3): 32 of 40 points done, ahead by 18.7 points; nothing has been logged for 3 working days, so log where it stands today to project a finish."
    );
    expect(burndownTiles(SPRINT, burn, status).find((t) => t.id === "finish")).toMatchObject({
      value: "Log is behind",
      hint: "Nothing logged for 3 working days",
      tone: "default",
    });
    expect(goalCheck(SPRINT, burn)).toMatchObject({
      level: "watch",
      reasons: [{ id: "no-data" }],
    });
  });

  it("isn't told to wait for days that went by without a number", () => {
    expect(at("2026-12-16", [36, 32]).status.noProjection).toMatchObject({ why: "stale", days: 5 });
  });

  it("is not a weekend, nor a pace that still leads past today", () => {
    // Friday's number, read on Monday.
    expect(at("2026-12-14", [36, 32, 28, 24, 20]).status.projectedFinishDay).toBe(11);
    // Two days missed, and the work still runs to the last day.
    expect(at("2026-12-11", [36, 32]).status.noProjection).toMatchObject({ why: "stale" });
    expect(at("2026-12-14", [36, 32, 28]).status.projectedFinishDay).toBe(11);
  });

  it("is behind after three missed working days, whatever day its pace named", () => {
    // Read on Friday the 18th, five working days after its last number, it
    // still finished "on day 11, inside the sprint", and the goal check said
    // "nothing puts it at risk today".
    const { burn, status } = at("2026-12-18", [36, 32, 28, 24]);
    expect(status).toMatchObject({
      projectedFinishDay: null,
      projectedMeetDay: null,
      willFinishOnTime: null,
      noProjection: { why: "stale", days: 5, workingDays: true },
    });
    expect(goalCheck(SPRINT, burn)).toMatchObject({
      level: "watch",
      reasons: [
        {
          id: "no-data",
          text: "Nothing has been logged for 5 working days, so the pace can't be read.",
        },
      ],
    });
    // Two days missed, Friday and Monday, still say something; the third doesn't.
    expect(at("2026-12-15", [36, 32, 28, 24]).status.projectedFinishDay).toBe(11);
    expect(at("2026-12-16", [36, 32, 28, 24]).status.noProjection).toMatchObject({ days: 3 });
  });

  it("is never behind for a team that logs every other working day", () => {
    const every = [0, 2, 4, 8, 10].map((day) => ({
      day,
      remaining: 40 - 4 * (day - 2 * +(day > 4) + 1),
    }));
    for (const day of [7, 8, 9, 10, 11]) {
      const burn = burnSeries({
        sprint: SPRINT,
        series: { id: "s", days: every.filter((d) => d.day < day) },
        stories: [],
        calendar: DEFAULT_CALENDAR,
        today: `2026-12-${7 + day}`,
      });
      expect(burnStatus(burn, SPRINT).projectedFinishDay, `day ${day}`).toBe(11);
      expect(goalCheck(SPRINT, burn).level, `day ${day}`).toBe("none");
    }
  });

  it("stays at risk when the sprint was running late: silence is no better news", () => {
    // 2 points a day of the 40.
    const late = [38, 36, 34, 32];
    expect(goalCheck(SPRINT, at("2026-12-15", late).burn).level).toBe("at_risk");
    expect(goalCheck(SPRINT, at("2026-12-16", late).burn)).toMatchObject({
      level: "at_risk",
      reasons: [
        {
          id: "no-data",
          text: "Nothing has been logged for 3 working days, and the sprint was running late before that.",
        },
      ],
    });
  });

  it("is still work that stopped, when that is the last it showed", () => {
    const stopped = [20, 8, 8, 8, 8];
    expect(at("2026-12-17", stopped).status.noProjection).toMatchObject({
      why: "stalled",
      days: 3,
    });
  });
});

/**
 * 8 points added on one day were read as slower work from then on. Of one
 * sprint on one morning Burndown said "4 days late", Burnup "inside the
 * sprint" and the goal check "At risk".
 */
describe("scope that moved", () => {
  const WORKDAYS = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 14, 15];
  const date = (day: number) => `2026-12-${String(7 + day).padStart(2, "0")}`;

  /**
   * Stories of 4 points, one finished every working day, on the morning of
   * day `now`: `planned` of them, then `added` more on day 3, when the last
   * `cut` of the plan left.
   */
  function morning(now: number, planned: number, { added = 0, cut = 0 } = {}) {
    const sprint: Sprint = { ...SPRINT, endDate: "2026-12-20", pointsPlanned: 4 * planned };
    const stories = Array.from({ length: planned + added }, (_, i) => {
      const joined = { sprintId: "s", at: `${date(i < planned ? 0 : 3)}T06:00:00.000Z`, points: 4 };
      const story = { id: `st${i}`, title: `Story ${i}`, points: 4, createdAt: joined.at };
      if (i < planned && i >= planned - cut) {
        const left = { from: "s", at: `${date(3)}T06:00:00.000Z`, points: 4 };
        return { ...story, status: "backlog", sprintHistory: [joined, left] };
      }
      const day = WORKDAYS[i < planned ? i : i - cut];
      return {
        ...story,
        sprintId: "s",
        sprintHistory: [joined],
        status: day < now ? "done" : "todo",
        ...(day < now ? { doneAt: `${date(day)}T12:00:00.000Z` } : {}),
      };
    }) as Story[];
    const burn = burnSeries({
      sprint,
      series: undefined,
      stories,
      calendar: DEFAULT_CALENDAR,
      today: date(now),
    });
    const status = burnStatus(burn, sprint);
    const risk = goalCheck(sprint, burn);
    return {
      sprint,
      burn,
      status,
      risk,
      days: [status.projectedFinishDay, status.projectedMeetDay],
    };
  }
  const MORNINGS = [4, 7, 8, 9, 10, 11];

  it.each(MORNINGS)(
    "points added once are more work, not slower work: morning of day %i",
    (now) => {
      // 32 points at 4 a day and 8 more: all done on day 11 of 13. Read "day 17,
      // 4 days late" on the first of these mornings.
      const { burn, status, risk, days } = morning(now, 8, { added: 2 });
      expect(burn.scopeAdded).toBe(8);
      expect(days).toEqual([11, 11]);
      expect(status.verdict).toMatch(/; at this pace it finishes on day 11, inside the sprint\.$/);
      expect(status.scopeVerdict).toMatch(
        /the work meets the scope on day 11, inside the sprint\.$/
      );
      // It still says that the scope grew; only not that the sprint is late.
      expect(risk.reasons.map((r) => [r.id, r.level])).toEqual([["scope-grew", "watch"]]);
    }
  );

  it.each(MORNINGS)("and too many of them are late on every page: morning of day %i", (now) => {
    // 16 more: 12 working days of work, done on Tuesday the 22nd.
    const { status, risk, days } = morning(now, 8, { added: 4 });
    expect(days).toEqual([15, 15]);
    expect(status.willFinishOnTime).toBe(false);
    expect(risk.reasons[0]).toMatchObject({ id: "finish-late", level: "at_risk" });
  });

  it("points cut from the plan count in the pace, on both charts", () => {
    for (const now of MORNINGS) {
      const { sprint, burn, days } = morning(now, 12, { cut: 2 });
      expect(burn.scopeRemoved, `day ${now}`).toBe(8);
      // Burndown's pace as it was: the trend of the points left.
      const left = trendPoints(burn, sprint, "remaining");
      const finish = finishDayFor(
        sprint,
        projectFinish(left, { from: left.now })!,
        DEFAULT_CALENDAR
      );
      expect(days, `day ${now}`).toEqual([finish, finish]);
    }
  });

  it("points cut and put back are neither", () => {
    for (const now of MORNINGS) {
      expect(morning(now, 10, { cut: 2, added: 2 }).days, `day ${now}`).toEqual([11, 11]);
    }
  });

  it("the typed log says the same with Burnup's scope typed, there and on the hub", () => {
    const sprint: Sprint = { ...SPRINT, endDate: "2026-12-20", pointsPlanned: 32 };
    const scopes = {
      "8 added": [32, 32, 32, 40, 40, 40],
      "8 cut": [32, 32, 32, 24, 24, 24],
      "8 cut, then 4 added": [32, 32, 24, 24, 28, 28],
    };
    for (const [name, scope] of Object.entries(scopes)) {
      const days = [0, 1, 2, 3, 4, 7].map((day, i) => ({
        day,
        scope: scope[i],
        completed: 3 * (i + 1),
      }));
      for (let n = 4; n <= days.length; n++) {
        const series = { id: "s", days: days.slice(0, n) } as SprintSeries;
        const burn = burnSeries({
          sprint,
          series,
          stories: [],
          calendar: DEFAULT_CALENDAR,
          today: date(days[n - 1].day),
        });
        const { projectedFinishDay, projectedMeetDay } = burnStatus(burn, sprint);
        const hub = sprintStatus(sprint, series, { calendar: DEFAULT_CALENDAR });
        const say = `${name}, ${n} days`;
        expect(projectedFinishDay, say).not.toBeNull();
        expect(projectedMeetDay, say).toBe(projectedFinishDay);
        expect(hub.projectedFinishDay, say).toBe(projectedFinishDay);
      }
    }
  });

  it("the advanced forecast under both charts ends where the headline does", () => {
    const words = (now: number, added: number) => {
      const { burn, status } = morning(now, 8, { added });
      return (["remaining", "done"] as const).map(
        (pick) => forecastText(burnAnalysis(burn, pick, status), pick).summary
      );
    };
    expect(words(8, 2)).toEqual([
      "At the pace of 5 working days: about 0 points left on day 11 (80% range 0–0).",
      "At the pace of 5 working days: about 40 points done on day 11 (80% range 40–40).",
    ]);
    expect(words(8, 4)).toEqual([
      "At the pace of 5 working days: about 8 points left on day 11 (80% range 8–8).",
      "At the pace of 5 working days: about 40 points done on day 11 (80% range 40–40).",
    ]);
  });

  it("an agent that passes the scope gets the same day", async () => {
    const compute = registry.get("tool.burnup.compute")!;
    expect(
      await compute.handler(
        {
          scope: [32, 32, 32, 40],
          completed: [4, 8, 12, 16],
          startDate: "2026-12-07",
          endDate: "2026-12-20",
        },
        { userId: "u", source: "agent", squadProfileIds: [] }
      )
    ).toMatchObject({ forecastDoneDay: 11, willMeetOnTime: true });
  });
});

describe("a sprint that is over", () => {
  const log = (sprint: Sprint, today: string, remaining: number[]) => {
    const series: SprintSeries = {
      id: "s",
      days: remaining.map((r, i) => ({ day: i + 2 * Math.floor(i / 5), remaining: r })),
    };
    const burn = burnSeries({ sprint, series, stories: [], calendar: DEFAULT_CALENDAR, today });
    return { series, burn, status: burnStatus(burn, sprint) };
  };
  const FINISH = /project|pace it|too early|nothing has been finished/;

  it.each([
    ["two readings", [37, 36]],
    ["a stall", [20, 10, 8, 8, 8, 8, 8, 8, 8, 8]],
    ["a steady burn", [36, 32, 28, 24, 20, 16, 12, 8, 6, 4]],
  ])("closed, says what was left and projects nothing: %s", (_name, readings) => {
    const sprint: Sprint = { ...SPRINT, status: "completed" };
    const { burn, status, series } = log(sprint, "2027-02-01", readings);
    const left = readings[readings.length - 1];
    expect(status).toMatchObject({
      settled: true,
      projectedFinishDay: null,
      willFinishOnTime: false,
      noProjection: null,
    });
    expect(status.verdict).not.toMatch(FINISH);
    expect(status.scopeVerdict).not.toMatch(FINISH);
    const tile = { value: "Not finished", hint: `${left} points left at the end`, tone: "default" };
    for (const tiles of [
      burndownTiles(sprint, burn, status),
      burnupTiles(sprint, burn, status),
      hubTiles(sprint, sprintStatus(sprint, series, { calendar: DEFAULT_CALENDAR }), {
        average: null,
        count: 0,
      }),
    ]) {
      expect(tiles.find((t) => t.id === "finish" || t.id === "meet")).toMatchObject(tile);
    }
    expect(noDay(burn, status)).toBe(`Not finished (${left} points left at the end)`);
  });

  it("past its last day and still open, names no day that has gone", () => {
    // 36 of 40 done, five days and then ten after the end: "finishes on day 15, 4 days late".
    for (const today of ["2026-12-23", "2026-12-28"]) {
      const { status } = log(SPRINT, today, [36, 32, 28, 24, 20, 16, 12, 8, 6, 4]);
      expect(status.verdict).toMatch(
        /^Sprint 9 ended \d+ days ago: 36 of 40 points done, behind by/
      );
      expect(status.verdict).not.toMatch(FINISH);
      expect(status.willFinishOnTime).toBe(false);
    }
  });

  it("cancelled, has no answer about time at all", () => {
    const sprint: Sprint = { ...SPRINT, status: "cancelled" };
    const { burn, status } = log(sprint, "2026-12-16", [40, 40, 40, 40]);
    expect(status).toMatchObject({ willFinishOnTime: null, noProjection: null });
    expect(status.verdict).toBe("Sprint 9 was cancelled.");
    expect(burndownTiles(sprint, burn, status).find((t) => t.id === "finish")?.tone).toBe(
      "default"
    );
  });
});

/** The page gave two answers: the headline, and the forecast under it. */
describe("the advanced forecast", () => {
  const forecast = (burn: ReturnType<typeof burnSeries>) =>
    forecastText(burnAnalysis(burn, "remaining", burnStatus(burn, SPRINT)), "remaining").summary;

  it("counts today as still to come, as the headline does", () => {
    // Ten 4-point stories, one each working day; the morning of day 10.
    const workdays = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
    const stories = workdays.map((day, i) => ({
      id: `st${i}`,
      title: `Story ${i}`,
      points: 4,
      sprintId: "s",
      status: day < 10 ? "done" : "todo",
      ...(day < 10 ? { doneAt: new Date(2026, 11, 7 + day, 16).toISOString() } : {}),
    })) as Story[];
    const burn = burnSeries({
      sprint: SPRINT,
      series: undefined,
      stories,
      calendar: DEFAULT_CALENDAR,
      today: "2026-12-17",
    });
    expect(burnStatus(burn, SPRINT).verdict).toMatch(/finishes on the last day\.$/);
    // It said "about 4.5 points left on day 11": this morning read as a day without progress.
    expect(forecast(burn)).toMatch(/^At the pace of 7 working days: about 0 points left on day 11/);
  });

  it.each([
    // Done on the last day, says the headline. From Friday's 24 the forecast left 4 (80% range 4–4).
    { a: 4, saturday: 4, left: 20, day: 11, range: "0–6", done: "38–44" },
    // 13 done by Monday. From Friday's 5 it said "about 10 points done on day 11 (80% range 10–10)".
    { a: 1, saturday: 8, left: 14, day: 15, range: "0–21", done: "13–27" },
  ])("starts from what the weekend left: $a a day, $saturday on Saturday", (c) => {
    const story = (points: number, day?: number) => ({
      id: `st${day ?? "open"}`,
      title: "Story",
      points,
      sprintId: "s",
      status: day === undefined ? "todo" : "done",
      ...(day === undefined ? {} : { doneAt: new Date(2026, 11, 7 + day, 16).toISOString() }),
    });
    const week = [0, 1, 2, 3, 4].map((day) => story(c.a, day));
    const burn = burnSeries({
      sprint: SPRINT,
      series: undefined,
      stories: [...week, story(c.saturday, 5), story(c.left)] as Story[],
      calendar: DEFAULT_CALENDAR,
      today: "2026-12-14",
    });
    const status = burnStatus(burn, SPRINT);
    expect(status.projectedFinishDay).toBe(c.day);
    expect(forecast(burn)).toBe(
      `At the pace of 4 working days: about 0 points left on day 11 (80% range ${c.range}).`
    );
    const done = burnAnalysis(burn, "done", status);
    expect(forecastText(done, "done").summary).toBe(
      `At the pace of 4 working days: about ${burn.scopeNow} points done on day 11 (80% range ${c.done}).`
    );
    // The chart above it still shows what each working day itself ended with.
    expect(done.samples.map((s) => s.value)).toEqual([1, 2, 3, 4, 5].map((n) => n * c.a));
  });

  it("gives no range where the headline has no pace to read", () => {
    const { burn } = read(STALLED);
    expect(forecast(burn)).toBe(
      "No forecast: nothing has been finished for 6 working days, so there's no pace to project from."
    );
    expect(burnAnalysis(burn, "remaining", burnStatus(burn, SPRINT)).rows).toEqual([]);
  });
});

describe("Burnup", () => {
  it("gives no day for meeting the scope once nothing is being finished", () => {
    // Read "the work meets the scope on day 9, inside the sprint", on day 10.
    const { status } = read([0, 36, 37, 37, 37, 37, 37, 37, 37], "completed");
    expect(status.projectedMeetDay).toBeNull();
    expect(status.scopeVerdict).toMatch(/nothing has been finished for 6 working days/);
  });
});
