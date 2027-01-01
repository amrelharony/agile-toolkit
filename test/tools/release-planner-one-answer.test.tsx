/**
 * Release Planner: one answer, wherever it is asked. The velocity it heads the
 * forecast with is the one the next sprint is planned on, the plan starts with
 * the sprint the rest of the app forecasts next, a slice has the size its
 * cards were last given, the item count holds the stories its epics are sized
 * for, and an agent that leaves the team's numbers out gets the page's answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
import { p85Range } from "@/app/(tools)/release-planner/advanced";
import { sliceLeft, storyMapSlices } from "@/app/(tools)/release-planner/scope-source";
import { EMPTY_CONFIG, useReleasePlannerStore } from "@/app/(tools)/release-planner/store";
import { headlineVelocity, replayedSprints } from "@/app/(tools)/release-planner/velocity-source";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/release-planner";
import { DEFAULT_CADENCE, type CeremonyCadence } from "@/lib/sprints/cadence";
import { nextSprint } from "@/lib/sprints/next-sprint";
import { addDaysIso, formatDay, simulateRelease } from "@/lib/sprints/release-forecast";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID, emptyWorkspace } from "@/lib/stores/workspace-types";
import type { Sprint, Story, StoryMap, StoryMapCard } from "@/lib/stores/workspace-types";

/** Finished sprints back to back from `from`: `every` days apart, each `long` days. */
const finished = (points: number[], from: string, every = 14, long = every - 2): Sprint[] =>
  points.map((p, i) => ({
    id: `${from}-${i + 1}`,
    name: `Sprint ${from} ${i + 1}`,
    startDate: addDaysIso(from, i * every),
    endDate: addDaysIso(from, i * every + long - 1),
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
const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDaysIso(first, i));

const show = (config: Partial<typeof EMPTY_CONFIG>, workspace: object) => {
  useReleasePlannerStore.setState({ config: { ...EMPTY_CONFIG, ...config } });
  useWorkspaceStore.setState({ ...emptyWorkspace, ...workspace });
  return render(<ReleasePlannerClient />);
};
const cadenceOf = (cadence: Partial<CeremonyCadence>) => ({
  ceremonyCadences: [{ id: CEREMONY_CADENCE_ID, ...DEFAULT_CADENCE, ...cadence }],
});
const markdown = () => screen.getByTestId("export-markdown").textContent ?? "";
const today = (iso: string) => vi.setSystemTime(new Date(`${iso}T09:00:00`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  today("2027-01-04"); // a Monday
});
afterEach(() => vi.useRealTimers());

describe("the velocity above the forecast", () => {
  // Five sprints of ten working days, then one of three days that did 14 points.
  const MIXED = [
    ...finished([28, 30, 28, 32, 30], "2026-10-12"),
    ...finished([14], "2026-12-21", 14, 3),
  ];

  it("is the one the next sprint is planned on, when the last ones differ in length", () => {
    const replayed = replayedSprints(MIXED, 10, DEFAULT_CADENCE);
    // One by one they average 36.2: the short one's 46.7 counted like a whole sprint.
    expect(headlineVelocity("sprints", MIXED, [], replayed).average).toBe(33);
    expect(nextSprint(MIXED, { cadence: DEFAULT_CADENCE })?.points).toBe(33);
    show({ scopeSource: "typed", backlogSize: 100 }, { sprints: MIXED });
    expect(
      screen.getByText(
        "33 points per sprint of 10 working days, at the pace of the last 3 sprints."
      )
    ).toBeInTheDocument();
  });

  it("lets a short sprint weigh what it ran, in the forecast and in its range", () => {
    const { points, weights } = replayedSprints(MIXED, 10, DEFAULT_CADENCE);
    expect(points.slice(0, 5)).toEqual([28, 30, 28, 32, 30]);
    expect(points[5]).toBeCloseTo(140 / 3, 10);
    expect(weights).toEqual([10, 10, 10, 10, 10, 3]);
    // Three days in a run of 46.7 a sprint made 300 points look a sprint nearer.
    expect(simulateRelease(300, points)!.p85).toBe(10);
    expect(simulateRelease(300, points, { weights })!.p85).toBe(11);
    expect(p85Range(300, points, { weights })!.high).toBeGreaterThanOrEqual(11);
  });

  it("halves a fractional pace for both the headline and the one-week forecast", () => {
    const tiny = finished([0.25, 0.25, 0.25, 0.25], "2026-11-02");
    const cadence = { ...DEFAULT_CADENCE, sprintLengthDays: 7 };
    const replayed = replayedSprints(tiny, 10, cadence);
    expect(headlineVelocity("sprints", tiny, [], replayed).average).toBe(0.125);
    expect(nextSprint(tiny, { cadence })?.points).toBe(0.125);
    expect(simulateRelease(0.13, replayed.points, { weights: replayed.weights })!.p85).toBe(2);
  });

  it("takes a team that never works Fridays at its own four days a week", () => {
    const four = finished([15, 14, 16, 15, 16, 14], "2026-11-16", 7, 4);
    // On the calendar's five days they were replayed as 17.5 to 20 a week.
    expect(replayedSprints(four, 10, { ...DEFAULT_CADENCE, sprintLengthDays: 7 })).toMatchObject({
      points: [15, 14, 16, 15, 16, 14],
      at: null,
    });
  });
});

describe("the start", () => {
  const RUNNING: Sprint = {
    ...finished([0], "2027-01-04")[0],
    id: "run",
    name: "Sprint 7",
    status: "active",
  };
  const NEXT: Sprint = {
    ...finished([0], "2027-01-25")[0],
    id: "next",
    name: "Sprint 8",
    status: "planned",
  };
  const PAST = finished([20, 22, 18, 24], "2026-11-09");

  it("is the next sprint's own when that one is there already", () => {
    show({ scopeSource: "typed", backlogSize: 60 }, { sprints: [...PAST, RUNNING, NEXT] });
    // Sprint 7 ends on 15 January; the one after starts a week later than usual.
    expect(screen.getByLabelText("Start")).toHaveValue("2027-01-25");
    expect(screen.getByText("When Sprint 8 starts.")).toBeInTheDocument();
    expect(markdown()).toContain("| Start | Jan 25, 2027 (when Sprint 8 starts) |");
  });

  it("doesn't count the running sprint's days again over a backlog they already shortened", () => {
    const stories = [40, 32].map((points, i) => story(`b${i}`, { points }));
    const cfg = { startDate: "2027-01-04", targetDate: "2027-02-26" };
    today("2027-01-15");
    const { unmount } = show(cfg, { sprints: [...PAST, RUNNING], stories });
    const verdict = () => screen.getByTestId("release-verdict").textContent;
    const onTheLastDay = verdict();
    expect(
      screen.getByText("The start you set, Jan 4, 2027, has passed, so this is after Sprint 7.")
    ).toBeInTheDocument();
    unmount();
    // The next morning nothing has changed, and it says the same.
    today("2027-01-16");
    show(cfg, { sprints: [...PAST, RUNNING], stories });
    expect(verdict()).toBe(onTheLastDay);
  });
});

describe("a slice's size", () => {
  /** A card sent to the backlog at `sent` points, and what it says now. */
  const card = (id: string, estimate: string, sent: number, seen?: number): StoryMapCard => ({
    id,
    title: id,
    description: "",
    color: "",
    estimate,
    sentTo: [
      {
        route: "backlog-story",
        targetId: `st-${id}`,
        at: "2026-12-20T09:00:00.000Z",
        sent: { title: id, points: sent },
        ...(seen === undefined ? {} : { seen: { title: id, points: seen } }),
      },
    ],
  });
  const mapOf = (cards: StoryMapCard[]): StoryMap => ({
    id: "story-mapper:current",
    steps: [{ id: "a", name: "Buy" }],
    slices: [{ id: "mvp", name: "MVP", cards: { a: cards } }],
  });
  const left = (cards: StoryMapCard[], stories: Story[]) => {
    const map = mapOf(cards);
    return sliceLeft(storyMapSlices(map), map, stories)[0];
  };

  it("counts a revised zero on the map unless the backlog was sized independently", () => {
    const cards = [card("Pay", "0", 3), card("Receipt", "0.25", 0.25)];
    expect(left(cards, [story("st-Pay", { points: 3 })])).toMatchObject({
      points: 0.25,
      unestimated: 0,
    });
    expect(left(cards, [story("st-Pay", { points: 5 })])).toMatchObject({
      points: 5.25,
      unestimated: 0,
    });
  });

  it("follows a card sized again on the map after it was sent", () => {
    // Sent as 3, 5, 5 and 3; Planning Poker, opened from the cards, then agreed 8 and 13.
    const cards = [card("Search", "8", 3), card("Pay", "5", 5), card("Cart", "3", 3)];
    const track = card("Track", "13", 5);
    const stories = [3, 5, 3, 5].map((points, i) =>
      story(`st-${["Search", "Pay", "Cart", "Track"][i]}`, { points })
    );
    // The map says 29; by the stories' old numbers it was 16, and "very likely".
    expect(left([...cards, track], stories)).toMatchObject({ points: 29, cards: 4 });
    expect(left([...cards, track], stories).resized).toBeUndefined();
  });

  it("follows the story once the team sized that one, and says by how much", () => {
    const cards = [card("Search", "3", 3), card("Track", "3", 3), card("Pay", "5", 5)];
    const stories = [
      story("st-Search", { points: 8 }),
      story("st-Track", { points: 8 }),
      story("st-Pay", { points: 5 }),
    ];
    expect(left(cards, stories)).toMatchObject({ points: 21, resized: { cards: 2, points: 10 } });
    show(
      { scopeSource: "slice", sliceId: "mvp", velocityInput: "8, 10, 9, 11" },
      { storyMaps: [mapOf(cards)], stories }
    );
    // The map's own header says 11.
    expect(
      screen.getByText(
        "2 cards count at their backlog story's points, 10 points more than on the story map."
      )
    ).toBeInTheDocument();
    expect(markdown()).toContain(
      "| Scope | 21 points from the story-map slice “MVP” (3 cards; 2 cards count at their backlog story's points, 10 points more than on the story map) |"
    );
  });

  it("goes by the story when the two are meant to differ, or both changed", () => {
    // "Keep them separate" on the map: the card's 8 was seen and not sent.
    expect(left([card("Search", "8", 3, 8)], [story("st-Search", { points: 3 })]).points).toBe(3);
    // Sized again on both sides: the backlog's is what the team works from.
    expect(left([card("Search", "8", 3)], [story("st-Search", { points: 5 })]).points).toBe(5);
  });
});

describe("the item count above the cut line", () => {
  const EPICS = ["Wallets", "Refunds"].map((title, i) => ({
    id: `e${i + 1}`,
    title,
    startQuarter: "Q1",
    endQuarter: "Q2",
    progress: 0,
  }));
  // Six stories of Refunds, and the first one of Wallets, sized at 20.
  const STORIES = [
    ...Array.from({ length: 6 }, (_, i) => story(`r${i}`, { epicId: "e2" })),
    story("w1", { epicId: "e1" }),
  ];
  const cfg = {
    mode: "items" as const,
    throughputSource: "typed" as const,
    throughputInput: "4, 6, 3, 5, 5, 4, 6, 5",
    targetDate: "2027-02-05",
    features: [
      { id: "f2", name: "", epicId: "e2" },
      { id: "f1", name: "", epicId: "e1", items: 20 },
    ],
  };
  const workspace = {
    epicRoadmaps: [{ id: "epicRoadmap:current", epics: EPICS }],
    stories: STORIES,
  };

  it("holds the stories the epics below are sized for and nobody wrote yet", () => {
    show(cfg, workspace);
    // It said "7 items are done by Jan 15, 2027 …" above an epic of 20 below the line.
    expect(screen.getByTestId("items-verdict")).toHaveTextContent(/^26 items are done by /);
    expect(screen.getByText(/19 the epics below still have to be split into/)).toBeInTheDocument();
    expect(markdown()).toContain(
      "| Items left | 26 (open backlog stories, 19 of them still to write for the epics below) |"
    );
    // The last feature is done when the whole is.
    const date = /^26 items are done by (\w+ \d+, \d+) in 85%/.exec(
      screen.getByTestId("items-verdict").textContent ?? ""
    )![1];
    expect(markdown()).toMatch(new RegExp(`\\| 2 \\| Wallets \\| 20 \\| [^|]+ \\| ${date} \\|`));
  });

  it("counts an epic listed twice once", () => {
    show({ ...cfg, features: [...cfg.features, { ...cfg.features[1], id: "f3" }] }, workspace);
    expect(screen.getByTestId("items-verdict")).toHaveTextContent(/^26 items /);
  });
});

describe("a date with the scope still open", () => {
  it("says which holidays its answer leaves out", () => {
    show(
      { targetDate: "2027-03-12" },
      {
        sprints: finished([30, 28, 31, 29], "2026-11-09"),
        ...cadenceOf({ holidays: daysFrom("2027-02-08", 5) }),
      }
    );
    expect(screen.getByTestId("release-verdict")).not.toHaveTextContent("%");
    expect(
      screen.getByText(
        "Holidays ahead are taken out: 5 working days (Feb 8, 2027 to Feb 12, 2027)."
      )
    ).toBeInTheDocument();
  });
});

describe("tool.release_planner.forecast without the team's numbers", () => {
  type Answer = {
    effectiveBacklog: number;
    sprints: { p50: number | null; p85: number | null };
    finishDates: { p85: string } | null;
    target: { chance: number | null; deliverable: { p50: number; p85: number } | null } | null;
    daysOff: { text: string } | null;
    note: string | null;
    team: {
      backlog: { points: number; skipped: number; unestimated: number } | null;
      velocities: {
        points: number[];
        sprints: string[];
        finishedSprints: number;
        atWorkingDays: number | null;
      } | null;
      change: { direction: string; sprintsSince: number } | null;
      startDate: string;
      starts: string;
      startDatePassed: string | null;
      sprintLengthDays: number;
    } | null;
  };
  const ask = async (params: object = {}) =>
    (await registry.get("tool.release_planner.forecast")!.handler(params as never, {
      userId: "u",
      source: "agent",
      squadProfileIds: [],
    })) as Answer;

  // The four histories an agent got wrong by passing `velocities` as Velocity lists them.
  const TWO_THEN_ONE = [
    ...finished([30, 28, 32, 29], "2026-09-14"),
    ...finished([15, 14, 16, 15, 15, 14], "2026-11-09", 7),
  ];
  const CHRISTMAS = finished([30, 27, 33, 29, 31, 28, 9], "2026-09-28");
  const CLOSED = cadenceOf({ holidays: daysFrom("2026-12-24", 9) });
  const RUNNING: Sprint = {
    ...finished([0], "2026-12-28")[0],
    id: "run",
    name: "Sprint 7",
    status: "active",
  };
  it.each([
    ["one-week sprints after two-week ones", 150, "2027-03-05", { sprints: TWO_THEN_ONE }],
    ["a sprint cut short by Christmas", 200, "2027-04-09", { sprints: CHRISTMAS, ...CLOSED }],
    [
      "a running sprint with work of its own, and a week off ahead",
      90,
      "2027-02-26",
      {
        sprints: [...finished([20, 22, 18, 24, 21], "2026-10-19"), RUNNING],
        ...cadenceOf({ holidays: daysFrom("2027-01-18", 5) }),
      },
    ],
  ])("gives the page's answer: %s", async (_name, points, targetDate, workspace) => {
    const stories = [
      story("open", { points }),
      story("mine", { points: 13, sprintId: "run", status: "in_progress" }),
      story("unsized"),
    ];
    show({ targetDate }, { ...workspace, stories });
    const answer = await ask({ targetDate });
    expect(answer.sprints.p85).toBeGreaterThan(1);
    expect(markdown()).toContain(
      `| 85% | ${answer.sprints.p85} | ${formatDay(answer.finishDates!.p85)} |`
    );
    const { chance, deliverable } = answer.target!;
    expect(markdown()).toContain(
      `- Chance of finishing the scope: ${Math.round(chance! * 100)}%\n- Scope the team can deliver: about ${deliverable!.p50} points on a coin flip (P50), ${deliverable!.p85} points to commit to (P85)`
    );
    expect(screen.getByLabelText("Start")).toHaveValue(answer.team!.startDate);
    expect(screen.getByLabelText("Sprint length")).toHaveAttribute(
      "placeholder",
      String(answer.team!.sprintLengthDays)
    );
    if (answer.daysOff) expect(markdown()).toContain(answer.daysOff.text);
  });
});
