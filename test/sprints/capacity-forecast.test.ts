import { describe, expect, it } from "vitest";
import {
  CAPACITY_PLAN_ID,
  forecastHint,
  availablePersonDays,
  capacityPlanIdFor,
  findCapacityPlan,
  forecastContext,
  normalSprintText,
  planCapacity,
  pointsForecast,
  velocityPerPersonDay,
  type ForecastContext,
} from "@/lib/sprints/capacity";
import { comparableDays, DEFAULT_CADENCE, type CeremonyCadence } from "@/lib/sprints/cadence";
import { velocity } from "@/lib/sprints/metrics";
import type { CapacityPlan, Sprint } from "@/lib/stores/workspace-types";

/** Capacity plans per sprint, and the points a sprint's capacity suggests. */

const plan = (id: string, members: { availability: number; daysOff: number }[]): CapacityPlan => ({
  id,
  members: members.map((m, i) => ({ id: `m${i}`, name: `P${i}`, role: "Dev", ...m })),
  config: {
    sprintDays: 10,
    ceremonyOverhead: 10,
    focusFactor: 0.8,
    hoursPerDay: 8,
    pointsCommitted: "",
  },
});

describe("per-sprint capacity plans", () => {
  it("names plans by sprint, with the current plan as the fallback id", () => {
    expect(capacityPlanIdFor("s1")).toBe("capacity-planner:sprint:s1");
    expect(capacityPlanIdFor(undefined)).toBe(CAPACITY_PLAN_ID);
    expect(capacityPlanIdFor("")).toBe(CAPACITY_PLAN_ID);
  });

  it("finds the sprint's own plan, else falls back to the current one", () => {
    const current = plan(CAPACITY_PLAN_ID, []);
    const own = plan(capacityPlanIdFor("s1"), []);
    expect(findCapacityPlan([current, own], "s1")).toEqual({ plan: own, perSprint: true });
    expect(findCapacityPlan([current, own], "s2")).toEqual({ plan: current, perSprint: false });
    expect(findCapacityPlan([own], "s2")).toBeUndefined();
    expect(findCapacityPlan(undefined, "s1")).toBeUndefined();
  });
});

describe("points forecast", () => {
  const full = { availability: 100, daysOff: 0 };
  const at80 = { availability: 80, daysOff: 0 };

  it("doesn't take a team's usual availability off its velocity a second time", () => {
    // Five people always at 80% earned their 30 points at 80%: plan 30, not 24.
    const always = plan("p", [at80, at80, at80, at80, at80]);
    expect(pointsForecast(always, 30)).toMatchObject({ ratio: 1, points: 30 });
    // The same team at 100% plans the same 30.
    const whole = plan("p", [full, full, full, full, full]);
    expect(pointsForecast(whole, 30)).toMatchObject({ ratio: 1, points: 30 });
  });

  it("scales velocity by the days off, a holiday and the sprint's length", () => {
    // One person off 2 of 10 days: 8 + 10 of 20 person-days.
    const p = plan("p", [{ availability: 100, daysOff: 2 }, full]);
    expect(planCapacity(p).totalHours).toBe(103.7);
    expect(pointsForecast(p, 30)).toEqual({
      ratio: 0.9,
      points: 27,
      personDays: 18,
      days: 10,
      normal: { from: "usual", personDays: 20, sprints: 0, days: 10 },
    });
    // A part-timer's day off costs their share of a day: 4.5 + 10 of 15.
    const part = plan("p", [{ availability: 50, daysOff: 1 }, full]);
    expect(pointsForecast(part, 30)).toMatchObject({ ratio: 0.97, points: 29 });
    // Nine working days for a team whose sprints usually have ten.
    const holiday = plan("p", [at80, at80]);
    holiday.config.sprintDays = 9;
    expect(pointsForecast(holiday, 30, { usualDays: 10 })).toMatchObject({
      ratio: 0.9,
      points: 27,
    });
  });

  it("counts someone at 0% as away, whatever the others are at", () => {
    const off = { availability: 0, daysOff: 0 };
    // One of five out for the whole sprint, in a team at 100% and in one at 80%.
    for (const usual of [full, at80]) {
      const p = plan("p", [off, usual, usual, usual, usual]);
      expect(pointsForecast(p, 30)).toMatchObject({ ratio: 0.8, points: 24 });
    }
    // The same person typed as ten days off instead.
    const daysOff = plan("p", [{ availability: 80, daysOff: 10 }, at80, at80, at80, at80]);
    expect(pointsForecast(daysOff, 30)).toMatchObject({ ratio: 0.8, points: 24 });
  });

  it("works the share out before rounding the person-days", () => {
    // 0.75 of 1 day at 15%: 0.1125 of 0.15 is 75%, where 0.1 of 0.2 would say 50%.
    const tiny = plan("p", [{ availability: 15, daysOff: 0.25 }]);
    tiny.config.sprintDays = 1;
    expect(pointsForecast(tiny, 100)).toMatchObject({ ratio: 0.75, points: 75, personDays: 0.1 });
  });

  it("gives no points without velocity, and no ratio without people or working hours", () => {
    const none = { ratio: null, points: null, personDays: null, days: null, normal: null };
    const p = plan("p", [full]);
    expect(pointsForecast(p, null)).toMatchObject({ ratio: 1, points: null });
    expect(pointsForecast(p, 0)).toMatchObject({ ratio: 1, points: null });
    expect(pointsForecast(plan("p", []), 30)).toEqual(none);
    expect(pointsForecast(undefined, 30)).toEqual(none);
    const unfocused = plan("p", [full]);
    unfocused.config.focusFactor = 0;
    expect(pointsForecast(unfocused, 30)).toEqual(none);
    // A blank row is nobody.
    const blank = plan("p", [full]);
    blank.members[0] = { ...blank.members[0], name: "", role: "" };
    expect(pointsForecast(blank, 30)).toEqual(none);
    expect(availablePersonDays(blank)).toBe(0);
    // Everyone at 0% is an answer: no room.
    expect(pointsForecast(plan("p", [{ availability: 0, daysOff: 0 }]), 30)).toMatchObject({
      ratio: 0,
      points: 0,
    });
  });
});

describe("points forecast against the sprints behind the velocity", () => {
  const sprint = (n: number, pointsCompleted: number): Sprint => ({
    id: `s${n}`,
    name: `Sprint ${n}`,
    startDate: `2026-0${n}-01`,
    endDate: `2026-0${n}-15`,
    pointsPlanned: 30,
    pointsCompleted,
    status: "completed",
  });
  const own = (n: number, members: { availability: number; daysOff: number }[]) =>
    plan(capacityPlanIdFor(`s${n}`), members);
  const people = (count: number, availability = 100, daysOff = 0) =>
    Array.from({ length: count }, () => ({ availability, daysOff }));
  const sprints = [sprint(1, 40), sprint(2, 20), sprint(3, 30)];
  const recent = velocity(sprints);
  const context = (plans: CapacityPlan[]) => ({
    plans,
    velocitySprintIds: recent.sprintIds,
    usualDays: 10,
  });

  it("measures against what those sprints had, once each has its own plan", () => {
    // 50, 30 and 40 person-days: 40 on average, for a velocity of 30.
    const past = [own(1, people(5)), own(2, people(3)), own(3, people(4))];
    const next = own(4, people(5));
    const out = pointsForecast(next, recent.average, context([...past, next]));
    expect(out).toEqual({
      ratio: 1.25,
      points: 38,
      personDays: 50,
      days: 10,
      normal: { from: "past", personDays: 40, sprints: 3, days: null },
    });
    // The Velocity page's points per person-day say the same.
    const perDay = velocityPerPersonDay(sprints, past);
    expect(Math.round((perDay.average as number) * 50)).toBe(38);
  });

  it("notices someone in less than usual, and a team that is always part-time", () => {
    const past = [1, 2, 3].map((n) => own(n, people(5, 80)));
    // Always at 80%: still 30.
    expect(pointsForecast(own(4, people(5, 80)), 30, context(past))).toMatchObject({
      ratio: 1,
      points: 30,
    });
    // One of them drops from 80% to 40% this sprint: 36 of 40 person-days.
    const less = own(4, [...people(4, 80), { availability: 40, daysOff: 0 }]);
    expect(pointsForecast(less, 30, context(past))).toMatchObject({ ratio: 0.9, points: 27 });
  });

  it("falls back to the usual sprint while one of them has no plan of its own", () => {
    const next = own(4, people(5, 80));
    const usual = { ratio: 1, points: 30, normal: { from: "usual" } };
    // Sprint 2 only has the general plan, or an empty one, or the example team's.
    const past = [own(1, people(2)), own(3, people(2))];
    const example = own(2, people(2));
    example.members.forEach((m, i) => (m.id = `example-member-${i}`));
    for (const second of [plan(CAPACITY_PLAN_ID, people(2)), own(2, []), example]) {
      expect(pointsForecast(next, 30, context([...past, second]))).toMatchObject(usual);
    }
    // No finished sprints to go by.
    expect(pointsForecast(next, 30, { plans: past, velocitySprintIds: [] })).toMatchObject(usual);
  });

  it("never measures the example team against real sprints", () => {
    const past = [1, 2, 3].map((n) => own(n, people(1)));
    const example = own(4, people(5));
    example.members.forEach((m, i) => (m.id = `example-member-${i}`));
    expect(pointsForecast(example, 30, context(past))).toMatchObject({
      ratio: 1,
      personDays: 50,
      normal: { from: "usual", personDays: 50 },
    });
  });

  it("keeps to person-days when a past plan had other hours or another focus factor", () => {
    // The team corrects its focus factor from 0.8 to 0.6: same people, same velocity.
    const past = [1, 2, 3].map((n) => own(n, people(5)));
    const next = own(4, people(5));
    next.config.focusFactor = 0.6;
    expect(pointsForecast(next, 30, context(past))).toMatchObject({ ratio: 1, points: 30 });
  });

  it("names what the share is a share of", () => {
    expect(normalSprintText(null)).toBe("a normal sprint");
    expect(normalSprintText({ from: "usual", sprints: 0 })).toBe("a normal sprint");
    expect(normalSprintText({ from: "past", sprints: 1 })).toBe(
      "what your last finished sprint had"
    );
    expect(normalSprintText({ from: "past", sprints: 3 })).toBe(
      "what your last 3 finished sprints had on average"
    );
  });
});

describe("a usual sprint is as long as the sprints behind the velocity", () => {
  /** Three finished sprints and the one planned, each `days` long and starting on a Monday. */
  const world = (days: number, planned = days, everyDays = Math.ceil(days / 7) * 7) => {
    const iso = (offset: number) =>
      new Date(Date.UTC(2026, 7, 3) + offset * 86_400_000).toISOString().slice(0, 10);
    const sprints: Sprint[] = [0, 1, 2, 3].map((i) => ({
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: iso(i * everyDays),
      endDate: iso(i * everyDays + (i === 3 ? planned : days)),
      pointsPlanned: 30,
      pointsCompleted: i === 3 ? undefined : 30,
      status: i === 3 ? "planned" : "completed",
    }));
    return sprints;
  };
  const team = (sprintDays: number, id = capacityPlanIdFor("s4")) => {
    const p = plan(id, [
      { availability: 100, daysOff: 0 },
      { availability: 80, daysOff: 0 },
    ]);
    p.config.sprintDays = sprintDays;
    return p;
  };
  interface Options {
    cadence?: CeremonyCadence;
    /** Null: the general plan on its own, with no sprint picked. */
    sprintId?: string | null;
    /** Sprint 4 has no plan of its own yet: the general plan stands in. */
    general?: boolean;
    /** The working days typed in the finished sprints' own plans; none without. */
    past?: number[];
  }
  /** What the pages pass on: the plan, the velocity, and the context from the same workspace. */
  const input = (
    sprints: Sprint[],
    sprintDays: number,
    { cadence = DEFAULT_CADENCE, sprintId = "s4", general = !sprintId, past = [] }: Options
  ): [CapacityPlan, number, ForecastContext] => {
    const plan = team(sprintDays, general ? CAPACITY_PLAN_ID : undefined);
    const plans = [plan, ...past.map((days, i) => team(days, capacityPlanIdFor(`s${i + 1}`)))];
    const velocitySprintIds = ["s1", "s2", "s3"];
    return [plan, 30, forecastContext({ plans, sprints, sprintId, cadence, velocitySprintIds })];
  };
  const read = (sprints: Sprint[], sprintDays: number, options: Options = {}) =>
    pointsForecast(...input(sprints, sprintDays, options));
  const hint = (sprints: Sprint[], sprintDays: number, options: Options = {}) =>
    forecastHint(...input(sprints, sprintDays, options));

  it("doesn't halve a one-week team that never set a cadence", () => {
    // Monday to Monday: 5 working days, against 5, not the default cadence's 10.
    expect(read(world(7), 5)).toMatchObject({ ratio: 1, points: 30, normal: { days: 5 } });
    // Monday to Friday is 4 by the dates, which leave Friday out, and 5 once the team types it.
    const week = { ratio: 1, points: 30, days: 5 };
    expect(read(world(4), 4)).toMatchObject({ ...week, normal: { days: 5, lastDay: true } });
    expect(read(world(4), 5).normal).toEqual(expect.not.objectContaining({ lastDay: true }));
    expect(read(world(4), 5)).toMatchObject({ ...week, normal: { days: 5 } });
  });

  it("doesn't take a day off a two-week team whose sprints run Monday to Friday", () => {
    expect(read(world(11), 9)).toMatchObject({ ratio: 1, points: 30, normal: { days: 10 } });
  });

  it("counts the general plan at the length of the sprint it stands in for", () => {
    // Its 10 days are nobody's sprint. Monday to Friday is as long as Monday to Monday.
    const lengths = [
      [4, 5],
      [7, 5],
      [11, 10],
      [14, 10],
      [18, 15],
      [21, 15],
      [28, 20],
    ];
    for (const [calendarDays, days] of lengths) {
      const same = { ratio: 1, points: 30, days };
      const sprints = world(calendarDays);
      expect(read(sprints, 10, { general: true })).toMatchObject({ ...same, normal: { days } });
      // On its own, with no sprint picked.
      expect(read(sprints, 10, { sprintId: null })).toMatchObject({ ...same, normal: { days } });
      // And against the plans the finished sprints have had since.
      const past = [days, days, days];
      for (const options of [{ general: true }, { sprintId: null }]) {
        expect(read(sprints, 10, { ...options, past })).toMatchObject({
          ...same,
          normal: { from: "past" },
        });
      }
    }
    // A holiday or a shorter sprint in the dates counts, and so do fewer days typed.
    const holiday = { ...DEFAULT_CADENCE, holidays: ["2026-09-16"] };
    const general = { general: true };
    expect(read(world(14), 10, { ...general, cadence: holiday })).toMatchObject({ points: 27 });
    expect(read(world(14, 7), 10, general)).toMatchObject({ ratio: 0.5, points: 15, days: 5 });
    expect(read(world(14), 8, general)).toMatchObject({ ratio: 0.8, points: 24, days: 8 });
    // A cadence set to one week later on doesn't double an old general plan.
    const weekly = { ...DEFAULT_CADENCE, sprintLengthDays: 7 };
    for (const options of [general, { sprintId: null }]) {
      for (const past of [[], [5, 5, 5]]) {
        expect(read(world(7), 10, { ...options, past, cadence: weekly })).toMatchObject({
          ratio: 1,
          points: 30,
        });
      }
    }
    // Typed as 5 days, for a team whose sprints have 4 or 5.
    for (const days of [4, 7]) {
      expect(read(world(days), 5, { sprintId: null })).toMatchObject({ ratio: 1, points: 30 });
    }
    // Fewer than the full weeks, once a holiday is typed, for Monday-to-Friday dates too.
    for (const days of [11, 14]) {
      for (const options of [general, { sprintId: null }]) {
        expect(read(world(days), 9, options)).toMatchObject({ ratio: 0.9, points: 27, days: 9 });
      }
    }
    // Longer than any sprint the team has: still no sprint of theirs, whichever page asks.
    for (const options of [general, { sprintId: null }]) {
      expect(read(world(14), 15, options)).toMatchObject({ ratio: 1, points: 30, days: 10 });
    }
    // With nothing but the cadence to go by, the length typed is the sprint's.
    const typed = { ...team(15), id: CAPACITY_PLAN_ID };
    expect(pointsForecast(typed, 30, { usualDays: 10, general: true })).toMatchObject({
      ratio: 1.5,
    });
  });

  it("counts a plan copied as it was at its sprint's own length, now and once it is past", () => {
    // “Use your general plan as is” keeps its 10 days in a sprint that has 5.
    const one = { ratio: 1, points: 30, days: 5 };
    expect(read(world(7), 10)).toMatchObject({ ...one, normal: { days: 5 } });
    expect(read(world(7), 10, { past: [5, 5, 5] })).toMatchObject(one);
    // It doesn't lower the forecasts of the sprints after it.
    expect(read(world(7), 5, { past: [10, 5, 5] })).toMatchObject({
      ...one,
      normal: { from: "past", personDays: 9 },
    });
    // The same 10 days in a one-week sprint of a two-week team: half a sprint.
    expect(read(world(14, 7), 10)).toMatchObject({ ratio: 0.5, points: 15, days: 5 });
  });

  it("counts the default 10 days at a longer sprint's own length, now and once it is past", () => {
    // Three and four weeks, in a team that never set its cadence.
    for (const [calendarDays, days] of [
      [18, 15],
      [21, 15],
      [28, 20],
    ]) {
      const same = { ratio: 1, points: 30, days };
      expect(read(world(calendarDays), 10)).toMatchObject(same);
      expect(hint(world(calendarDays), 10)).toMatch(
        `The plan has 10 working days, but the sprint's dates cover ${days}${
          // Monday to Friday: the planner's own note says 14.
          calendarDays === 18 ? " with the last day" : ""
        }, so the forecast counts ${days}.`
      );
      // Plans left at 10 in sprints of three weeks don't make the next one 150%.
      for (const past of [
        [10, 10, 10],
        [10, days, days],
      ]) {
        expect(read(world(calendarDays), days, { past })).toMatchObject(same);
      }
    }
  });

  it("measures Monday-to-Friday dates and Monday-to-Monday dates as the same week", () => {
    const weekly = { ...DEFAULT_CADENCE, sprintLengthDays: 7 };
    for (const cadence of [weekly, DEFAULT_CADENCE]) {
      // The fourth sprint is dated the other way; its plan and theirs start from the dates.
      for (const past of [[], [5, 5, 5], [4, 4, 4]]) {
        expect(read(world(4, 7), 5, { past, cadence })).toMatchObject({ ratio: 1, points: 30 });
      }
      for (const past of [[], [5, 5, 5]]) {
        expect(read(world(7, 4), 5, { past, cadence })).toMatchObject({ ratio: 1, points: 30 });
        expect(read(world(7, 4), 4, { past, cadence })).toMatchObject({ ratio: 1, points: 30 });
      }
    }
    // Twice or half as long is just that, though 9 and 4 days are typed.
    expect(read(world(7, 11), 9)).toMatchObject({ ratio: 2, points: 60, days: 10 });
    expect(read(world(14, 4), 4)).toMatchObject({ ratio: 0.5, points: 15, days: 5 });
    expect(read(world(14, 4), 4, { past: [10, 10, 10] })).toMatchObject({ ratio: 0.5 });
  });

  it("keeps to the dates it has when a finished sprint has none", () => {
    const undated = (sprints: Sprint[]) => [
      { ...sprints[0], startDate: "2020-01-02", endDate: "2020-01-03" },
      ...sprints.slice(1),
    ];
    // One-week sprints, no cadence set: the other two say how long a sprint is.
    expect(read(undated(world(7)), 5)).toMatchObject({ ratio: 1, points: 30 });
    expect(read(undated(world(7)), 5, { past: [10, 5, 5] })).toMatchObject({ ratio: 1 });
    expect(read(undated(world(7)), 5, { past: [5, 5, 5] })).toMatchObject({ ratio: 1 });
    expect(read(undated(world(21)), 15)).toMatchObject({ ratio: 1, points: 30 });
    const holiday = { ...DEFAULT_CADENCE, holidays: ["2026-09-16"] };
    const general = { general: true, cadence: holiday };
    expect(read(undated(world(14)), 10, general)).toMatchObject({ ratio: 0.9, points: 27 });
  });

  it("compares with a usual sprint when a past plan has nobody left in it", () => {
    // Off for 5 and 6 of the 10 days typed, in a sprint that had 5.
    const [next, velocity, context] = input(world(7), 5, { past: [10, 5, 5] });
    const first = context.plans?.find((p) => p.id === capacityPlanIdFor("s1")) as CapacityPlan;
    first.members = first.members.map((m, i) => ({ ...m, daysOff: 5 + i }));
    expect(pointsForecast(next, velocity, context)).toMatchObject({
      ratio: 1,
      points: 30,
      normal: { from: "usual" },
    });
  });

  it("counts fewer weeks as a shorter sprint, and says so", () => {
    // A general plan from before the sprints got longer, or a sprint with a week off.
    const cadence = { ...DEFAULT_CADENCE, sprintLengthDays: 21 };
    const shorter =
      "so the forecast counts a shorter sprint. If it isn't one, update the plan's sprint length.";
    for (const options of [{ general: true, cadence }, { cadence }]) {
      expect(read(world(21), 10, options)).toMatchObject({ ratio: 0.67, points: 20, days: 10 });
      expect(hint(world(21), 10, options)).toMatch(
        `The plan has 10 working days and the sprint's dates cover 15, ${shorter}`
      );
    }
    expect(hint(world(21), 10, { sprintId: null, cadence })).toMatch(
      `The plan has 10 working days and your last finished sprints had 15 on average, ${shorter}`
    );
    expect(hint(world(21), 8, { cadence })).toMatch(`dates cover 15, ${shorter}`);
    // A day or two fewer is a holiday, or some training.
    expect(hint(world(21), 13, { cadence })).not.toMatch(/sprint length/);
  });

  it("says why even when nobody has any days left", () => {
    const [plan, velocity, context] = input(world(7), 10, {});
    plan.members = plan.members.map((m) => ({ ...m, daysOff: 5 }));
    expect(pointsForecast(plan, velocity, context)).toMatchObject({ ratio: 0, points: 0 });
    expect(forecastHint(plan, velocity, context)).toBe(
      "The plan has 10 working days, but the sprint's dates cover 5, so the forecast counts 5."
    );
  });

  it("notices a holiday for a team that counts the last day too", () => {
    // Monday to Friday: 9 or 4 days by the dates, 10 or 5 as the team counts them.
    const holiday = { cadence: { ...DEFAULT_CADENCE, holidays: ["2026-09-16"] } };
    for (const [calendarDays, days, points] of [
      [11, 10, 27],
      [4, 5, 24],
    ]) {
      // World(4)'s Sprint 4 starts on 24 August.
      const cadence =
        calendarDays === 4
          ? { cadence: { ...DEFAULT_CADENCE, holidays: ["2026-08-26"] } }
          : holiday;
      for (const past of [[], [days, days, days]]) {
        expect(read(world(calendarDays), days, { past })).toMatchObject({ ratio: 1, points: 30 });
        expect(read(world(calendarDays), days - 1, { ...cadence, past })).toMatchObject({ points });
      }
      // The day over is counted on both sides, or on neither.
      expect(read(world(calendarDays), days - 1, { past: [days, days, days] })).toMatchObject({
        ratio: 1,
      });
      expect(read(world(calendarDays), days, { past: [days - 1, days, days - 1] })).toMatchObject({
        ratio: 1,
      });
    }
  });

  it("says when the forecast counts another length than the plan's", () => {
    const usual = "The forecast takes each person's availability";
    expect(hint(world(7), 10, { general: true })).toMatch(
      `The plan has 10 working days, but the sprint's dates cover 5, so the forecast counts 5. ${usual}`
    );
    expect(hint(world(7), 10, { sprintId: null })).toMatch(
      "The plan has 10 working days, but your last finished sprints had 5 on average, so the forecast counts 5."
    );
    expect(hint(world(7), 10, { past: [5, 5, 5] })).toBe(
      "The plan has 10 working days, but the sprint's dates cover 5, so the forecast counts 5."
    );
    // A holiday in the dates explains the 90%.
    const cadence = { ...DEFAULT_CADENCE, holidays: ["2026-09-16"] };
    expect(hint(world(14), 10, { general: true, cadence })).toMatch(/dates cover 9, so/);
    // Nothing to say about the last day, which changes nothing, or a length that was typed.
    for (const [sprints, days, options] of [
      [world(11), 10, { general: true }],
      [world(11), 10, { sprintId: null }],
      [world(11), 10, {}],
      [world(14), 8, { general: true }],
      [world(14), 10, {}],
    ] as const) {
      expect(hint(sprints, days, options)).toMatch(new RegExp(`^${usual}`));
    }
  });

  it("still notices a shorter or a longer sprint, and a holiday", () => {
    expect(read(world(14, 7), 5)).toMatchObject({ ratio: 0.5, points: 15, normal: { days: 10 } });
    expect(read(world(7, 14, 7), 10)).toMatchObject({ ratio: 2, points: 60, normal: { days: 5 } });
    expect(read(world(11, 21, 14), 15)).toMatchObject({ ratio: 1.5, points: 45 });
    // Sprint 4 starts on 14 September; its first Wednesday is a team holiday.
    const holiday = { ...DEFAULT_CADENCE, holidays: ["2026-09-16"] };
    expect(read(world(14), 9, { cadence: holiday })).toMatchObject({ ratio: 0.9, points: 27 });
    // One in a past sprint: that velocity was earned in fewer days.
    const before = { ...DEFAULT_CADENCE, holidays: ["2026-08-05"] };
    const out = read(world(14), 10, { cadence: before });
    expect(out).toMatchObject({ ratio: 1.03, points: 31 });
    expect(out.normal?.days).toBeCloseTo(29 / 3);
  });

  it("goes by the cadence when no finished sprint has real dates", () => {
    const sprints = world(7);
    const undated = (i: number) => {
      const at = { startDate: `2020-01-0${2 * i + 1}`, endDate: `2020-01-0${2 * i + 2}` };
      sprints[i] = { ...sprints[i], ...at };
    };
    const context = { plans: [], sprints, sprintId: "s4", cadence: DEFAULT_CADENCE };
    const dates = () =>
      forecastContext({ ...context, velocitySprintIds: ["s1", "s2", "s3"] }).dates;
    const week = { days: 5, full: 5 };
    undated(1);
    expect(dates()).toEqual({ sprint: week, past: [week, null, week] });
    undated(0);
    undated(2);
    expect(dates()).toEqual({ sprint: week, past: [null, null, null] });
    // The cadence's 10 days, and a sprint of the 5 typed.
    expect(read(sprints, 5)).toMatchObject({ ratio: 0.5, points: 15, normal: { days: 10 } });
    // The planned sprint's own placeholder dates: only the past counts.
    const planned = world(7);
    planned[3] = { ...planned[3], startDate: "2020-01-07", endDate: "2020-01-08" };
    expect(read(planned, 10)).toMatchObject({ ratio: 1, points: 30 });
  });

  it("counts the last day unless it is the next sprint's first", () => {
    type Dates = [startDate: string, endDate: string];
    const dates = ([startDate, endDate]: Dates) => ({ startDate, endDate });
    const days = (sprint: Dates, past: Dates[] = [], cadence = DEFAULT_CADENCE) =>
      comparableDays({ sprint: dates(sprint), past: past.map(dates) }, cadence);
    // On its own: Monday to Friday, Monday to Sunday, Monday to Monday; two weeks of each.
    for (const [end, read] of [
      ["2026-09-18", { days: 4, full: 5 }],
      ["2026-09-20", { days: 5, full: 5 }],
      ["2026-09-21", { days: 5, full: 5 }],
      ["2026-09-25", { days: 9, full: 10 }],
      ["2026-09-28", { days: 10, full: 10 }],
    ] as const) {
      expect(days(["2026-09-14", end])).toEqual({ sprint: read, past: [] });
    }
    // A bank holiday on Monday: Tuesday to Friday, or to the Monday the next one starts.
    const toFriday: Dates[] = [
      ["2026-08-31", "2026-09-04"],
      ["2026-09-07", "2026-09-11"],
    ];
    const toMonday: Dates[] = [
      ["2026-08-31", "2026-09-07"],
      ["2026-09-07", "2026-09-14"],
    ];
    expect(days(["2026-09-15", "2026-09-18"], toFriday).sprint).toEqual({ days: 3, full: 4 });
    expect(days(["2026-09-15", "2026-09-21"], toMonday).sprint).toEqual({ days: 4, full: 4 });
    // Ending in the middle of a week, it goes by the finished ones.
    expect(days(["2026-09-14", "2026-09-17"], toFriday).sprint).toEqual({ days: 3, full: 4 });
    expect(days(["2026-09-14", "2026-09-17"], toMonday).sprint).toEqual({ days: 3, full: 3 });
    // Unless the sprint after it is there to say.
    const [sprint, next] = [
      ["2026-09-14", "2026-09-17"],
      ["2026-09-17", "2026-09-25"],
    ].map((d) => dates(d as Dates));
    expect(
      comparableDays(
        { sprint, past: toFriday.map(dates), sprints: [sprint, next] },
        DEFAULT_CADENCE
      ).sprint
    ).toEqual({ days: 3, full: 3 });
    // A holiday comes off both, on the last day too.
    const off = (day: string) => ({ ...DEFAULT_CADENCE, holidays: [day] });
    const week: Dates = ["2026-09-14", "2026-09-18"];
    expect(days(week, [], off("2026-09-16")).sprint).toEqual({ days: 3, full: 4 });
    expect(days(week, [], off("2026-09-18")).sprint).toEqual({ days: 4, full: 4 });
    // Sunday to Thursday, for a team that works those days.
    const sunday = { ...DEFAULT_CADENCE, workingDays: [0, 1, 2, 3, 4] };
    expect(days(["2026-09-13", "2026-09-17"], [], sunday).sprint).toEqual({ days: 4, full: 5 });
    // No real dates, no days.
    expect(days(["2020-01-01", "2020-01-02"], toMonday).sprint).toBeNull();
    expect(comparableDays({ past: [undefined] }, DEFAULT_CADENCE)).toEqual({
      sprint: null,
      past: [null],
    });
  });

  it("takes one day off for a bank holiday, however the team dates its sprints", () => {
    // Sprint 4 starts a day late, on a Tuesday: 4 of 5 days, 9 of 10.
    const late = (calendarDays: number) => {
      const sprints = world(calendarDays);
      const [year, month, day] = sprints[3].startDate.split("-").map(Number);
      const startDate = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
      sprints[3] = { ...sprints[3], startDate };
      return sprints;
    };
    for (const [calendarDays, fromDates, usual, points] of [
      [4, 3, 4, 24],
      [7, 4, 5, 24],
      [11, 8, 9, 27],
      [14, 9, 10, 27],
    ]) {
      for (const past of [[], [usual, usual, usual]]) {
        // The plan as the page starts it, and with the days the team really has.
        for (const typed of [fromDates, calendarDays < 8 ? 4 : 9]) {
          expect(read(late(calendarDays), typed, { past })).toMatchObject({ points });
        }
        expect(hint(late(calendarDays), fromDates, { past }) ?? "").not.toMatch(/The plan has/);
      }
    }
  });

  it("says what the finished sprints really had", () => {
    // One-week Monday-to-Friday sprints with plans of 4 days, then a holiday: 4 of 5 days.
    const cadence = { ...DEFAULT_CADENCE, holidays: ["2026-08-26"] };
    expect(read(world(4), 3, { past: [4, 4, 4], cadence })).toMatchObject({
      ratio: 0.8,
      personDays: 7.2,
      normal: { from: "past", personDays: 9, lastDay: true },
    });
    expect(read(world(4), 3, { cadence })).toMatchObject({
      ratio: 0.8,
      days: 4,
      normal: { from: "usual", days: 5, lastDay: true },
    });
    // Two-week sprints, then one of a week.
    expect(read(world(14, 4), 4, { past: [10, 10, 10] })).toMatchObject({
      personDays: 9,
      normal: { personDays: 18, lastDay: true },
    });
  });

  it("keeps a finished sprint that was planned a week short", () => {
    // Sprint 3 lost a week: 5 of its 10 days.
    expect(read(world(14), 10, { past: [10, 10, 5] })).toMatchObject({
      ratio: 1.2,
      points: 36,
      normal: { personDays: 15 },
    });
  });

  it("keeps someone away who is off for the whole plan", () => {
    // Off for all 10 days typed, in a sprint of 15: not in for the other 5.
    const [next, velocity, context] = input(world(21), 10, {});
    next.members = Array.from({ length: 5 }, (_, i) => ({
      ...next.members[0],
      id: `m${i}`,
      daysOff: i === 0 ? 10 : 0,
    }));
    expect(pointsForecast(next, velocity, context)).toMatchObject({
      ratio: 0.8,
      points: 24,
      days: 15,
    });
  });

  /** Three finished sprints, the one planned (s4), and any after it. */
  const dated = (...dates: [startDate: string, endDate: string][]) =>
    dates.map(
      ([startDate, endDate], i): Sprint => ({
        id: `s${i + 1}`,
        name: `Sprint ${i + 1}`,
        startDate,
        endDate,
        pointsPlanned: 30,
        pointsCompleted: i < 3 ? 30 : undefined,
        status: i < 3 ? "completed" : "planned",
      })
    );

  it("keeps the team's own length typed into a longer sprint", () => {
    // Three weeks by the dates, one of them closed: the usual 10 days, or 5.
    const weekly = { ...DEFAULT_CADENCE, sprintLengthDays: 7 };
    for (const past of [[], [10, 10, 10]]) {
      expect(read(world(14, 21), 10, { past })).toMatchObject({ ratio: 1, points: 30, days: 10 });
    }
    expect(read(world(11, 18), 10)).toMatchObject({ ratio: 1, points: 30 });
    expect(read(world(7, 14), 5, { cadence: weekly })).toMatchObject({ ratio: 1, points: 30 });
    expect(hint(world(14, 21), 10)).toContain("so the forecast counts a shorter sprint");
    // The general plan standing in says nothing about this sprint.
    expect(read(world(14, 21), 10, { general: true })).toMatchObject({ ratio: 1.5, days: 15 });
    // And once that long sprint is a finished one.
    const after = dated(
      ["2026-11-16", "2026-11-30"],
      ["2026-11-30", "2026-12-14"],
      ["2026-12-14", "2027-01-04"],
      ["2027-01-04", "2027-01-18"]
    );
    expect(read(after, 10, { past: [10, 10, 10] })).toMatchObject({ ratio: 1, points: 30 });
  });

  it("follows a team that moves its sprints to another weekday", () => {
    // Friday to Thursday, then Monday to Friday: 10 days either way.
    const sprints = dated(
      ["2026-08-07", "2026-08-20"],
      ["2026-08-21", "2026-09-03"],
      ["2026-09-04", "2026-09-17"],
      ["2026-09-21", "2026-10-02"],
      ["2026-10-05", "2026-10-16"]
    );
    for (const list of [sprints, sprints.slice(0, 4)]) {
      for (const typed of [9, 10]) {
        expect(read(list, typed)).toMatchObject({ ratio: 1, points: 30, days: 10 });
      }
    }
  });

  it("counts the last day of a sprint cut short before a break", () => {
    // Monday to Monday, then to the Thursday before Easter: 9 of 10 days.
    const easter = { ...DEFAULT_CADENCE, holidays: ["2026-04-03", "2026-04-06"] };
    const toEaster = dated(
      ["2026-02-09", "2026-02-23"],
      ["2026-02-23", "2026-03-09"],
      ["2026-03-09", "2026-03-23"],
      ["2026-03-23", "2026-04-02"]
    );
    // The page starts the plan at 8, up to that Thursday.
    for (const typed of [8, 9]) {
      expect(read(toEaster, typed, { cadence: easter })).toMatchObject({ ratio: 0.9, points: 27 });
    }
    // To the Wednesday before Christmas, the next one starting in January: 8 of 10.
    const toChristmas = dated(
      ["2026-11-02", "2026-11-16"],
      ["2026-11-16", "2026-11-30"],
      ["2026-11-30", "2026-12-14"],
      ["2026-12-14", "2026-12-23"],
      ["2027-01-04", "2027-01-18"]
    );
    for (const typed of [7, 8]) {
      expect(read(toChristmas, typed)).toMatchObject({ ratio: 0.8, points: 24 });
    }
  });

  it("takes the page's own starting length for the full sprint, a whole week or not", () => {
    // Golden Week: four holidays leave 6 of the 10 days, and the page starts the plan at 5.
    const cadence = {
      ...DEFAULT_CADENCE,
      holidays: ["2026-04-29", "2026-05-04", "2026-05-05", "2026-05-06"],
    };
    const sprints = dated(
      ["2026-03-16", "2026-03-27"],
      ["2026-03-30", "2026-04-10"],
      ["2026-04-13", "2026-04-24"],
      ["2026-04-27", "2026-05-08"]
    );
    expect(read(sprints, 5, { cadence })).toMatchObject({ ratio: 0.6, points: 18, days: 6 });
    expect(hint(sprints, 5, { cadence }) ?? "").not.toMatch(/The plan has/);
  });

  it("gives a first sprint its last day too", () => {
    const [first] = world(11).slice(3);
    const alone = (typed: number) => {
      const plan = team(typed);
      const context = { plans: [plan], sprints: [first], sprintId: "s4", velocitySprintIds: [] };
      return pointsForecast(plan, null, forecastContext({ ...context, cadence: DEFAULT_CADENCE }));
    };
    expect(alone(9)).toMatchObject({ ratio: 1, points: null, days: 10 });
    expect(alone(8)).toMatchObject({ ratio: 0.9 });
  });

  it("explains a lower availability only against a usual sprint, with points to misread", () => {
    const part = team(10);
    expect(forecastHint(part, 30)).toMatch(/usual one/);
    expect(forecastHint(part, null)).toBeNull();
    // Someone away lowers the share, velocity or not.
    const away = { ...part, members: [part.members[0], { ...part.members[1], availability: 0 }] };
    expect(forecastHint(away, null)).toBe(
      "Someone at 0% counts as away this sprint, which lowers the points."
    );
    const past = ["s1", "s2", "s3"].map((id) => team(10, capacityPlanIdFor(id)));
    const context = { plans: past, velocitySprintIds: ["s1", "s2", "s3"] };
    expect(forecastHint(part, 30, context)).toBeNull();
  });
});
