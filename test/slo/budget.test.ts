import { describe, expect, it } from "vitest";
import {
  fitsDailyBudget,
  budgetHistory,
  budgetMinutes,
  budgetState,
  budgetStatus,
  incidentText,
  outlookText,
  rateText,
  weeklyTrend,
} from "@/lib/slo/budget";
import { addDaysIso } from "@/lib/sprints/release-forecast";
import type { SloBurn, SloDefinition } from "@/lib/stores/workspace-types";

const TODAY = "2026-12-22";
const SLO: SloDefinition = {
  id: "s",
  name: "checkout",
  sliDescription: "2xx",
  target: 0.999,
  windowDays: 30,
};
const ago = (n: number) => addDaysIso(TODAY, -n);
/** [days ago, minutes] pairs as burns. */
const burns = (...list: [number, number][]): SloBurn[] =>
  list.map(([n, errorMinutes], i) => ({ id: `b${i}`, sloId: "s", date: ago(n), errorMinutes }));
const state = (list: SloBurn[], slo: SloDefinition = SLO) => budgetState(slo, list, TODAY);
const say = (list: SloBurn[], slo = SLO) => outlookText(state(list, slo), (d) => d);

describe("the budget and what is used", () => {
  it("keeps 24-hour totals scoped to the date and service, retaining old records for correction", () => {
    const legacy = burns([0, 1430], [0, 20], [1, 1440]);
    const b = state(legacy, { ...SLO, windowDays: 1, target: 0.99 });
    expect(b.used).toBe(1440);
    expect(b.recent.rate).toBeCloseTo(100);
    expect(b.cappedDays).toEqual([TODAY]);
    expect(legacy[1].errorMinutes).toBe(20);
    expect(fitsDailyBudget({ sloId: "other", date: TODAY, errorMinutes: 1440 }, legacy)).toBe(true);
    expect(fitsDailyBudget({ sloId: "s", date: ago(1), errorMinutes: 0.01 }, legacy)).toBe(false);
    expect(fitsDailyBudget({ sloId: "s", date: TODAY, errorMinutes: 10 }, legacy.slice(0, 1))).toBe(
      true
    );
  });

  it("is the window's minutes the target allows", () => {
    expect(budgetMinutes(SLO)).toBeCloseTo(43.2, 9);
    expect(budgetMinutes({ target: 1, windowDays: 30 })).toBe(0);
    expect(budgetMinutes({ target: Number.NaN, windowDays: 30 })).toBe(0);
    expect(budgetMinutes({ target: 0.99, windowDays: -3 })).toBe(0);
  });

  it("counts exactly the window's days, today included", () => {
    expect(state(burns([0, 1], [29, 2], [30, 4])).used).toBe(3);
    expect(state(burns([0, 1], [29, 2], [30, 4])).usedAllTime).toBe(7);
  });

  it("reads tomorrow as today (another time zone) and leaves later dates out", () => {
    const s = state(burns([-1, 5], [-2, 100]));
    expect(s.used).toBe(5);
    expect(s.recent.minutesPerDay).toBeCloseTo(5 / 7, 9);
  });

  it("leaves out another SLO's burns, and values that aren't minutes", () => {
    const list = [
      ...burns([1, 5], [2, -5], [3, Number.NaN]),
      { id: "x", sloId: "other", date: ago(1), errorMinutes: 9 },
      { id: "y", sloId: "s", date: "not a date", errorMinutes: 9 },
    ];
    expect(state(list).used).toBe(5);
  });

  it("is burned at exactly the budget, whatever the float noise", () => {
    // 30 days at 99.9% is 43.20000000000004 in floating point.
    const s = state(burns([2, 43.2]));
    expect(s.burned).toBe(true);
    expect(s.leftPct).toBe(0);
  });

  it("reads a window over ten years as ten years, and doesn't run past the last date", () => {
    // One stored before the form refused it: this froze, then threw.
    const endless = { ...SLO, windowDays: 99_999_999 };
    const s = state(burns([1, 5]), endless);
    expect(s.budget).toBeCloseTo(3650 * 1.44, 6);
    expect(s.nextBack?.on).toBe(addDaysIso(TODAY, 3649));
  });

  it("a 100% target has no budget until an error burns it", () => {
    const none = { ...SLO, target: 1 };
    expect(state([], none)).toMatchObject({ noBudget: true, burned: false });
    expect(state(burns([0, 1]), none)).toMatchObject({ noBudget: false, burned: true });
    expect(state(burns([0, 1]), none).recent.rate).toBeNull();
    expect(say(burns([0, 1]), none)).toBeNull();
  });
});

describe("the outlook", () => {
  it("REGRESSION: four short incidents in three weeks don't read as one every day", () => {
    // The old forecast projected 0.0 of 43.2 minutes left within 9 days.
    const s = state(burns([20, 4], [14, 4], [8, 4], [2, 4]));
    expect(s.average.rate).toBeCloseTo(16 / 43.2, 6);
    expect(s.recent.rate).toBeCloseTo(4 / 7 / 1.44, 6);
    expect(s.runsOutOn).toBeNull();
    expect(say(burns([20, 4], [14, 4], [8, 4], [2, 4]))).toBe(
      "At the pace of the last 7 days, the budget lasts."
    );
  });

  it("a burn rate of 1 uses all of it in exactly one window, 2 in half", () => {
    // Nothing older to leave the window: 99% over 10 days is 144 minutes, 14.4 a day.
    const slo = { ...SLO, target: 0.99, windowDays: 10 };
    const at = (perDay: number) => state(burns([0, perDay * 7]), slo);
    expect(at(14.4).recent.rate).toBeCloseTo(1, 9);
    expect(at(28.8).recent.rate).toBeCloseTo(2, 9);
    expect(at(28.8).burned).toBe(true);
  });

  it("names the day it runs out, counting what leaves the window on the way", () => {
    // 2 a day for the last 7 days (1.4×): 14 used, and 2 more a day passes
    // 43.2 on day 15 (14 + 30).
    const list = burns(...Array.from({ length: 7 }, (_, i) => [i, 2] as [number, number]));
    expect(state(list).runsOutOn).toBe(addDaysIso(TODAY, 15));
    expect(say(list)).toBe(
      `At the pace of the last 7 days, it runs out around ${addDaysIso(TODAY, 15)}.`
    );
    // 20 more minutes that leave tomorrow change nothing; 20 that stay two
    // more weeks bring it to day 5 (20 + 14 + 10).
    expect(state([...list, ...burns([29, 20])]).runsOutOn).toBe(addDaysIso(TODAY, 15));
    expect(state([...list, ...burns([15, 20])]).runsOutOn).toBe(addDaysIso(TODAY, 5));
  });

  it("lasts below 1× with nothing older, whichever of the 7 days the incident was on", () => {
    for (const day of [0, 3, 6]) {
      expect(state(burns([day, 10])).recent.rate).toBeCloseTo(0.992, 3);
      expect(state(burns([day, 10])).runsOutOn).toBeNull();
    }
    expect(state(burns([0, 10.2])).runsOutOn).not.toBeNull();
  });

  it("a burned budget says by how much, and when errors leaving bring it back", () => {
    const list = burns([25, 30], [3, 20]);
    const s = state(list);
    expect(s.left).toBeCloseTo(-6.8, 6);
    // The 30 minutes from 25 days ago leave 30 days after they happened.
    expect(s.recoversOn).toBe(addDaysIso(TODAY, 5));
    expect(say(list)).toBe(
      `Over budget by 6.8 min. With no new errors, there is budget again on ${addDaysIso(TODAY, 5)}.`
    );
  });

  it("a quiet week says what comes back next", () => {
    expect(say(burns([25, 12], [10, 3]))).toBe(
      `No errors logged in the last 7 days. 12.0 min comes back on ${addDaysIso(TODAY, 5)}, when older errors leave the window.`
    );
  });

  it("says nothing before the first error, and reads a one-day window", () => {
    expect(say([])).toBeNull();
    const slo = { ...SLO, target: 0.99, windowDays: 1 };
    expect(say(burns([0, 5]), slo)).toBe("At the pace of today, the budget lasts.");
  });

  it("writes rates without hiding a small one", () => {
    expect([rateText(null), rateText(0), rateText(0.01), rateText(2.34)]).toEqual([
      "—",
      "0×",
      "under 0.1×",
      "2.3×",
    ]);
  });
});

describe("the chart's days and the weekly trend", () => {
  it("falls when old errors leave the window", () => {
    const slo = { ...SLO, windowDays: 7 };
    const h = budgetHistory([slo], burns([10, 5], [2, 1]), TODAY);
    // Seven days of history for a 7-day window, every day present.
    expect(h.map((d) => d.date)).toEqual([6, 5, 4, 3, 2, 1, 0].map(ago));
    // Budget 10.08: 5 is 49.6%, gone from 3 days ago (10 − 7), then 1 is 9.9%.
    expect(h.map((d) => d.used.s)).toEqual([49.6, 49.6, 49.6, 0, 9.9, 9.9, 9.9]);
  });

  it("leaves out SLOs without a budget, and is empty with nothing logged", () => {
    expect(budgetHistory([{ ...SLO, target: 1 }], burns([1, 5]), TODAY)).toEqual([]);
    expect(budgetHistory([SLO], [], TODAY)).toEqual([]);
  });

  it("reads weeks, quiet ones as 0, never single incidents", () => {
    const rising = burns(
      ...Array.from({ length: 12 }, (_, i) => [7 * i, 12 - i] as [number, number])
    );
    expect(weeklyTrend("s", rising, TODAY)).toBe("up");
    // Twelve growing incidents inside two weeks aren't twelve weeks of trend.
    const burst = burns(...Array.from({ length: 12 }, (_, i) => [i, 12 - i] as [number, number]));
    expect(weeklyTrend("s", burst, TODAY)).toBeNull();
  });
});

/**
 * RI-8: a red "Error budget alert" at 31% left stood beside "the budget
 * lasts", and 51% left read "Healthy" beside "it runs out around 31 Dec".
 * One rule now gives the label, the colour and the alert, from the same
 * outlook the sentence is written from.
 */
describe("what the budget's label says (RI-8)", () => {
  it("no alert under half left while the budget lasts", () => {
    // 30 of 43.2 minutes used, almost all of it weeks ago: 30.6% left.
    const s = state(burns([12, 10], [16, 10], [20, 9.5], [2, 0.5]));
    expect(s.leftPct).toBeCloseTo(30.6, 1);
    expect(say(burns([12, 10], [16, 10], [20, 9.5], [2, 0.5]))).toMatch(/the budget lasts\.$/);
    expect(budgetStatus(s)).toEqual({ label: "Under half left", tone: "neutral", alert: false });
  });

  it("no alert at a burn rate of 0", () => {
    const s = state(burns([12, 7.4], [16, 7.3], [20, 7.3]));
    expect(s.leftPct).toBeCloseTo(49.1, 1);
    expect(budgetStatus(s)).toMatchObject({ label: "Under half left", alert: false });
  });

  it("At risk when the pace uses it up, however much is left, and names one big incident", () => {
    const s = state(burns([3, 21]));
    expect(s.leftPct).toBeCloseTo(51.4, 1);
    expect(s.runsOutOn).not.toBeNull();
    expect(budgetStatus(s)).toEqual({ label: "At risk", tone: "warning", alert: true });
    expect(incidentText(s, (d) => d)).toBe(
      "One incident, on 2026-12-19, used 49% of the budget: review it."
    );
  });

  it("names an incident from a fifth of the budget on, and only one in the window", () => {
    expect(incidentText(state(burns([3, 8.6])), (d) => d)).toBeNull();
    expect(incidentText(state(burns([3, 8.7])), (d) => d)).toContain("used 20% of the budget");
    expect(incidentText(state(burns([40, 30])), (d) => d)).toBeNull();
    // Two smaller ones on one day are two incidents, not one.
    expect(incidentText(state(burns([3, 8], [3, 8])), (d) => d)).toBeNull();
    // A target of 100% has no budget to take a share of.
    expect(incidentText(state(burns([3, 8]), { ...SLO, target: 1 }), (d) => d)).toBeNull();
  });

  it("a spent budget stays red, and no budget at all stays a warning", () => {
    expect(budgetStatus(state(burns([2, 50])))).toEqual({
      label: "Budget burned",
      tone: "danger",
      alert: true,
    });
    expect(budgetStatus(state([], { ...SLO, target: 1 }))).toEqual({
      label: "No error budget",
      tone: "warning",
      alert: true,
    });
    expect(budgetStatus(state([]))).toEqual({ label: "Healthy", tone: "good", alert: false });
  });

  it("label, alert and outlook never disagree", () => {
    // Every mix of up to three incidents over the window, a few sizes each.
    const days = [0, 3, 6, 7, 15, 28];
    const sizes = [2, 9, 20, 30];
    const one = days.flatMap((d) => sizes.map((m): [number, number] => [d, m]));
    const mixes: [number, number][][] = [
      [],
      ...one.map((a) => [a]),
      ...one.flatMap((a) => one.map((b) => [a, b])),
    ];
    for (const mix of mixes) {
      const s = state(burns(...mix));
      const { label, alert } = budgetStatus(s);
      const text = outlookText(s, (d) => d) ?? "";
      expect(alert, JSON.stringify(mix)).toBe(/runs out around|Over budget|All of it/.test(text));
      if (label === "Healthy" || label === "Under half left") {
        expect(text).not.toMatch(/runs out|Over budget|All of it/);
      }
      if (label === "At risk") expect(text).toMatch(/runs out around/);
    }
  });
});
