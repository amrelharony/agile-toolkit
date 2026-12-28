/**
 * The next sprint's number as each page renders it. one-next-sprint.test.ts
 * holds the functions to one answer; each page hands over the team's
 * holidays, or its own sprint, on a line of its own, and losing one of them
 * brought two answers back with every test green.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
  })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/",
}));

import { SprintSettings } from "@/app/(tools)/burndown/sprint-shell";
import { SprintPlanning } from "@/app/(tools)/sprint-planning/planning";
import { VelocityClient } from "@/app/(tools)/velocity/velocity-client";
import { InsightsEngine } from "@/components/shared/insights-engine";
import { TooltipProvider } from "@/components/ui/tooltip";
import { bootstrapPredictions } from "@/lib/predictions/bootstrap";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { SELECTED_SPRINT_KEY, resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  CEREMONY_CADENCE_ID,
  type InterruptItem,
  type Sprint,
  type Story,
} from "@/lib/stores/workspace-types";

const day = (n: number) =>
  new Date(Date.UTC(2026, 11, 21) + n * 86_400_000).toISOString().slice(0, 10);

/** Finished two-week sprints, the last one ending on Sunday 20 December. */
const finished = (points: number[]): Sprint[] =>
  points.map((pointsCompleted, i) => {
    const start = (i - points.length) * 14;
    return {
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: day(start),
      endDate: day(start + 13),
      pointsPlanned: 30,
      pointsCompleted,
      status: "completed",
    };
  });
/** 21 December to 3 January, with three working days left. */
const CHRISTMAS: Sprint = {
  id: "xmas",
  name: "Christmas sprint",
  startDate: day(0),
  endDate: day(13),
  pointsPlanned: 0,
  status: "planned",
};
const HOLIDAYS = ["24", "25", "28", "29", "30", "31"]
  .map((d) => `2026-12-${d}`)
  .concat("2027-01-01");
const TEAM = [30, 31, 29, 30, 32, 28];

const show = (page: React.ReactNode) => render(<TooltipProvider>{page}</TooltipProvider>);

beforeAll(() => bootstrapPredictions());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 20, 12));
  toastSpy.mockClear();
  window.localStorage.clear();
  resetSelectedSprint();
  useWorkspaceStore.getState().resetWorkspace();
  useWorkspaceStore.setState({
    sprints: [...finished(TEAM), CHRISTMAS],
    ceremonyCadences: [
      { id: CEREMONY_CADENCE_ID, sprintLengthDays: 14, holidays: HOLIDAYS } as never,
    ],
  });
});
afterEach(() => {
  vi.useRealTimers();
  useWorkspaceStore.getState().resetWorkspace();
});

describe("a Christmas sprint with three working days, after six of about 30 points", () => {
  it("is 9 points on Home's card", async () => {
    show(<InsightsEngine limit={100} />);
    expect(await screen.findByText("Next-sprint velocity forecast: 9 pts")).toBeInTheDocument();
  });

  it("is 9 on Velocity, whose plan box is about the sprint after it, by its dates", () => {
    show(<VelocityClient />);
    expect(screen.getByText(/The next sprint is forecast at 9 points/)).toBeInTheDocument();
    // "The next sprint lands between 28 and 32", under a chart that said 9.
    expect(
      screen.getByText(
        "Optional. Blank: 30 points (the velocity). A sprint on 4 Jan – 17 Jan lands between 28 and 32 about 4 times in 5."
      )
    ).toBeInTheDocument();
  });

  it("is 9 on its own planning page, and nothing is forecast on a finished sprint's", () => {
    window.localStorage.setItem(SELECTED_SPRINT_KEY, "xmas");
    const { unmount } = show(<SprintPlanning />);
    expect(
      screen.getByText("A sprint this long lands between 8 and 10 about 4 times in 5.")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/about 9 points \(3 points a working day .* times this one's 3\)/)
    ).toBeInTheDocument();
    unmount();
    // It said "The next one lands between 28 and 32", with 9 on Home.
    resetSelectedSprint();
    window.localStorage.setItem(SELECTED_SPRINT_KEY, "s6");
    show(<SprintPlanning />);
    expect(screen.getByText(/Sprint 6 is completed, so nothing more/)).toBeInTheDocument();
    expect(screen.queryByText(/lands between/)).toBeNull();
  });

  it("is 9 in its own settings, though a full sprint comes first", () => {
    const running: Sprint = { ...CHRISTMAS, id: "run", name: "Running", status: "active" };
    const settings = (sprint: Sprint) =>
      show(
        <SprintSettings
          tool="burndown"
          sprint={sprint}
          calendar={DEFAULT_CALENDAR}
          readOnly={false}
          onChanged={() => {}}
        />
      );
    const { unmount } = settings(CHRISTMAS);
    expect(screen.getByLabelText(/Planned points/)).toHaveAttribute("placeholder", "9");
    unmount();
    // A sprint without the holidays: its own length, not the next one's.
    settings({ ...running, startDate: day(14), endDate: day(27) });
    expect(screen.getByLabelText(/Planned points/)).toHaveAttribute("placeholder", "30");
  });
});

describe("Fill to capacity beside an interrupt buffer", () => {
  const button = () => screen.getByRole("button", { name: "Fill to capacity" });
  const inSprint = () =>
    useWorkspaceStore
      .getState()
      .stories.filter((s) => s.sprintId === "n1")
      .reduce((sum, s) => sum + (s.points ?? 0), 0);

  beforeEach(() => {
    const past = finished([24, 25, 23, 24]);
    useWorkspaceStore.setState({
      sprints: [
        ...past,
        { ...CHRISTMAS, id: "n1", name: "Sprint 5", interruptBuffer: { points: 6 } },
      ],
      ceremonyCadences: [],
      // Every sprint handled two interrupts of 3 points beside its stories.
      interruptItems: past.flatMap((s) =>
        [1, 2].map(
          (n): InterruptItem => ({
            id: `${s.id}-${n}`,
            sprintId: s.id,
            title: "Outage",
            kind: "production" as InterruptItem["kind"],
            size: 3,
            emergency: false,
            loggedAt: `${s.startDate}T09:00:00.000Z`,
          })
        )
      ),
      stories: Array.from(
        { length: 14 },
        (_, i): Story => ({
          id: `b${i}`,
          title: `Story ${i}`,
          points: 3,
          status: "backlog",
        })
      ),
    });
    window.localStorage.setItem(SELECTED_SPRINT_KEY, "n1");
  });

  it("fills the velocity, which leaves the interrupts out already", () => {
    show(<SprintPlanning />);
    fireEvent.click(button());
    expect(inSprint()).toBe(24);
  });

  it("keeps the buffer free of a target that was typed", () => {
    show(<SprintPlanning />);
    fireEvent.change(screen.getByLabelText("Capacity target"), { target: { value: "24" } });
    fireEvent.click(button());
    expect(inSprint()).toBe(18);
  });
});
