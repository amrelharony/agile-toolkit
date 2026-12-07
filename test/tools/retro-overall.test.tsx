import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OVERALL_RETRO_FORMAT, retroFormats } from "@/lib/constants/retro-formats";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";

/**
 * The overall retro across teams on the Retro page (P3.10): starting it
 * from its card with "Which team is yours?", the teams panel (a team's top
 * items, our last retro's top 3 with its ticks and the room line in a
 * stubbed live room), team tags and "All teams" on cards, the filter, what
 * more than one team raised with the AI fallback (a preview, nothing on the
 * board before Add), the example, and the Markdown and JSON exports.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => {
  const calls: Array<[string, unknown]> = [];
  return { calls, log: (action: string, payload: unknown) => void calls.push([action, payload]) };
});
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: logs.log, toolRunId: "test-run" }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "", json: null as unknown }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, jsonData }: { markdown?: string; jsonData?: unknown }) => {
    exported.markdown = markdown ?? "";
    exported.json = jsonData ?? null;
    return null;
  },
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
// A live room in place of the real one (no visitor rooms in tests): with
// `room.live` it hands the Board its thumbs and marks the tab as in a live
// room (which turns a visitor's AI off), as the open room does.
const room = vi.hoisted(() => ({ live: false, ended: 0 }));
vi.mock("@/app/(tools)/retro/room/host-live-room", async () => {
  const { useEffect } = await import("react");
  const { enterLiveVisitorRoom } = await import("@/lib/realtime/live-visitor-room");
  return {
    RetroGoLive: ({
      onThumbsChange,
      handleRef,
    }: {
      onThumbsChange?: (t: unknown) => void;
      handleRef?: { current: { end: () => void } | null };
    }) => {
      useEffect(() => {
        if (!room.live) return;
        const leave = enterLiveVisitorRoom();
        onThumbsChange?.({ poll: null, open: () => {}, close: () => {}, clear: () => {} });
        // The signed end, as the open room hands the Board.
        if (handleRef) handleRef.current = { end: () => void (room.ended += 1) };
        return () => {
          if (handleRef) handleRef.current = null;
          leave();
        };
      }, [onThumbsChange, handleRef]);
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
import { buildOverallExample } from "@/app/(tools)/retro/example";
import { blankRetroBoard } from "@/lib/retro/board";
import { RETRO_ACTIONS } from "@/lib/history/event-actions";
import {
  OVERALL_RETRO_AI_SENDS,
  OVERALL_RETRO_ROOM_NOTE,
  TOP_ITEMS_ROOM_NOTE,
} from "@/lib/site/org-disclosure";
import { dismissUndoToasts } from "@/lib/utils/undoable";

const TEAMS = ["Checkout", "Payments", "Data"];

let n = 0;
function card(over: Partial<RetroCard> = {}): RetroCard {
  n += 1;
  return {
    id: `c${n}`,
    columnKey: "between-us",
    text: `Card ${n}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  };
}

const overall = (cards: RetroCard[], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: TEAMS }),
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
const panel = async () =>
  (await screen.findByRole("heading", { name: "Teams" }, { timeout: 3000 })).closest(
    "section"
  ) as HTMLElement;
const logged = (action: string) => logs.calls.filter(([a]) => a === action).map(([, p]) => p);
/** The Undo toasts shown so far (the real `undoable`, over the mocked toast), oldest first. */
const undoToasts = () =>
  toastSpy.mock.calls
    .map(([label, opts]) => ({
      label: label as string,
      opts: opts as { id?: string; action?: { label: string; onClick: () => void } },
    }))
    .filter((t) => t.opts?.action?.label === "Undo");

beforeEach(() => {
  // The mocked toasts never close: forget the last test's open Undo toasts.
  dismissUndoToasts();
  toastSpy.mockClear();
  exported.markdown = "";
  exported.json = null;
  room.live = false;
  room.ended = 0;
  logs.calls.length = 0;
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    retroBoards: [],
    sprints: [],
    moodEntries: [],
    moodPulses: [],
    kudos: [],
    orgTeams: [],
    sosEntries: [],
    dependencyMaps: [],
    teamName: undefined,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("starting an overall retro", () => {
  it("picks the teams from the workspace or typed, defaults ours to our team's name, and starts", async () => {
    useWorkspaceStore.setState({
      teamName: "payments",
      orgTeams: [{ id: "t1", name: "Checkout" }] as never,
      sosEntries: [{ id: "sos1", team: "Payments" }] as never,
    });
    wrap(<RetroClient />);
    const open = screen.getByRole("button", { name: "Overall retro" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(open);
    const form = (
      await screen.findByRole("heading", { name: "Start an overall retro" }, { timeout: 3000 })
    ).closest("section") as HTMLElement;
    const ui = within(form);
    fireEvent.click(ui.getByRole("button", { name: "Checkout" }));
    fireEvent.click(ui.getByRole("button", { name: "Payments" }));
    expect(ui.getByRole("button", { name: "Checkout" })).toHaveAttribute("aria-pressed", "true");
    expect((ui.getByLabelText("Which team is yours?") as HTMLSelectElement).value).toBe("Payments");
    fireEvent.change(ui.getByLabelText("Add a team"), { target: { value: "Data" } });
    fireEvent.click(ui.getByRole("button", { name: "Add team" }));
    expect(ui.getByRole("button", { name: "Data" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(ui.getByRole("button", { name: "Start the overall retro" }));

    const board = current()!;
    expect(board.format.id).toBe("overall");
    expect(board.teams).toEqual(TEAMS);
    expect("sprintId" in board).toBe(false);
    expect(logged(RETRO_ACTIONS.TEAMS_SET)).toEqual([{ teams: 3 }]);
    const teams = within(await panel());
    // Ours lives on in the page for the board's life.
    expect((teams.getByLabelText("Which team is yours?") as HTMLSelectElement).value).toBe(
      "Payments"
    );
    expect(screen.queryByText("Retro for")).toBeNull();
  });

  it("asks for at least two teams, and refuses a repeat", async () => {
    useWorkspaceStore.setState({ orgTeams: [{ id: "t1", name: "Checkout" }] as never });
    wrap(<RetroClient />);
    fireEvent.click(screen.getByRole("button", { name: "Overall retro" }));
    const form = (
      await screen.findByRole("heading", { name: "Start an overall retro" }, { timeout: 3000 })
    ).closest("section") as HTMLElement;
    const ui = within(form);
    fireEvent.click(ui.getByRole("button", { name: "Checkout" }));
    fireEvent.change(ui.getByLabelText("Add a team"), { target: { value: " checkout " } });
    fireEvent.click(ui.getByRole("button", { name: "Add team" }));
    expect(ui.getByText("“Checkout” is taking part already.")).toBeInTheDocument();
    fireEvent.click(ui.getByRole("button", { name: "Start the overall retro" }));
    expect(ui.getByText("Add at least 2 teams.")).toHaveAttribute("role", "alert");
    expect(current()).toBeUndefined();
  });

  it("offers as chips only the known names that can be a team's", async () => {
    const sentence = `Waiting on legal ${"review ".repeat(8)}`.trim();
    expect(sentence.length).toBeGreaterThan(60);
    useWorkspaceStore.setState({
      sosEntries: [
        { id: "sos1", team: "Payments", blockedBy: sentence },
        { id: "sos2", team: "Checkout", blockedBy: "Platform" },
      ] as never,
    });
    wrap(<RetroClient />);
    fireEvent.click(screen.getByRole("button", { name: "Overall retro" }));
    const form = (
      await screen.findByRole("heading", { name: "Start an overall retro" }, { timeout: 3000 })
    ).closest("section") as HTMLElement;
    const ui = within(form);
    expect(ui.getAllByRole("button", { pressed: false }).map((b) => b.textContent)).toEqual([
      "Payments",
      "Checkout",
      "Platform",
    ]);
    expect(ui.queryByRole("button", { name: sentence })).toBeNull();
  });

  it("marks an overall retro under Past retros, and a team's never", () => {
    useWorkspaceStore.setState({
      retroBoards: [
        { ...overall([card()]), id: "retro:o", archivedAt: "2026-11-20T10:00:00.000Z" },
        {
          ...blankRetroBoard(retroFormats[0]),
          id: "retro:t",
          archivedAt: "2026-11-10T10:00:00.000Z",
          cards: [card({ columnKey: "start" })],
        },
      ],
    });
    wrap(<RetroClient />);
    const past = screen.getByRole("heading", { name: "Past retros" }).closest("section")!;
    expect(within(past as HTMLElement).getAllByText("Overall")).toHaveLength(1);
    expect(within(past as HTMLElement).getByText(/· Overall retro ·/)).toBeInTheDocument();
  });

  it("loads the example from the form: three teams, ours off, never our last retro's cards", async () => {
    wrap(<RetroClient />);
    fireEvent.click(screen.getByRole("button", { name: "Overall retro" }));
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "Load an overall retro example" },
        { timeout: 3000 }
      )
    );
    expect(current()?.teams).toEqual(TEAMS);
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    const teams = within(await panel());
    expect(teams.getByLabelText("Which team is yours?")).toBeDisabled();
    expect(teams.queryByRole("button", { name: "Add our last retro's top 3" })).toBeNull();
    expect(logged(RETRO_ACTIONS.TEAMS_SET)).toEqual([]);
  });

  it("clears the overall example whole, cards added to it too, so its teams never stay", async () => {
    wrap(<RetroClient />);
    fireEvent.click(screen.getByRole("button", { name: "Overall retro" }));
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "Load an overall retro example" },
        { timeout: 3000 }
      )
    );
    const ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Checkout's top items, one per line"), {
      target: { value: "Releases wait for sign-off" },
    });
    fireEvent.click(ui.getByRole("button", { name: "Add Checkout's top items" }));
    const example = current()!;
    expect(example.cards).toHaveLength(10);

    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    // No board is left with the example's made-up teams: back to the picker.
    expect(current()).toBeUndefined();
    expect(
      (useWorkspaceStore.getState().retroBoards ?? []).some((b) =>
        (b.teams ?? []).includes("Checkout")
      )
    ).toBe(false);
    expect(screen.getByRole("button", { name: "Overall retro" })).toBeInTheDocument();
    const cleared = undoToasts().at(-1)!;
    expect(cleared.label).toBe("Cleared the example");
    expect((cleared.opts as { description?: string }).description).toBe(
      "With the 1 card added to it: its teams were the example's."
    );

    // Undo brings the board back as it was.
    act(() => cleared.opts.action!.onClick());
    expect(current()).toEqual(example);
  });

  it("ends a live room before Clear example takes the overall example away", async () => {
    room.live = true;
    useWorkspaceStore.setState({
      retroBoards: [
        {
          id: "retro:current",
          ...buildOverallExample(),
          cards: [...buildOverallExample().cards, card({ team: "Data", text: "Our own card" })],
        } as RetroBoard,
      ],
    });
    wrap(<RetroClient />);
    await panel();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(room.ended).toBe(1);
    expect(current()).toBeUndefined();
  });
});

describe("the teams panel", () => {
  it("adds a team's top items, one per line, tagged with the team", async () => {
    useWorkspaceStore.setState({ retroBoards: [overall([])] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Team"), { target: { value: "Data" } });
    const box = ui.getByLabelText("Data's top items, one per line");
    fireEvent.change(box, { target: { value: "1\n2\n3\n4\n5\n6" } });
    fireEvent.click(ui.getByRole("button", { name: "Add Data's top items" }));
    expect(ui.getByText("Add at most 5 items at a time.")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "Schema changes land late\n\nNo shared test data" } });
    fireEvent.click(ui.getByRole("button", { name: "Add Data's top items" }));
    const cards = current()!.cards;
    expect(cards.map((c) => [c.text, c.team, c.columnKey])).toEqual([
      ["Schema changes land late", "Data", "between-us"],
      ["No shared test data", "Data", "between-us"],
    ]);
    expect(logged(RETRO_ACTIONS.TEAM_ITEMS_ADDED)).toEqual([{ count: 2, ours: false }]);
  });

  it("gives each team's add its own Undo, so the second one's leaves the first team's cards", async () => {
    useWorkspaceStore.setState({ retroBoards: [overall([])] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Checkout's top items, one per line"), {
      target: { value: "Releases wait for sign-off\nShared envs are booked out" },
    });
    fireEvent.click(ui.getByRole("button", { name: "Add Checkout's top items" }));
    fireEvent.change(ui.getByLabelText("Team"), { target: { value: "Payments" } });
    fireEvent.change(ui.getByLabelText("Payments's top items, one per line"), {
      target: { value: "Card flow tests queue" },
    });
    fireEvent.click(ui.getByRole("button", { name: "Add Payments's top items" }));
    expect(current()!.cards.map((c) => c.team)).toEqual(["Checkout", "Checkout", "Payments"]);

    const toasts = undoToasts();
    expect(toasts.map((t) => t.label)).toEqual([
      "Added 2 cards from Checkout",
      "Added 1 card from Payments",
    ]);
    // Two toasts, never one updated in place.
    expect(toasts[0].opts.id).not.toBe(toasts[1].opts.id);
    act(() => toasts[1].opts.action!.onClick());
    expect(current()!.cards.map((c) => [c.text, c.team])).toEqual([
      ["Releases wait for sign-off", "Checkout"],
      ["Shared envs are booked out", "Checkout"],
    ]);
  });

  it("previews our last retro's top 3, all ticked, and adds the ticked ones as ours", async () => {
    const last: RetroBoard = {
      ...blankRetroBoard(retroFormats[0]),
      id: "retro:2026-11-20T10:00:00.000Z",
      archivedAt: "2026-11-20T10:00:00.000Z",
      cards: [
        card({ id: "l1", columnKey: "stop", text: "Long reviews", votes: 4 }),
        card({ id: "l2", columnKey: "stop", text: "Late merges", votes: 3 }),
        card({ id: "l3", columnKey: "start", text: "Pair more", votes: 2 }),
        card({
          id: "l4",
          columnKey: "start",
          text: "Fix flaky tests",
          votes: 9,
          isActionItem: true,
        }),
        card({ id: "l5", columnKey: "start", text: "Quiet", votes: 0 }),
      ],
    };
    useWorkspaceStore.setState({ retroBoards: [last, overall([])] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(ui.queryByRole("button", { name: "Add our last retro's top 3" })).toBeNull();
    fireEvent.change(ui.getByLabelText("Which team is yours?"), { target: { value: "Checkout" } });
    const toggle = ui.getByRole("button", { name: "Add our last retro's top 3" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const boxes = ui.getAllByRole("checkbox");
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([true, true, true]);
    expect(ui.getByLabelText(/Long reviews/)).toBeChecked();
    expect(ui.queryByText(/Fix flaky tests/)).toBeNull();
    expect(ui.queryByText(TOP_ITEMS_ROOM_NOTE)).toBeNull();
    fireEvent.click(ui.getByLabelText(/Late merges/));
    fireEvent.click(ui.getByRole("button", { name: "Add the ticked cards" }));
    expect(current()!.cards.map((c) => [c.text, c.team])).toEqual([
      ["Long reviews", "Checkout"],
      ["Pair more", "Checkout"],
    ]);
    expect(logged(RETRO_ACTIONS.TEAM_ITEMS_ADDED)).toEqual([{ count: 2, ours: true }]);
    // Focus goes back to the toggle, and the cards now on the board can't be added twice.
    expect(document.activeElement).toBe(toggle);
    fireEvent.click(toggle);
    expect(ui.getByLabelText(/Long reviews/)).toBeDisabled();
  });

  it("tells no own retro apart from one whose cards all stay behind", async () => {
    useWorkspaceStore.setState({ retroBoards: [overall([])] });
    const { unmount } = wrap(<RetroClient />);
    let ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Which team is yours?"), { target: { value: "Data" } });
    fireEvent.click(ui.getByRole("button", { name: "Add our last retro's top 3" }));
    expect(ui.getByText("None of Data's own retros is under Past retros yet.")).toBeInTheDocument();
    unmount();

    const actionsOnly: RetroBoard = {
      ...blankRetroBoard(retroFormats[0]),
      id: "retro:2026-11-20T10:00:00.000Z",
      archivedAt: "2026-11-20T10:00:00.000Z",
      cards: [card({ columnKey: "start", text: "Fix flaky tests", votes: 5, isActionItem: true })],
    };
    useWorkspaceStore.setState({ retroBoards: [actionsOnly, overall([])] });
    wrap(<RetroClient />);
    ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Which team is yours?"), { target: { value: "Data" } });
    fireEvent.click(ui.getByRole("button", { name: "Add our last retro's top 3" }));
    expect(
      ui.getByText(
        "Our last retro (Start / Stop / Continue) has no cards to bring, only action items."
      )
    ).toBeInTheDocument();
    expect(ui.queryByText(/under Past retros yet/)).toBeNull();
    expect(ui.queryByRole("button", { name: "Add the ticked cards" })).toBeNull();
  });

  it("in a live room, says the top 3 will show to everyone and that tags stay on the board", async () => {
    room.live = true;
    const last: RetroBoard = {
      ...blankRetroBoard(retroFormats[0]),
      id: "retro:x",
      archivedAt: "2026-11-20T10:00:00.000Z",
      cards: [card({ columnKey: "stop", text: "Long reviews", votes: 4 })],
    };
    useWorkspaceStore.setState({ retroBoards: [last, overall([])] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(ui.getByText(OVERALL_RETRO_ROOM_NOTE)).toBeInTheDocument();
    fireEvent.change(ui.getByLabelText("Which team is yours?"), { target: { value: "Data" } });
    fireEvent.click(ui.getByRole("button", { name: "Add our last retro's top 3" }));
    expect(ui.getByText(TOP_ITEMS_ROOM_NOTE)).toBeInTheDocument();
  });

  it("tags a card with its team, and an action with the team that takes it or all teams", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        overall(
          [
            card({ id: "raised", text: "Shared envs" }),
            card({ id: "act", text: "One calendar", isActionItem: true }),
          ],
          { phase: "actions" }
        ),
      ],
    });
    wrap(<RetroClient />);
    await panel();
    const team = screen.getByRole("combobox", { name: "Team of “Shared envs”" });
    expect(within(team).queryByRole("option", { name: "All teams" })).toBeNull();
    fireEvent.change(team, { target: { value: "Payments" } });
    const takes = screen.getByRole("combobox", { name: "Which team takes “One calendar”?" });
    fireEvent.change(takes, { target: { value: "*" } });
    const cards = current()!.cards;
    expect(cards.find((c) => c.id === "raised")?.team).toBe("Payments");
    expect(cards.find((c) => c.id === "act")?.team).toBe("*");
    expect(
      (
        screen.getByRole("combobox", {
          name: "Which team takes “One calendar”?",
        }) as HTMLSelectElement
      ).selectedOptions[0].textContent
    ).toBe("All teams");
    expect(logged(RETRO_ACTIONS.CARD_TEAM_SET)).toEqual([
      { action: false, allTeams: false },
      { action: true, allTeams: true },
    ]);
    fireEvent.change(screen.getByRole("combobox", { name: "Team of “Shared envs”" }), {
      target: { value: "" },
    });
    expect("team" in current()!.cards.find((c) => c.id === "raised")!).toBe(false);
  });

  it("filters the columns by team", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        overall([
          card({ text: "Alpha line", team: "Checkout" }),
          card({ text: "Beta line", team: "Payments" }),
          card({ text: "Gamma line" }),
        ]),
      ],
    });
    wrap(<RetroClient />);
    const ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Show cards from"), { target: { value: "Checkout" } });
    expect(screen.getByRole("button", { name: "Alpha line" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Beta line" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Gamma line" })).toBeNull();
    expect(ui.getByText("Showing 1 of 3 cards.")).toBeInTheDocument();
    fireEvent.change(ui.getByLabelText("Show cards from"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Gamma line" })).toBeInTheDocument();
  });

  it("tags a card written into a column with the filtered team, so it stays in view", async () => {
    useWorkspaceStore.setState({
      retroBoards: [overall([card({ text: "Alpha line", team: "Checkout" })])],
    });
    wrap(<RetroClient />);
    const ui = within(await panel());
    fireEvent.change(ui.getByLabelText("Show cards from"), { target: { value: "Checkout" } });
    expect(ui.getByText("A card you write in a column now is Checkout's.")).toBeInTheDocument();
    const box = screen.getByLabelText("New card for Gets in the way between teams");
    fireEvent.change(box, { target: { value: "Release trains clash" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(current()!.cards.find((c) => c.text === "Release trains clash")?.team).toBe("Checkout");
    expect(screen.getByRole("button", { name: "Release trains clash" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "It's Checkout's, as Show cards from is on Checkout."
      )
    );
  });

  it("puts the filter back on every team when an add would land hidden", async () => {
    useWorkspaceStore.setState({
      retroBoards: [overall([card({ text: "Alpha line", team: "Checkout" })])],
    });
    wrap(<RetroClient />);
    const ui = within(await panel());
    const filter = ui.getByLabelText("Show cards from") as HTMLSelectElement;
    fireEvent.change(filter, { target: { value: "Checkout" } });
    fireEvent.change(ui.getByLabelText("Team"), { target: { value: "Payments" } });
    fireEvent.change(ui.getByLabelText("Payments's top items, one per line"), {
      target: { value: "Card flow tests queue" },
    });
    fireEvent.click(ui.getByRole("button", { name: "Add Payments's top items" }));
    expect(filter.value).toBe("");
    expect(screen.getByRole("button", { name: "Card flow tests queue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alpha line" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Added 1 card from Payments to Gets in the way between teams. Show cards from is back on Every team, so the new card shows."
      )
    );

    // On "Actions for all teams", a card written into a column would hide too.
    fireEvent.change(filter, { target: { value: "*" } });
    const box = screen.getByLabelText("New card for Helps across teams");
    fireEvent.change(box, { target: { value: "Shared demo day" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(filter.value).toBe("");
    expect("team" in current()!.cards.find((c) => c.text === "Shared demo day")!).toBe(false);
    expect(screen.getByRole("button", { name: "Shared demo day" })).toBeInTheDocument();
  });

  it("moves focus to the filter when a re-tag hides the card, and says why", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        overall([
          card({ id: "a", text: "Alpha line", team: "Checkout" }),
          card({ id: "b", text: "Beta line", team: "Checkout" }),
        ]),
      ],
    });
    wrap(<RetroClient />);
    const ui = within(await panel());
    const filter = ui.getByLabelText("Show cards from");
    fireEvent.change(filter, { target: { value: "Checkout" } });
    const team = screen.getByRole("combobox", { name: "Team of “Alpha line”" });
    team.focus();
    fireEvent.change(team, { target: { value: "Payments" } });
    expect(current()!.cards.find((c) => c.id === "a")?.team).toBe("Payments");
    expect(screen.queryByRole("button", { name: "Alpha line" })).toBeNull();
    expect(document.activeElement).toBe(filter);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "“Alpha line” is Payments's now. It's hidden while Show cards from is on Checkout."
      )
    );
    // A re-tag that keeps the card in view leaves focus where it is.
    fireEvent.change(filter, { target: { value: "" } });
    const beta = screen.getByRole("combobox", { name: "Team of “Beta line”" });
    beta.focus();
    fireEvent.change(beta, { target: { value: "Payments" } });
    expect(current()!.cards.find((c) => c.id === "b")?.team).toBe("Payments");
    expect(document.activeElement).toBe(beta);
  });

  it("hides the sprint, its facts and its kudos, and credits where the format comes from", async () => {
    useWorkspaceStore.setState({ retroBoards: [overall([card({ team: "Data" })])] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(screen.queryByText("Retro for")).toBeNull();
    expect(screen.queryByText(/Facts from/)).toBeNull();
    expect(screen.queryByText(/Kudos from/)).toBeNull();
    const credit = ui.getByRole("link", { name: /After the Overall Retrospective in LeSS/ });
    expect(credit).toHaveAttribute("href", "https://less.works/");
    expect(credit).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("raised by more than one team", () => {
  const shared = () =>
    overall([
      card({ id: "a", team: "Checkout", text: "Test environments are booked out" }),
      card({ id: "b", team: "Payments", text: "We queue for test environments" }),
    ]);

  it("lists the words two teams share, and adds a theme from the fallback only on Add", async () => {
    useWorkspaceStore.setState({ retroBoards: [shared()] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(ui.getByRole("heading", { name: "Raised by more than one team" })).toBeInTheDocument();
    expect(ui.getByText(/^Raised by 2 teams: /)).toBeInTheDocument();
    // AI is off here: no line about what Ask Amr sends.
    expect(ui.queryByText(OVERALL_RETRO_AI_SENDS)).toBeNull();
    fireEvent.click(ui.getByRole("button", { name: "Find shared themes without AI" }));
    await ui.findByRole("heading", { name: "Themes more than one team raised" });
    expect(ui.getByText(/Suggested without AI/)).toBeInTheDocument();
    // A preview: nothing reached the board yet.
    expect(current()!.cards).toHaveLength(2);
    await act(async () => {
      fireEvent.click(
        ui.getByRole("button", { name: /^Add: .*\(raised by Checkout and Payments\)/ })
      );
    });
    const added = current()!.cards.find((c) => c.columnKey === "system");
    expect(added?.text).toMatch(/\(raised by Checkout and Payments\)$/);
    expect(added?.team).toBeUndefined();
    expect(logged(RETRO_ACTIONS.THEMES_ADDED)).toEqual([{ count: 1, source: "fallback" }]);
  });

  it("in a live room, offers the fallback, sends nothing, and keeps it a preview until Add", async () => {
    // Visitor AI is on in this build: only the open room turns it off.
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    room.live = true;
    useWorkspaceStore.setState({ retroBoards: [shared()] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(ui.getByText(OVERALL_RETRO_ROOM_NOTE)).toBeInTheDocument();
    const ask = await ui.findByRole(
      "button",
      { name: "Find shared themes without AI" },
      { timeout: 3000 }
    );
    expect(ui.queryByRole("button", { name: "Ask Amr to name shared themes" })).toBeNull();
    // The AI line shows only while the button would send: not in the room.
    expect(ui.queryByText(OVERALL_RETRO_AI_SENDS)).toBeNull();
    const before = current()!.cards;
    fireEvent.click(ask);
    await ui.findByRole("heading", { name: "Themes more than one team raised" });
    expect(ui.getByText(/Suggested without AI/)).toBeInTheDocument();
    // A preview: nothing reached the board, so nothing reached the room.
    expect(current()!.cards).toEqual(before);
    await act(async () => {
      fireEvent.click(
        ui.getByRole("button", { name: /^Add: .*\(raised by Checkout and Payments\)/ })
      );
    });
    const system = current()!.cards.filter((c) => c.columnKey === "system");
    expect(system).toHaveLength(1);
    expect(system[0].text).toMatch(/\(raised by Checkout and Payments\)$/);
    expect(logged(RETRO_ACTIONS.THEMES_ADDED)).toEqual([{ count: 1, source: "fallback" }]);
  });

  it("names what Ask Amr sends, only while the button will send", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    useWorkspaceStore.setState({ retroBoards: [shared()] });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(
      await ui.findByRole("button", { name: "Ask Amr to name shared themes" }, { timeout: 3000 })
    ).toBeInTheDocument();
    expect(ui.getByText(OVERALL_RETRO_AI_SENDS)).toBeInTheDocument();
  });

  it("says once that no theme came back from two teams", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        overall([
          card({ team: "Checkout", text: "Releases wait for sign-off" }),
          card({ team: "Payments", text: "Fraud model pairing" }),
        ]),
      ],
    });
    wrap(<RetroClient />);
    const ui = within(await panel());
    fireEvent.click(ui.getByRole("button", { name: "Find shared themes without AI" }));
    const none = await ui.findByText("No theme was raised by more than one team.");
    // The announcer says it; the line itself is no second live region.
    expect(none).not.toHaveAttribute("role");
    expect(none.closest("[role=status],[aria-live]")).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "No theme raised by more than one team."
      )
    );
  });

  it("asks for tags from two teams before Amr can look", async () => {
    useWorkspaceStore.setState({
      retroBoards: [overall([card({ team: "Checkout" }), card({ team: "Checkout" })])],
    });
    wrap(<RetroClient />);
    const ui = within(await panel());
    expect(
      ui.getByText("Nothing yet. When cards from two or more teams share a word, it shows here.")
    ).toBeInTheDocument();
    fireEvent.click(ui.getByRole("button", { name: "Find shared themes without AI" }));
    expect(ui.getAllByText("Tag cards from at least two teams first.").length).toBeGreaterThan(0);
  });
});

describe("the exports", () => {
  it("carry the teams in the Markdown and the JSON", async () => {
    useWorkspaceStore.setState({
      retroBoards: [overall([card({ team: "Data", text: "Schema changes", isActionItem: true })])],
    });
    wrap(<RetroClient />);
    await panel();
    expect(exported.markdown).toContain("## Teams");
    expect(exported.markdown).toContain("## Raised by more than one team");
    expect(exported.markdown).toContain("— Team: Data");
    expect((exported.json as { teams?: string[] }).teams).toEqual(TEAMS);
  });
});
