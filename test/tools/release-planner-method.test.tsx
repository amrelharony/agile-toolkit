/**
 * Release Planner: what the forecast is read from. The date a sprint ends,
 * the sprints replayed, what is left of a story-map slice, an epic nobody has
 * split, a start that has passed and the expected change of an item count.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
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
import { sliceLeft, storyMapSlices } from "@/app/(tools)/release-planner/scope-source";
import { featureRows, usualEpicSize } from "@/app/(tools)/release-planner/throughput";
import { replayedSprints } from "@/app/(tools)/release-planner/velocity-source";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { datesAfter } from "@/lib/sprints/next-sprint";
import {
  addDaysIso,
  chanceWithin,
  finishDate,
  simulateRelease,
  sprintsUntil,
} from "@/lib/sprints/release-forecast";
import { throughputForecast, weeksUntil } from "@/lib/sprints/throughput-forecast";
import { emptyWorkspace } from "@/lib/stores/workspace-types";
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

  it("say when the pace changed among them, and can leave out the ones before", () => {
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
      "Plan for Mar 26, 2027 (4 sprints) to be 85% sure of finishing all 80 points."
    );
    expect(markdown()).toContain("| Sprint length | 21 days (as the team's sprints have run) |");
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
      "Plan for Jan 29, 2027 (2 sprints) to be 85% sure of finishing all 8 points."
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
      "The cut line at Feb 1, 2027: 1 of 3 features done by then in 85% of runs. No item count yet for New checkout, so nothing from there on has a sure date."
    );
    expect(md).toContain("| 2 | New checkout | — | Not counted yet | — | Not known |");
    expect(md).toMatch(
      /\| 3 \| Refunds \| 6 \| Not before [^|]+\| Not before [^|]+\| Not known \|/
    );
  });

  it("is dated from a size you type, until it has stories", () => {
    show(cfg, workspace(STORIES));
    const size = within(rows()[1]).getByLabelText("Stories New checkout may need");
    fireEvent.change(size, { target: { value: "2.5" } });
    fireEvent.blur(size);
    expect(config().features?.[1].items).toBeUndefined();
    fireEvent.change(size, { target: { value: "4" } });
    fireEvent.blur(size);
    expect(config().features?.[1].items).toBe(4);
    expect(rows()[1]).toHaveTextContent(
      "4 items · your estimate, until the epic has stories · coin flip"
    );
    expect(rows()[2]).not.toHaveTextContent("not before");
    // Its own stories win once there are some.
    const row = (stories: Story[]) => featureRows(config().features, stories, EPICS)[1];
    expect(row(STORIES)).toMatchObject({ items: 4, count: "estimate" });
    expect(row([...STORIES, story("c1", { epicId: "e2" })])).toMatchObject({
      items: 1,
      count: "open",
    });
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
        "Your 3 finished epics took 7 stories (the median). Used until this one has stories."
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
    expect(verdict()).toMatch(/^40 items are done by Mar 5, 2027 in 85% of runs; .* is 8\d%\.$/);
    expect(screen.getByText(/^No new or split items are counted\./)).toBeInTheDocument();
    expect(markdown()).toContain("| Expected scope change | None included |");

    const field = screen.getByLabelText("Expected scope change");
    fireEvent.change(field, { target: { value: "30" } });
    fireEvent.blur(field);
    expect(config().scopeChangePct).toBe(30);
    // 52 items: three weeks later, and next to no chance of 8 March.
    expect(verdict()).toMatch(
      /^52 items \(40 with a \+30% change\) are done by Mar 26, 2027 in 85% of runs; .* is 0%\.$/
    );
    expect(screen.queryByText(/^No new or split items/)).toBeNull();
    expect(markdown()).toContain("| Expected scope change | +30% |");
  });

  it("is applied to every feature", () => {
    show({ ...cfg, scopeChangePct: 25, features: [{ id: "f1", name: "Cards", items: 8 }] });
    expect(screen.getByText(/^1\. Cards/).parentElement).toHaveTextContent(
      "8 items, 10 with the +25% change · coin flip"
    );
  });
});
