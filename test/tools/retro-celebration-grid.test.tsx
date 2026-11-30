import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { retroFormats } from "@/lib/constants/retro-formats";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";

/**
 * The Celebration Grid on the Retro board: the summary shows on a grid board
 * only, above the columns; the cells sit behaviours across, worked on top,
 * one column of three blocks on a phone; experiments are marked; the
 * experiments line; the credit names only the Celebration Grid; and the
 * export carries the grid with its credit.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => a.apply(),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn(), toolRunId: "test-run" }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => {
    exported.markdown = markdown ?? "";
    return null;
  },
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
// A live room in place of the real one, which shows nothing here (no visitor
// rooms in tests): when `room.hides` is set it hands the Board that check, as
// the open room does while "Hide cards while writing" is on.
const room = vi.hoisted(() => ({ hides: null as ((cardId: string) => boolean) | null }));
vi.mock("@/app/(tools)/retro/room/host-live-room", async () => {
  const { useEffect } = await import("react");
  type Listener = (hides: ((cardId: string) => boolean) | null) => void;
  return {
    RetroGoLive: ({ onHiddenChange }: { onHiddenChange?: Listener }) => {
      useEffect(() => {
        if (room.hides) onHiddenChange?.(room.hides);
      }, [onHiddenChange]);
      return null;
    },
  };
});
vi.mock("@/lib/celebrate/chime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/chime")>()),
  timesUp: vi.fn(),
}));
vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motionProps = new Set(["initial", "animate", "exit", "transition", "layout"]);
  const strip = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key)));
  const Div = React.forwardRef<HTMLDivElement, Record<string, unknown>>((props, ref) =>
    React.createElement("div", { ...strip(props), ref })
  );
  Div.displayName = "MotionDiv";
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
    motion: new Proxy({}, { get: () => Div }),
  };
});

import { RetroClient } from "@/app/(tools)/retro/retro-client";
import { CelebrationGridSummary } from "@/components/retro/celebration-grid-summary";
import { blankRetroBoard } from "@/lib/retro/board";
import { celebrationGridCreditLine } from "@/lib/retro/celebration-grid";
import { MANAGEMENT30_INDEPENDENT, PRACTICE_NAMES } from "@/lib/management-kit/credit";

const GRID = retroFormats.find((f) => f.id === "celebration-grid")!;

let n = 0;
function card(over: Partial<RetroCard> = {}): RetroCard {
  n += 1;
  return {
    id: `c${n}`,
    columnKey: "experiment-worked",
    text: `Card ${n}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  };
}

const board = (cards: RetroCard[], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(GRID),
  cards,
  ...over,
});

const wrap = (ui: ReactNode) =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>
    </TooltipProvider>
  );

const current = () =>
  (useWorkspaceStore.getState().retroBoards ?? []).find((b) => b.id === "retro:current");
const summary = () =>
  screen.findByRole("heading", { name: "Celebration Grid", level: 3 }, { timeout: 3000 });
const section = (heading: HTMLElement) => heading.closest("section") as HTMLElement;

beforeEach(() => {
  exported.markdown = "";
  room.hides = null;
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ retroBoards: [], sprints: [], moodEntries: [], moodPulses: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("on the Retro board", () => {
  it("starts from the format picker and shows the grid above the columns", async () => {
    wrap(<RetroClient />);
    fireEvent.click(screen.getByRole("button", { name: /Celebration Grid/ }));
    expect(current()?.format.id).toBe("celebration-grid");
    const grid = section(await summary());
    const firstColumn = screen.getAllByPlaceholderText("Add a card…")[0];
    expect(
      grid.compareDocumentPosition(firstColumn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    for (const label of ["Mistake that hurt", "Practice that worked"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(1);
    }
  });

  it("shows only on a grid board", async () => {
    useWorkspaceStore.setState({
      retroBoards: [{ ...blankRetroBoard(retroFormats[0]), cards: [card({ columnKey: "stop" })] }],
    });
    wrap(<RetroClient />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryByRole("heading", { name: "Celebration Grid" })).toBeNull();
    expect(screen.queryByText(/Management 3\.0/)).toBeNull();
  });

  it("counts the cards on the board, and exports the grid with its credit", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        board([
          card({ columnKey: "experiment-failed", text: "Tried trunk-based", votes: 2 }),
          card({ columnKey: "practice-worked", text: "Code review" }),
          card({ columnKey: "practice-failed", text: "Fix CI", isActionItem: true }),
        ]),
      ],
    });
    wrap(<RetroClient />);
    const grid = section(await summary());
    expect(
      within(grid).getByText("1 of 2 cards is an experiment, where most learning happens.")
    ).toBeInTheDocument();
    expect(within(grid).getByText("Tried trunk-based")).toBeInTheDocument();
    // The action item is what the team will do, not what happened.
    expect(within(grid).queryByText("Fix CI")).toBeNull();
    expect(exported.markdown).toContain("## Celebration Grid");
    expect(exported.markdown).toContain(celebrationGridCreditLine());
  });

  it("leaves a live room's hidden cards out of the grid until Vote", async () => {
    // A participant's card the room hides on this screen during Write.
    room.hides = (id) => id === "p1";
    useWorkspaceStore.setState({
      retroBoards: [
        board([
          card({ id: "p1", columnKey: "experiment-worked", text: "Participant's secret" }),
          card({ columnKey: "experiment-failed", text: "Host's own" }),
        ]),
      ],
    });
    wrap(<RetroClient />);
    const grid = section(await summary());
    expect(within(grid).getByText("Host's own")).toBeInTheDocument();
    expect(within(grid).queryByText("Participant's secret")).toBeNull();
    // Not counted either: "Experiment that worked" holds no card yet.
    const experiments = within(grid).getByRole("group", { name: "Experiments" });
    expect(within(experiments).getByText("0 cards")).toBeInTheDocument();
    expect(within(experiments).getByText("1 card")).toBeInTheDocument();
    expect(
      within(grid).getByText("1 of 1 card is an experiment, where most learning happens.")
    ).toBeInTheDocument();

    // Vote shows everyone's cards, in the grid too.
    fireEvent.click(screen.getByRole("button", { name: /Next Phase/ }));
    expect(current()?.phase).toBe("vote");
    expect(within(grid).getByText("Participant's secret")).toBeInTheDocument();
    expect(within(experiments).queryByText("0 cards")).toBeNull();
    expect(within(experiments).getAllByText("1 card")).toHaveLength(2);
    expect(
      within(grid).getByText("2 of 2 cards are experiments, where most learning happens.")
    ).toBeInTheDocument();
  });
});

describe("the summary", () => {
  const show = (cards: RetroCard[]) => {
    wrap(<CelebrationGridSummary board={{ format: GRID, cards }} />);
    return section(screen.getByRole("heading", { name: "Celebration Grid", level: 3 }));
  };

  it("sets the behaviours across, worked on top, and marks experiments", () => {
    show([]);
    const groups = screen.getAllByRole("group");
    expect(groups.map((g) => within(g).getByRole("heading", { level: 4 }).textContent)).toEqual([
      "Mistakes",
      "Experiments",
      "Practices",
    ]);
    const experiments = screen.getByRole("group", { name: "Experiments" });
    const text = experiments.textContent ?? "";
    expect(text.indexOf("Experiment that worked")).toBeLessThan(
      text.indexOf("Experiment that failed")
    );
    expect(within(experiments).getByText("Most to learn here")).toBeInTheDocument();
    expect(screen.getAllByText("Most to learn here")).toHaveLength(1);
    const practices = screen.getByRole("group", { name: "Practices" }).textContent ?? "";
    expect(practices.indexOf("Practice that worked")).toBeLessThan(
      practices.indexOf("Practice that let us down")
    );
  });

  it("stacks into one column on a phone, three across from md", () => {
    show([]);
    const groups = screen.getAllByRole("group");
    const container = groups[0].parentElement as HTMLElement;
    expect(container.className).toMatch(/\bgrid-cols-1\b/);
    expect(container.className).toMatch(/\bmd:grid-cols-3\b/);
    for (const g of groups) expect(g.className).toMatch(/\bmin-w-0\b/);
  });

  it("shows each cell's count, votes, note and top cards", () => {
    const top = card({ columnKey: "practice-failed", text: "Flaky CI", votes: 2 });
    show([
      top,
      card({ columnKey: "practice-failed", text: "Red builds", votes: 1, groupedWith: top.id }),
      card({ columnKey: "practice-failed", text: "Slow reviews", votes: 1 }),
      card({ columnKey: "mistake-worked", text: "Got lucky" }),
    ]);
    const practices = screen.getByRole("group", { name: "Practices" });
    expect(within(practices).getByText("2 cards · 4 votes")).toBeInTheDocument();
    expect(
      within(practices).getByText("Something changed: look at this practice again.")
    ).toBeInTheDocument();
    const list = within(practices).getByRole("list", {
      name: "Top cards in Practice that let us down",
    });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["Flaky CI (3 votes)", "Slow reviews (1 vote)"]);
    const mistakes = screen.getByRole("group", { name: "Mistakes" });
    expect(within(mistakes).getByText("1 card")).toBeInTheDocument();
    expect(
      within(mistakes).getByText("Lucky: find out why before it happens again.")
    ).toBeInTheDocument();
  });

  it("calls a cell's cards its top cards before anyone votes, without vote counts", () => {
    show([
      card({ columnKey: "experiment-worked", text: "Pairing on tests" }),
      card({ columnKey: "experiment-worked", text: "Quiet hours" }),
    ]);
    const list = screen.getByRole("list", { name: "Top cards in Experiment that worked" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["Pairing on tests", "Quiet hours"]);
    expect(screen.queryByRole("list", { name: /Most votes/ })).toBeNull();
  });

  it("says nothing about experiments before there are cards", () => {
    const grid = show([]);
    expect(within(grid).queryByText(/where most learning happens/)).toBeNull();
    expect(within(grid).getAllByText("0 cards")).toHaveLength(6);
  });

  it("credits only the Celebration Grid, as a link", () => {
    const grid = show([card()]);
    const link = within(grid).getByRole("link", {
      name: /^Celebration Grid is a Management 3\.0 practice, © Management 3\.0, management30\.com\./,
    });
    expect(link).toHaveAttribute("href", "https://management30.com/");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    const text = grid.textContent ?? "";
    for (const other of [
      PRACTICE_NAMES.delegation,
      PRACTICE_NAMES.motivators,
      PRACTICE_NAMES.merit,
      MANAGEMENT30_INDEPENDENT,
    ]) {
      expect(text).not.toContain(other);
    }
  });

  it("draws only the cards it is given", () => {
    // Retro passes the cards this screen shows ("leaves a live room's hidden
    // cards out of the grid until Vote", above).
    show([card({ text: "Host's own" })]);
    expect(screen.getByText("Host's own")).toBeInTheDocument();
    expect(
      screen.getByText("1 of 1 card is an experiment, where most learning happens.")
    ).toBeInTheDocument();
  });
});
