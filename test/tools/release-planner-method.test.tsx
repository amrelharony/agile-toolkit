/**
 * Release Planner: what the forecast is read from. The date a sprint ends,
 * the sprints replayed, the team's days off ahead, what is left of a
 * story-map slice, an epic nobody has split, a start that has passed and the
 * expected change of an item count.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const prompted = vi.hoisted(() => ({ prompts: [] as { prompt: string }[] }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    prompted.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { ReleasePlannerClient } from "@/app/(tools)/release-planner/release-planner-client";
import {
  EMPTY_CONFIG,
  normalizeConfig,
  useReleasePlannerStore,
} from "@/app/(tools)/release-planner/store";
import {
  backlogScope,
  sliceLeft,
  storyMapSlices,
} from "@/app/(tools)/release-planner/scope-source";
import { featureRows, usualEpicSize } from "@/app/(tools)/release-planner/throughput";
import { effectiveStartDate, replayedSprints } from "@/app/(tools)/release-planner/velocity-source";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { datesAfter } from "@/lib/sprints/next-sprint";
import {
  addDaysIso,
  chanceWithin,
  daysOffAhead,
  deliverableIn,
  finishDate,
  periodShares,
  simulateRelease,
  sprintsUntil,
} from "@/lib/sprints/release-forecast";
import {
  featuresAfterChange,
  throughputForecast,
  weeksUntil,
} from "@/lib/sprints/throughput-forecast";
import { CEREMONY_CADENCE_ID, emptyWorkspace } from "@/lib/stores/workspace-types";
import type { Sprint, Story, StoryMap } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const EIGHT = [18, 22, 19, 25, 21, 17, 23, 20];

/** Finished two-week sprints, Monday to Friday, back to back from 5 January 2026. */
const sprints = (points: number[], length = 14): Sprint[] =>
  points.map((p, i) => ({
    id: `s${i + 1}`,
    name: `Sprint ${i + 1}`,
    startDate: addDaysIso("2026-01-05", i * length),
    endDate: addDaysIso("2026-01-05", i * length + length - 3),
    pointsPlanned: p,
    pointsCompleted: p,
    status: "completed",
  }));
const story = (id: string, extra: Partial<Story> = {}): Story => ({
  id,
  title: id,
  status: "backlog",
  ...extra,
});
const epic = (id: string, title: string) => ({
  id,
  title,
  startQuarter: "Q1",
  endQuarter: "Q2",
  progress: 0,
});

const config = () => useReleasePlannerStore.getState().config;
const show = (cfg: Partial<typeof EMPTY_CONFIG>, workspace: object = {}) => {
  useReleasePlannerStore.setState({ config: { ...EMPTY_CONFIG, ...cfg } });
  useWorkspaceStore.setState({ ...emptyWorkspace, ...workspace });
  return render(<ReleasePlannerClient />);
};
const markdown = () => screen.getByTestId("export-markdown").textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 4, 9)); // Monday 4 January 2027
});
afterEach(() => vi.useRealTimers());

describe("a target on a sprint's last working day", () => {
  it("counts that sprint", () => {
    // The running sprint ends on Friday 15 January; four more end on Friday 12 March.
    const start = "2027-01-18";
    const forecast = simulateRelease(80, EIGHT)!;
    const chance = (target: string) => chanceWithin(forecast, sprintsUntil(start, target, 14));
    expect(sprintsUntil(start, "2027-03-11", 14)).toBe(3);
    for (const day of ["2027-03-12", "2027-03-13", "2027-03-14", "2027-03-15"]) {
      expect(sprintsUntil(start, day, 14)).toBe(4);
    }
    // It used to be 0% on the Friday and 72% on the Saturday.
    expect(chance("2027-03-12")).toBeCloseTo(0.72, 1);
    expect(chance("2027-03-12")).toBe(chance("2027-03-15"));
  });

  it("agrees with the date to commit to, whichever day is asked about", () => {
    // 85% sure by the target exactly when the P85 date is on or before it.
    for (const scope of [55, 80, 130]) {
      const f = simulateRelease(scope, EIGHT)!;
      const p85 = finishDate("2027-01-04", f.p85!, 14);
      for (let d = 0; d < 130; d++) {
        const target = addDaysIso("2027-01-04", d);
        const sure = chanceWithin(f, sprintsUntil("2027-01-04", target, 14)) >= 0.85;
        expect([target, sure]).toEqual([target, p85 <= target]);
      }
    }
  });

  it("agrees with ten sprints made in the app", () => {
    let at = { startDate: "2027-01-04", endDate: "2027-01-18" };
    for (let i = 1; i < 10; i++) at = datesAfter(at, { cycleDays: 14 })!;
    expect(at).toEqual({ startDate: "2027-05-10", endDate: "2027-05-24" });
    expect(finishDate("2027-01-04", 10, 14)).toBe("2027-05-21");
  });

  it("follows the team's own week and holidays", () => {
    const week = { workingDays: [0, 1, 2, 3, 4], holidays: ["2027-01-14"] };
    // Sunday to Thursday, with the last Thursday off.
    expect(finishDate("2027-01-03", 1, 14, week)).toBe("2027-01-13");
    expect(sprintsUntil("2027-01-03", "2027-01-13", 14, week)).toBe(1);
    expect(sprintsUntil("2027-01-03", "2027-01-12", 14, week)).toBe(0);
    // A fortnight nobody works still ends.
    const off = {
      workingDays: [1, 2, 3, 4, 5],
      holidays: Array.from({ length: 14 }, (_, i) => addDaysIso("2027-01-04", i)),
    };
    expect(finishDate("2027-01-04", 1, 14, off)).toBe("2027-01-17");
  });

  it("does the same by weeks", () => {
    // Four working weeks to Friday 29 January, not three.
    expect(weeksUntil("2027-01-04", "2027-01-29")).toBe(4);
    const by = (target: string) =>
      throughputForecast({
        samples: [4, 6, 3, 5, 5, 4, 6, 5],
        items: 18,
        start: "2027-01-04",
        target,
      });
    expect(by("2027-01-29").when!.chance).toBe(by("2027-02-01").when!.chance);
    expect(by("2027-01-29").when!.chance).toBeGreaterThan(0.7);
    expect(by("2027-01-28").when!.chance).toBeLessThan(0.05);
  });
});

describe("the sprints it replays", () => {
  const CHANGED = [9, 10, 12, 11, 9, 10, 12, 10, 11, 9, 10, 12, 28, 32, 30, 29, 31, 30];

  it("are the last ten, named, until the page is told otherwise", () => {
    show(
      { scopeSource: "typed", backlogSize: 300, startDate: "2027-01-04" },
      { sprints: sprints(CHANGED) }
    );
    expect(screen.getByText(/^The last 10 of 18 completed sprints/)).toHaveTextContent(
      "The last 10 of 18 completed sprints, oldest first: 11, 9, 10, 12, 28, 32, 30, 29, 31, 30"
    );
    // Every sprint ever closed said 21.
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(/\(16 sprints\)/);
    expect(markdown()).toContain(
      "the last 10 of 18 completed sprints (Sprint 9, Sprint 10 … Sprint 18)"
    );

    const window = screen.getByLabelText("Sprints to replay");
    fireEvent.change(window, { target: { value: "6" } });
    expect(config().velocityWindow).toBe(6);
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(/\(11 sprints\)/);
    fireEvent.change(window, { target: { value: "all" } });
    expect(config().velocityWindow).toBe("all");
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(/\(21 sprints\)/);
    fireEvent.change(window, { target: { value: "10" } });
    expect(config().velocityWindow).toBeUndefined();
  });

  it("offer only the windows that differ", () => {
    const options = () =>
      within(screen.getByLabelText("Sprints to replay"))
        .getAllByRole("option")
        .map((o) => o.textContent);
    const { unmount } = show({}, { sprints: sprints(EIGHT) });
    expect(options()).toEqual(["The last 6", "All 8"]);
    const window = screen.getByLabelText("Sprints to replay");
    expect(window).toHaveValue("all");
    fireEvent.change(window, { target: { value: "6" } });
    expect(config().velocityWindow).toBe(6);
    // Back to all 8: the usual ten, not every sprint for good.
    fireEvent.change(window, { target: { value: "all" } });
    expect(config().velocityWindow).toBeUndefined();
    unmount();

    show({}, { sprints: sprints(CHANGED) });
    expect(options()).toEqual([
      "The 6 since the pace changed",
      "The last 6",
      "The last 10",
      "All 18",
    ]);
  });

  it("say when the pace changed among them, and can leave out the ones before", async () => {
    // 9 to 12 points for twelve sprints, then 28 to 32 for six.
    show(
      { scopeSource: "typed", backlogSize: 300, startDate: "2027-01-04" },
      { sprints: sprints(CHANGED) }
    );
    const note = screen.getByText(/^The pace rose from about/);
    expect(note).toHaveTextContent(
      "The pace rose from about 10.4 to 30 points a sprint at Sprint 13, and this replays the sprints before it too."
    );
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(/\(16 sprints\)/);

    fireEvent.click(screen.getByRole("button", { name: "Replay only the 6 since" }));
    expect(config().velocityWindow).toBe("change");
    expect(screen.getByLabelText("Sprints to replay")).toHaveValue("change");
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(/\(11 sprints\)/);
    expect(
      screen.getByText(
        "Only the sprints since the pace rose from about 10.4 to 30 points a sprint at Sprint 13."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Replay only/ })).toBeNull();
    // The button went with its note: the keyboard goes to the list it changed.
    await waitFor(() => expect(screen.getByLabelText("Sprints to replay")).toHaveFocus());
  });

  it("wait for four at the new pace before leaving the others out", () => {
    // Halved three sprints ago.
    const halved = sprints([30, 29, 31, 30, 28, 15, 14, 16]);
    show(
      { scopeSource: "typed", backlogSize: 80, startDate: "2027-01-04", velocityWindow: "change" },
      { sprints: halved }
    );
    expect(screen.getByText(/^The pace fell from about/)).toHaveTextContent(
      "The pace fell from about 29.6 to 15 points a sprint at Sprint 6, and this replays the sprints before it too. Close 1 more sprint to forecast from the new pace alone."
    );
    expect(screen.getByLabelText("Sprints to replay")).toHaveValue("all");
    expect(screen.queryByRole("button", { name: /^Replay only/ })).toBeNull();

    const four = replayedSprints(
      [...halved, { ...halved[7], id: "s9", startDate: "2026-04-27", endDate: "2026-05-08" }],
      "change",
      DEFAULT_CADENCE
    );
    expect(four.points).toEqual([15, 14, 16, 16]);
    expect(four.change).toMatchObject({ sprintId: "s6", since: 4 });
  });

  it("say nothing of a steady pace, or of shorter sprints at the same one", () => {
    expect(replayedSprints(sprints(EIGHT), "change", DEFAULT_CADENCE)).toMatchObject({
      points: EIGHT,
      change: null,
    });
    // 30 points in two weeks, then 15 in one: the same points a day.
    const shorter = [
      ...sprints([30, 29, 31, 30, 28, 32]),
      ...sprints([15, 14, 16, 15, 14, 16], 7).map((s, i) => ({
        ...s,
        id: `w${i}`,
        startDate: addDaysIso("2026-03-30", i * 7),
        endDate: addDaysIso("2026-03-30", i * 7 + 4),
      })),
    ];
    expect(replayedSprints(shorter, 10, DEFAULT_CADENCE).change).toBeNull();
  });

  it("offer no choice when there are six or fewer", () => {
    show({}, { sprints: sprints([20, 22, 18, 24]) });
    expect(screen.getByText(/^4 completed sprints/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Sprints to replay")).toBeNull();
  });

  it("keep only a window the page offers", () => {
    expect(normalizeConfig({ velocityWindow: 20 }).velocityWindow).toBe(20);
    expect(normalizeConfig({ velocityWindow: "all" }).velocityWindow).toBe("all");
    expect(normalizeConfig({ velocityWindow: "change" }).velocityWindow).toBe("change");
    expect(normalizeConfig({ velocityWindow: 7 }).velocityWindow).toBeUndefined();
    expect(normalizeConfig({ velocityWindow: null }).velocityWindow).toBeUndefined();
  });

  it("are put on the plan's length when theirs differ", () => {
    const mixed = sprints([30, 30, 30, 30]).concat({
      ...sprints([15])[0],
      id: "short",
      name: "Short",
      startDate: "2026-03-02",
      endDate: "2026-03-06",
    });
    expect(replayedSprints(mixed, 10, DEFAULT_CADENCE)).toMatchObject({
      points: [30, 30, 30, 30, 30],
      at: { days: 10, shortest: 5, longest: 10 },
    });
    show({ scopeSource: "typed", backlogSize: 100 }, { sprints: mixed });
    expect(
      screen.getByText("Each counted at 10 working days; they ran 5 to 10.")
    ).toBeInTheDocument();
  });

  it("are as long as the team ran them, whatever the cadence says", () => {
    // Three-week sprints brought in from a tracker; nobody set the cadence.
    show(
      { scopeSource: "typed", backlogSize: 80, startDate: "2027-01-04" },
      { sprints: sprints([20, 20, 20, 20], 21) }
    );
    expect(screen.getByLabelText("Sprint length")).toHaveAttribute("placeholder", "21");
    expect(
      screen.getByText("21 days, as your sprints have run. The cadence says 14.")
    ).toBeInTheDocument();
    // Four of them from 4 January, not four fortnights (26 February).
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(
      "Plan for Mar 26, 2027 (4 sprints). At this P85 threshold, 10,000 of 10,000 runs (100%) finish all 80 points."
    );
    expect(markdown()).toContain("| Sprint length | 21 days (as the team's sprints have run) |");
  });
});

/** The team's cadence as the workspace keeps it. */
const week = (patch: Partial<typeof DEFAULT_CADENCE>) => ({
  ceremonyCadences: [{ id: CEREMONY_CADENCE_ID, ...DEFAULT_CADENCE, ...patch }],
});
/** The working days from `from` to `to`, both included. */
const off = (from: string, to: string) => {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDaysIso(d, 1)) {
    if (![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) days.push(d);
  }
  return days;
};
const CLOSED = off("2026-12-24", "2027-01-01");

/**
 * A past sprint that lost days to a holiday is put on a full sprint, so a
 * closure ahead has to come out of the plan. It did not: 200 points were
 * "very likely" by a date the calendar leaves 63 working days for.
 */
describe("the team's days off ahead", () => {
  /** Ten two-week sprints from Monday 15 June 2026; the one in August had five days off. */
  const TEN = [30, 28, 31, 29, 16, 30, 28, 31, 29, 32].map(
    (p, i): Sprint => ({
      ...sprints([p])[0],
      id: `t${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: addDaysIso("2026-06-15", i * 14),
      endDate: addDaysIso("2026-06-15", i * 14 + 11),
    })
  );
  const holidays = [...off("2026-08-10", "2026-08-14"), ...CLOSED];
  const plan = (patch: object = {}) => {
    vi.setSystemTime(new Date(2026, 10, 2, 9));
    return show(
      {
        scopeSource: "typed",
        backlogSize: 200,
        startDate: "2026-11-02",
        targetDate: "2027-02-05",
        ...patch,
      },
      { sprints: TEN, ...week({ holidays }) }
    );
  };

  it("take their share out of the sprints they fall in", () => {
    // 21 December to 3 January loses seven of ten days, and later ones are whole.
    expect(
      periodShares("2026-11-23", 14, { workingDays: [1, 2, 3, 4, 5], holidays: CLOSED })
    ).toEqual([1, 1, expect.closeTo(0.3, 10)]);
    // Days off before the start, or on a weekend, take nothing.
    expect(
      periodShares("2027-01-04", 14, {
        workingDays: [1, 2, 3, 4, 5],
        holidays: [...CLOSED, "2027-01-09"],
      })
    ).toEqual([]);
    // Two weeks nobody works deliver nothing and still pass.
    const shut = { workingDays: [1, 2, 3, 4, 5], holidays: off("2027-01-04", "2027-01-15") };
    expect(periodShares("2027-01-04", 14, shut)).toEqual([0]);
    const f = simulateRelease(40, [20, 20, 20, 20], { shares: [0] })!;
    expect([f.p50, f.p95]).toEqual([3, 3]);
    // Parts of a sprint add up: 12 less 12 × 0.7 and 12 × 0.3 leaves 2e-15, not a third sprint.
    expect(simulateRelease(12, [12, 12, 12, 12], { shares: [0.7, 0.3] })!.p95).toBe(2);
    // What fits before a date loses the same share.
    expect(deliverableIn([20, 20, 20, 20], 3, { shares: [1, 0.3] })).toEqual({ p50: 46, p85: 46 });
  });

  it("make a date the closure rules out unlikely, and say what they took", () => {
    plan();
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(
      "Very unlikely: almost no run finishes all 200 points by Feb 5, 2027. To reach the P85 threshold, plan for Feb 19, 2027"
    );
    expect(markdown()).toMatch(/\| [^|]*P85[^|]* \| 8 \| Feb 19, 2027 \|/);
    const note = "Holidays ahead are taken out: 7 working days (Dec 24, 2026 to Jan 1, 2027).";
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(markdown()).toContain(
      "| Holidays ahead | 7 working days (Dec 24, 2026 to Jan 1, 2027), taken out |"
    );
    expect(prompted.prompts[0].prompt).toContain(note);
  });

  it("leave a plan without any as it was", () => {
    vi.setSystemTime(new Date(2026, 10, 2, 9));
    show(
      {
        scopeSource: "typed",
        backlogSize: 200,
        startDate: "2026-11-02",
        targetDate: "2027-02-05",
      },
      { sprints: TEN, ...week({ holidays: off("2026-08-10", "2026-08-14") }) }
    );
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(
      /^Likely: a 99% chance of finishing all 200 points/
    );
    expect(screen.queryByText(/^Holidays ahead/)).toBeNull();
    expect(markdown()).not.toContain("Holidays ahead");
  });

  it("count in weeks as well: a closed week finishes nothing", () => {
    const by = (calendarHolidays: string[]) =>
      throughputForecast({
        samples: [4, 6, 3, 5, 5, 4, 6, 5],
        items: 18,
        start: "2026-12-07",
        target: "2027-01-15",
        calendar: { workingDays: [1, 2, 3, 4, 5], holidays: calendarHolidays },
      });
    const [open, shut] = [by([]), by(CLOSED)];
    // Two of the third week's five days, then all of the fourth.
    expect(open.when!.dates.p85).toBe("2027-01-08");
    expect(shut.when!.dates.p85).toBe("2027-01-15");
    expect(open.howMany!.p50 - shut.howMany!.p50).toBeGreaterThanOrEqual(6);
    expect(open.daysOff).toBeNull();
    expect(shut.daysOff).toEqual({
      days: 7,
      text: "7 working days (Dec 24, 2026 to Jan 1, 2027)",
    });
  });

  it("are named, up to three breaks", () => {
    const calendar = {
      workingDays: [1, 2, 3, 4, 5],
      holidays: [...CLOSED, "2027-02-01", "2027-02-15", "2027-03-01", "2027-03-15"],
    };
    expect(daysOffAhead("2026-12-01", "2027-02-01", calendar)?.text).toBe(
      "8 working days (Dec 24, 2026 to Jan 1, 2027 and Feb 1, 2027)"
    );
    expect(daysOffAhead("2026-12-01", "2027-04-01", calendar)?.text).toBe(
      "11 working days (Dec 24, 2026 to Jan 1, 2027, Feb 1, 2027, Feb 15, 2027 and 2 more breaks)"
    );
    expect(daysOffAhead("2027-01-02", "2027-01-31", calendar)).toBeNull();
    // A holiday on a Saturday takes nothing, so it isn't named.
    const saturday = { workingDays: [1, 2, 3, 4, 5], holidays: ["2027-01-23", "2027-02-01"] };
    expect(daysOffAhead("2027-01-04", "2027-02-28", saturday)?.text).toBe(
      "1 working day (Feb 1, 2027)"
    );
  });
});

describe("what the page says of its own numbers", () => {
  /** Seven two-week sprints of about 30, then three of one week at about 15. */
  const SHORTER = [30, 28, 31, 29, 32, 30, 31, 15, 14, 16].map((p, i): Sprint => {
    const from = i < 7 ? i * 14 : 98 + (i - 7) * 7;
    return {
      ...sprints([p])[0],
      id: `m${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: addDaysIso("2026-07-06", from),
      endDate: addDaysIso("2026-07-06", from + (i < 7 ? 11 : 4)),
    };
  });

  it("counts the velocity at the length the forecast runs on", () => {
    vi.setSystemTime(new Date(2026, 10, 2, 9));
    show(
      { scopeSource: "typed", backlogSize: 150, startDate: "2026-11-02", sprintLengthDays: 14 },
      { sprints: SHORTER }
    );
    // The last three finished 15, 14 and 16 in a week each: 30 in two.
    expect(
      screen.getByText(
        "30 points per sprint of 10 working days, at the pace of the last 3 sprints."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("per sprint of 10 working days, last 3 sprints")).toBeInTheDocument();
    expect(markdown()).toContain("| Velocity | 30 points per sprint of 10 working days, at the");
    expect(prompted.prompts[0].prompt).toContain(
      "Average Velocity: 30 pts/sprint (the last 3 sprints, each counted as a sprint of 10 working days, as the Release Planner shows it)"
    );
  });

  it("warns of the same change in pace on the card and in the analysis", () => {
    const points = [28, 29, 33, 21, 32, 29, 26, 38, 29, 29, 37, 23, 31, 18, 20, 19, 23, 21];
    show(
      { scopeSource: "typed", backlogSize: 80, startDate: "2027-01-04" },
      { sprints: sprints(points) }
    );
    const pace = "fell from about 29.6 to 20.2 points a sprint";
    expect(screen.getByText(/^The pace fell from about/)).toHaveTextContent(
      `The pace ${pace} at Sprint 14, and this replays the sprints before it too.`
    );
    const analysis = screen.getByRole("heading", { name: "Change in pace" }).parentElement!;
    expect(analysis).toHaveTextContent(
      `At Sprint 14 the pace ${pace}, so the forecast mixes the old pace with the new one.`
    );
    fireEvent.click(screen.getByRole("button", { name: "Replay only the 5 since" }));
    expect(analysis).toHaveTextContent(
      `At Sprint 14 the pace ${pace}. The forecast replays only the sprints since.`
    );
  });

  it("passes on how rough a short history is, wherever it is shared", () => {
    show({
      scopeSource: "typed",
      backlogSize: 80,
      velocitySource: "manual",
      velocityInput: "20, 21, 20, 22",
      startDate: "2027-01-04",
      targetDate: "2027-03-01",
    });
    const note =
      "With 4 sprints of history, the next one has about a 60% chance of falling within what you've seen, so treat the 85% and 95% answers as rough.";
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(markdown()).toContain(note);
    expect(prompted.prompts[0].prompt).toContain(note);

    act(() =>
      useReleasePlannerStore.setState({
        config: {
          ...EMPTY_CONFIG,
          mode: "items",
          throughputSource: "typed",
          throughputInput: "4, 6, 3, 5",
          itemsSource: "typed",
          itemsCount: 20,
          startDate: "2027-01-04",
        },
      })
    );
    expect(markdown()).toContain(note.replace("4 sprints", "4 weeks"));
  });
});

describe("a start that has passed", () => {
  it("gives way to today, and the page says so", () => {
    vi.setSystemTime(new Date(2027, 0, 25, 9));
    show({
      scopeSource: "typed",
      backlogSize: 80,
      velocitySource: "manual",
      velocityInput: EIGHT.join(", "),
      startDate: "2027-01-04",
    });
    expect(screen.getByLabelText("Start")).toHaveValue("2027-01-25");
    expect(
      screen.getByText("The start you set, Jan 4, 2027, has passed, so this is today.")
    ).toBeInTheDocument();
    // Five sprints from 25 January; it said 15 March, from three weeks before.
    expect(screen.getByTestId("release-verdict")).toHaveTextContent("Plan for Apr 2, 2027");
    expect(markdown()).toContain(
      "| Start | Jan 25, 2027 (today; the start set for Jan 4, 2027 has passed) |"
    );
  });
});

describe("a start inside a sprint that ended and was never closed", () => {
  const open: Sprint = {
    ...sprints([20])[0],
    id: "open",
    startDate: "2026-11-02",
    endDate: "2026-11-13",
    status: "active",
  };

  it("has passed too", () => {
    const start = (today: string) =>
      effectiveStartDate("2026-11-04", [open], { today, typedScope: true });
    // While it runs, a start inside it is a choice; the day after it isn't.
    expect(start("2026-11-13")).toEqual({ date: "2026-11-04", from: "user" });
    expect(start("2026-11-14")).toMatchObject({ expired: "2026-11-04" });
    // On 23 December it planned from 2 November, for dates already gone.
    expect(start("2026-12-23")).toEqual({
      date: "2026-12-23",
      from: "today",
      expired: "2026-11-04",
    });
  });
});

describe("a story-map slice", () => {
  const sent = (id: string, estimate: string, targetId?: string) => ({
    id,
    title: id,
    description: "",
    color: "",
    estimate,
    ...(targetId
      ? { sentTo: [{ route: "backlog-story" as const, targetId, at: "2026-11-02T09:00:00.000Z" }] }
      : {}),
  });
  const MAP: StoryMap = {
    id: "story-mapper:current",
    steps: [{ id: "a", name: "Buy" }],
    slices: [
      {
        id: "mvp",
        name: "MVP",
        cards: {
          a: [
            sent("c1", "8", "st1"),
            sent("c2", "8", "st2"),
            sent("c3", "5", "st3"),
            sent("c4", "3"),
          ],
        },
      },
    ],
  };
  const STORIES = [
    story("st1", { points: 8, status: "done" }),
    story("st2", { points: 8, status: "done" }),
    story("st3", { points: 5, status: "in_progress", sprintId: "run" }),
  ];

  it("counts what is left of it", () => {
    show(
      {
        scopeSource: "slice",
        sliceId: "mvp",
        velocityInput: "4, 4, 4, 4",
        startDate: "2027-01-04",
      },
      { storyMaps: [MAP], stories: STORIES }
    );
    expect(screen.getByRole("option", { name: "MVP · 8 pts left" })).toBeInTheDocument();
    expect(screen.getByText("16 points in 2 cards are done.")).toBeInTheDocument();
    // Two sprints for the 8 left; the whole slice took six.
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(
      "Plan for Jan 29, 2027 (2 sprints). At this P85 threshold, 10,000 of 10,000 runs (100%) finish all 8 points."
    );
    expect(markdown()).toContain(
      "| Scope | 8 points from the story-map slice “MVP” (2 cards; 16 points in 2 cards are done) |"
    );
  });

  it("keeps a card never sent, or whose story was deleted, and leaves out the running sprint's", () => {
    const slices = storyMapSlices(MAP);
    expect(sliceLeft(slices, MAP, [])[0]).toEqual(slices[0]);
    expect(sliceLeft(slices, MAP, STORIES, "run")[0]).toMatchObject({
      points: 3,
      cards: 1,
      done: { points: 16, cards: 2 },
      skipped: 1,
    });
    // The Story Mapper's own total stays whole.
    expect(slices[0]).toMatchObject({ points: 24, cards: 4 });
  });

  it("goes by the points the team gave the story, once it has some", () => {
    // Search was a 3 on the map and is 13 since refinement; Track had no number and is 8.
    const map: StoryMap = {
      ...MAP,
      slices: [
        {
          ...MAP.slices[0],
          cards: { a: [sent("Search", "3", "s"), sent("Pay", "5", "p"), sent("Track", "?", "t")] },
        },
      ],
    };
    const stories = [
      story("s", { points: 13 }),
      story("p", { points: 5, status: "done" }),
      story("t", { points: 8 }),
    ];
    const [left] = sliceLeft(storyMapSlices(map), map, stories);
    expect(left).toMatchObject({
      points: 21,
      cards: 2,
      unestimated: 0,
      done: { points: 5, cards: 1 },
    });
    // The same two stories as the backlog counts them.
    expect(left.points).toBe(backlogScope(stories, []).points);
    // Without points on the story, the card's own number still counts.
    const plain = stories.map((s) => ({ ...s, points: undefined }));
    expect(sliceLeft(storyMapSlices(map), map, plain)[0]).toMatchObject({
      points: 3,
      cards: 2,
      unestimated: 1,
    });
  });

  it("says when nothing is left", () => {
    const all = ["st1", "st2", "st3"].map((id) => story(id, { status: "done" }));
    const map = {
      ...MAP,
      slices: [{ ...MAP.slices[0], cards: { a: MAP.slices[0].cards.a.slice(0, 3) } }],
    };
    show(
      { scopeSource: "slice", sliceId: "mvp", velocityInput: "4, 4, 4, 4" },
      { storyMaps: [map], stories: all }
    );
    expect(screen.getByTestId("release-verdict")).toHaveTextContent(
      "Nothing is left of “MVP” to forecast: every story in it is done."
    );
  });
});

describe("an epic nobody has split", () => {
  const EPICS = [epic("e1", "Saved cards"), epic("e2", "New checkout"), epic("e3", "Refunds")];
  const STORIES = [
    ...Array.from({ length: 8 }, (_, i) => story(`a${i}`, { epicId: "e1" })),
    ...Array.from({ length: 6 }, (_, i) => story(`b${i}`, { epicId: "e3" })),
  ];
  const cfg = {
    mode: "items" as const,
    throughputSource: "typed" as const,
    throughputInput: "4, 6, 3, 5, 5, 4, 6, 5",
    startDate: "2027-01-04",
    targetDate: "2027-02-01",
    features: EPICS.map((e) => ({ id: `f-${e.id}`, name: "", epicId: e.id })),
  };
  const workspace = (stories: Story[]) => ({
    epicRoadmaps: [{ id: "epicRoadmap:current", epics: EPICS }],
    stories,
  });
  const rows = () =>
    within(screen.getByRole("list", { name: "Features in order" })).getAllByRole("listitem");

  it("has no date, and neither has anything after it", () => {
    show(cfg, workspace(STORIES));
    expect(rows()[0]).toHaveTextContent("8 items · open stories in the epic · coin flip");
    expect(rows()[1]).toHaveTextContent(
      "No stories in the epic yet, so it can't be dated, nor can the ones after it"
    );
    expect(rows()[1]).not.toHaveTextContent("coin flip");
    expect(rows()[2]).toHaveTextContent(
      "6 items · open stories in the epic · not before: coin flip"
    );
    // The line is drawn above it: only what comes before is sure.
    expect(rows()[1].querySelector("[data-cut-line]")).not.toBeNull();
    const md = markdown();
    expect(md).toContain(
      "The cut line at Feb 1, 2027: 1 of 3 features done by then in at least 85% of runs. No item count yet for New checkout, so nothing from there on has a sure date."
    );
    expect(md).toContain("| 2 | New checkout | — | Not counted yet | — | Not known |");
    expect(md).toMatch(
      /\| 3 \| Refunds \| 6 \| Not before [^|]+\| Not before [^|]+\| Not known \|/
    );
  });

  it("is dated from a size you type, until it has that many stories", () => {
    show(cfg, workspace(STORIES));
    const size = within(rows()[1]).getByLabelText("Stories New checkout may need");
    fireEvent.change(size, { target: { value: "2.5" } });
    fireEvent.blur(size);
    expect(config().features?.[1].items).toBeUndefined();
    fireEvent.change(size, { target: { value: "4" } });
    fireEvent.blur(size);
    expect(config().features?.[1].items).toBe(4);
    expect(rows()[1]).toHaveTextContent(
      "4 items · your estimate, until the epic has that many stories · coin flip"
    );
    expect(rows()[2]).not.toHaveTextContent("not before");
    // Its own stories win once there are as many.
    const row = (stories: Story[]) => featureRows(config().features, stories, EPICS)[1];
    const c = (n: number, extra: Partial<Story> = {}) =>
      Array.from({ length: n }, (_, i) => story(`c${i}`, { epicId: "e2", ...extra }));
    expect(row(STORIES)).toMatchObject({ items: 4, count: "estimate" });
    expect(row([...STORIES, ...c(4)])).toMatchObject({ items: 4, count: "open" });
    expect(row([...STORIES, ...c(5)])).toMatchObject({ items: 5, count: "open" });
  });

  it("isn't a story long because its first one is written", () => {
    const sized = {
      ...cfg,
      targetDate: "2027-02-05",
      features: cfg.features.map((f, i) => (i === 1 ? { ...f, items: 8 } : f)),
    };
    const { unmount } = show(sized, workspace(STORIES));
    const commit = (i: number) => /commit (\w+ \d+, \d+)/.exec(rows()[i].textContent ?? "")?.[1];
    const before = [commit(1), commit(2)];
    unmount();
    // One written and none done: still 8 to go, and the same dates.
    show(sized, workspace([...STORIES, story("c1", { epicId: "e2" })]));
    expect(rows()[1]).toHaveTextContent(
      "8 items · 1 open story, and 7 more by your estimate · coin flip"
    );
    expect([commit(1), commit(2)]).toEqual(before);
    expect(within(rows()[1]).getByLabelText("Stories New checkout may need")).toHaveValue("8");
    // Done ones come off: three of the eight are finished, one is open.
    const three = ["c2", "c3", "c4"].map((id) => story(id, { epicId: "e2", status: "done" }));
    expect(
      featureRows(sized.features, [...STORIES, story("c1", { epicId: "e2" }), ...three], EPICS)[1]
    ).toMatchObject({ items: 5, count: "part", unwritten: 4 });
  });

  it("isn't an epic whose stories are all done", () => {
    show(cfg, workspace([...STORIES, story("c1", { epicId: "e2", status: "done" })]));
    expect(rows()[1]).toHaveTextContent(
      "0 items · open stories in the epic · nothing left to count"
    );
    expect(markdown()).toContain("| 2 | New checkout | 0 | Nothing left | — |");
  });

  it("starts from what finished epics took", () => {
    const done = (e: string, n: number) =>
      Array.from({ length: n }, (_, i) => story(`${e}-${i}`, { epicId: e, status: "done" }));
    expect(usualEpicSize([...done("x", 5), ...done("y", 9)])).toBeNull();
    const three = [...done("x", 5), ...done("y", 9), ...done("z", 7), ...STORIES];
    expect(usualEpicSize(three)).toEqual({ stories: 7, epics: 3 });
    show(cfg, workspace(three));
    expect(
      screen.getByText(
        "Your 3 finished epics took 7 stories (the median). Used until this one has that many."
      )
    ).toBeInTheDocument();
  });

  it("leaves a feature after an unknown one below the line when even its earliest date is late", () => {
    const f = throughputForecast({
      samples: [4, 4, 4, 4],
      start: "2027-01-04",
      target: "2027-01-29",
      features: [
        { name: "Unknown", items: 0, unknown: true },
        { name: "Fits", items: 8 },
        { name: "Late", items: 12 },
      ],
    });
    expect(f.cutLine!.rows.map((r) => [r.name, r.weeks.p85, r.inByTarget])).toEqual([
      ["Unknown", null, null],
      ["Fits", 2, null],
      ["Late", 5, false],
    ]);
    expect(f.cutLine!.above).toBe(0);
  });
});

describe("the expected change of an item count", () => {
  const cfg = {
    mode: "items" as const,
    throughputSource: "typed" as const,
    throughputInput: "4, 6, 3, 5, 5, 4, 6, 5",
    itemsSource: "typed" as const,
    itemsCount: 40,
    startDate: "2027-01-04",
    targetDate: "2027-03-08",
  };

  it("is the one the points mode uses, and is said when there is none", () => {
    show(cfg);
    const verdict = () => screen.getByTestId("items-verdict").textContent;
    expect(verdict()).toMatch(
      /^40 items are done by Mar 5, 2027 in [\d,]+ of 10,000 runs .*P85 threshold\. By the target of Mar 8, 2027, [\d,]+ of 10,000 runs \(8\d%\) finish\.$/
    );
    expect(screen.getByText(/^No new or split items are counted\./)).toBeInTheDocument();
    expect(markdown()).toContain("| Expected scope change | None included |");

    const field = screen.getByLabelText("Expected scope change");
    fireEvent.change(field, { target: { value: "30" } });
    fireEvent.blur(field);
    expect(config().scopeChangePct).toBe(30);
    // 52 items: three weeks later, and next to no chance of 8 March.
    expect(verdict()).toMatch(
      /^52 items \(40 with a \+30% change\) are done by Mar 26, 2027 in [\d,]+ of 10,000 runs .*P85 threshold\. By the target of Mar 8, 2027, [\d,]+ of 10,000 runs \(0%\) finish\.$/
    );
    expect(screen.queryByText(/^No new or split items/)).toBeNull();
    expect(markdown()).toContain("| Expected scope change | +30% |");
  });

  it("adds up over the features to what the headline counts", () => {
    // Each of these rounds back to itself at +15%: together they are 26, not 30.
    const items = [3, 2, 3, 3, 2, 3, 3, 1, 3, 3];
    show({
      ...cfg,
      itemsCount: 26,
      scopeChangePct: 15,
      targetDate: "2027-02-12",
      features: items.map((n, i) => ({ id: `f${i}`, name: `Feature ${i + 1}`, items: n })),
    });
    const md = markdown();
    expect(md).toContain(
      "30 items (26 with a +15% change) are done by Feb 19, 2027 in 9,267 of 10,000 runs (92%)"
    );
    expect(md).toContain(
      "The cut line at Feb 12, 2027: 9 features done by then in at least 85% of runs."
    );
    // The last one is done when the whole is.
    expect(md).toMatch(/\| 10 \| Feature 10 \| 4 \| [^|]+ \| Feb 19, 2027 \| Below the line \|/);
    const counts = md.match(/\| \d+ \| Feature \d+ \| (\d+) \|/g)!.map((r) => +r.split("|")[3]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(30);
    // A cut can take a small feature's last item; it still isn't "nothing left".
    expect(featuresAfterChange([1, 1, 1, 1], -50)).toEqual([1, 0, 1, 0]);
    expect(featuresAfterChange([8, 5], null)).toEqual([8, 5]);
  });

  it("agrees with itself when one item is left", () => {
    show({ ...cfg, itemsCount: 1 });
    expect(screen.getByTestId("items-verdict")).toHaveTextContent(/^1 item is done by Jan 8, 2027/);
  });

  it("is applied to every feature", () => {
    show({ ...cfg, scopeChangePct: 25, features: [{ id: "f1", name: "Cards", items: 8 }] });
    expect(screen.getByText(/^1\. Cards/).parentElement).toHaveTextContent(
      "8 items, 10 with the +25% change · coin flip"
    );
  });
});
