import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import type { HistoryLogger } from "@/lib/history/use-history-logger";
import { retroFormats } from "@/lib/constants/retro-formats";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";
import type { RoomTimerView } from "@/app/(tools)/retro/room/use-retro-room";
import type { WallRoundScreen } from "@/lib/realtime/wall-room/use-wall-room";

/**
 * Retro's timers, by behaviour: the Board rings the shared alarm once as
 * its timebox crosses zero and counts the overtime; its clock is right after
 * a reload, behind another tab and in two tabs; a participant's view
 * of the room timer rings at zero and keeps counting through the host's
 * next snapshot; a promoted host's widget gets the same; and the big
 * screen draws a Retro round (and a wall round) without leaking hidden
 * text.
 */

const alarm = vi.hoisted(() => ({ timesUp: vi.fn() }));
vi.mock("@/lib/celebrate/chime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/chime")>()),
  timesUp: alarm.timesUp,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test-run" }),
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

import { Board } from "@/app/(tools)/retro/components/board";
import { RoomTimerReadout, useRoomTimerAlarm } from "@/app/(tools)/retro/room/room-controls";
import { RetroBigScreenRound, useBoardTimer } from "@/app/(tools)/retro/room/big-screen";
import { WallBigScreenRound } from "@/components/collab/wall-room/host-wall-room";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";

const T0 = Date.parse("2026-11-12T09:00:00Z");
const logger: HistoryLogger = { log: () => {}, toolRunId: "test-run" };
const format = retroFormats[0]; // Start / Stop / Continue

beforeEach(() => {
  vi.useFakeTimers({
    now: T0,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  alarm.timesUp.mockClear();
  useAlarmPrefs.setState({ sound: false });
});
afterEach(() => vi.useRealTimers());

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function card(id: string, columnKey: string, o: Partial<RetroCard> = {}): RetroCard {
  return {
    id,
    columnKey,
    text: `Card ${id}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...o,
  };
}

function makeBoard(o: Partial<BoardState> = {}): BoardState {
  return {
    format,
    phase: "write",
    cards: [],
    userVotes: 0,
    timerSeconds: 300,
    timerRunning: false,
    discussingIndex: 0,
    ...o,
  };
}

describe("the Retro board's timebox", () => {
  function Harness({ initial }: { initial: BoardState }) {
    const [state, setState] = useState(initial);
    return (
      <LiveAnnouncerProvider>
        <Board
          state={state}
          onUpdate={(updater) => setState((prev) => updater(prev))}
          onReset={() => {}}
          logger={logger}
        />
      </LiveAnnouncerProvider>
    );
  }

  it("rings once as it crosses zero, says so, and counts the overtime up", () => {
    render(<Harness initial={makeBoard({ timerSeconds: 2, timerRunning: true })} />);
    advance(1000);
    expect(alarm.timesUp).not.toHaveBeenCalled();
    advance(1000);
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Time's up")).toBeInTheDocument();
    advance(100);
    expect(screen.getByTestId("live-assertive")).toHaveTextContent("Time's up.");
    advance(7000);
    expect(screen.getByText("+0:07 over")).toBeInTheDocument();
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
  });

  it("doesn't ring for a board that was already at zero, and a new timebox clears the overtime", () => {
    render(<Harness initial={makeBoard({ timerSeconds: 1, timerRunning: true })} />);
    advance(1000);
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
    const box = screen.getByRole("group", { name: "Timebox" });
    fireEvent.click(within(box).getAllByRole("button")[0]);
    expect(screen.queryByText(/over$/)).toBeNull();
    expect(screen.queryByText("Time's up")).toBeNull();
  });
});

describe("the Retro board's timebox, by the wall clock", () => {
  /** What the browser stores: every page open on the board reads and saves this one copy. */
  let saved: BoardState;
  let pages: Set<(board: BoardState) => void>;
  let saves = 0;

  function Page({ name }: { name: string }) {
    const [state, setState] = useState(saved);
    useEffect(() => {
      pages.add(setState);
      // What the board saved as it opened, before this subscribed.
      setState(saved);
      return () => void pages.delete(setState);
    }, []);
    return (
      <LiveAnnouncerProvider>
        <section aria-label={name}>
          <Board state={state} onUpdate={save} onReset={() => {}} logger={logger} />
        </section>
      </LiveAnnouncerProvider>
    );
  }
  const save = (updater: (prev: BoardState) => BoardState) => {
    saved = updater(saved);
    saves++;
    for (const read of Array.from(pages)) read(saved);
  };
  const page = (name: string) => within(screen.getByRole("region", { name }));
  const setVisible = (visible: boolean) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (visible ? "visible" : "hidden"),
    });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
  };

  beforeEach(() => {
    pages = new Set();
    saves = 0;
    saved = makeBoard();
  });
  afterEach(() => setVisible(true));

  it("goes on while the board is closed", () => {
    const { unmount } = render(<Page name="tab 1" />);
    fireEvent.click(page("tab 1").getByRole("button", { name: "Start" }));
    advance(3000);
    expect(page("tab 1").getByText("4:57")).toBeInTheDocument();
    unmount();
    advance(20_000);
    // Read back as a reload reads it: from what was saved.
    saved = JSON.parse(JSON.stringify(saved)) as BoardState;
    render(<Page name="tab 1" />);
    expect(page("tab 1").getByText("4:37")).toBeInTheDocument();
    expect(alarm.timesUp).not.toHaveBeenCalled();
  });

  it("runs at one second a second with the board open in two tabs", () => {
    render(
      <>
        <Page name="tab 1" />
        <Page name="tab 2" />
      </>
    );
    fireEvent.click(page("tab 1").getByRole("button", { name: "Start" }));
    const started = saves;
    advance(20_000);
    expect(page("tab 1").getByText("4:40")).toBeInTheDocument();
    expect(page("tab 2").getByText("4:40")).toBeInTheDocument();
    // The clock only redraws: nothing is saved (or synced) every second.
    expect(saves).toBe(started);
    fireEvent.click(page("tab 2").getByRole("button", { name: "Pause" }));
    advance(20_000);
    expect(page("tab 1").getByText("4:40")).toBeInTheDocument();
    expect(saved).toMatchObject({ timerSeconds: 280, timerRunning: false });
    expect(saved).not.toHaveProperty("timerEndsAt");
    fireEvent.click(page("tab 1").getByRole("button", { name: "Start" }));
    advance(10_000);
    expect(page("tab 2").getByText("4:30")).toBeInTheDocument();
  });

  it("rings at its end behind another tab, and shows the right time on coming back", () => {
    render(<Page name="tab 1" />);
    fireEvent.click(page("tab 1").getByRole("button", { name: "Start" }));
    setVisible(false);
    advance(240_000);
    setVisible(true);
    expect(page("tab 1").getByText("1:00")).toBeInTheDocument();
    setVisible(false);
    advance(59_000);
    expect(alarm.timesUp).not.toHaveBeenCalled();
    advance(1100);
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
    expect(saved).toMatchObject({ timerSeconds: 0, timerRunning: false });
  });

  it("opened after its end, says so without the alarm and counts from the end", () => {
    saved = makeBoard({ timerRunning: true, timerEndsAt: T0 - 15_000 });
    render(<Page name="tab 1" />);
    expect(page("tab 1").getByText("Time's up")).toBeInTheDocument();
    expect(page("tab 1").getByText("+0:15 over")).toBeInTheDocument();
    advance(100);
    expect(screen.getByTestId("live-assertive")).toHaveTextContent("Time's up.");
    expect(alarm.timesUp).not.toHaveBeenCalled();
  });

  it("opened the next day, just stands at zero", () => {
    saved = makeBoard({ timerRunning: true, timerEndsAt: T0 - 24 * 60 * 60 * 1000 });
    render(<Page name="tab 1" />);
    advance(2000);
    expect(page("tab 1").getByText("0:00")).toBeInTheDocument();
    expect(page("tab 1").queryByText(/over$/)).toBeNull();
    expect(alarm.timesUp).not.toHaveBeenCalled();
    expect(saved).toMatchObject({ timerSeconds: 0, timerRunning: false });
  });

  it("a board left running before end times were kept goes on from its count", () => {
    saved = makeBoard({ timerRunning: true, timerSeconds: 90 });
    render(<Page name="tab 1" />);
    advance(10_000);
    expect(page("tab 1").getByText("1:20")).toBeInTheDocument();
    expect(saved.timerEndsAt).toBe(T0 + 90_000);
  });
});

describe("a Retro participant's view of the room timer", () => {
  const view = (o: Partial<RoomTimerView>): RoomTimerView => ({
    running: true,
    remaining: 3,
    anchoredAt: Date.now(),
    ...o,
  });

  function Readout({ timer }: { timer: RoomTimerView | null }) {
    return (
      <LiveAnnouncerProvider>
        <RoomTimerReadout timer={timer} />
      </LiveAnnouncerProvider>
    );
  }

  it("rings once at zero, and keeps counting the overtime through the host's next snapshot", () => {
    const { rerender } = render(<Readout timer={view({})} />);
    expect(screen.getByRole("timer")).toHaveTextContent("0:03");
    advance(3100);
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("timer")).toHaveTextContent("Time's up");
    // The host's tab stopped at zero and says so.
    rerender(<Readout timer={view({ running: false, remaining: 0, anchoredAt: Date.now() })} />);
    advance(10_000);
    expect(screen.getByText("+0:10 over")).toBeInTheDocument();
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
  });

  it("shows time's up without a count for a timer first seen at zero, and doesn't ring", () => {
    render(<Readout timer={view({ running: false, remaining: 0 })} />);
    expect(screen.getByRole("timer")).toHaveTextContent("Time's up");
    advance(5000);
    expect(screen.queryByText(/over$/)).toBeNull();
    expect(alarm.timesUp).not.toHaveBeenCalled();
  });

  it("says politely when the host starts a timebox, as a start rather than a resume", () => {
    const { rerender } = render(<Readout timer={view({ running: false, remaining: 300 })} />);
    rerender(<Readout timer={view({ running: true, remaining: 300, anchoredAt: Date.now() })} />);
    advance(100);
    expect(screen.getByTestId("live-polite")).toHaveTextContent(
      "The host started the timer: 5 minutes left."
    );
  });

  it("says politely when the host pauses the timer", () => {
    const { rerender } = render(<Readout timer={view({ remaining: 120 })} />);
    advance(30_000);
    rerender(<Readout timer={view({ running: false, remaining: 90, anchoredAt: Date.now() })} />);
    advance(100);
    expect(screen.getByTestId("live-polite")).toHaveTextContent(
      "The host paused the timer: 1 minute 30 seconds left."
    );
  });
});

describe("a promoted host's Retro timer", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LiveAnnouncerProvider>{children}</LiveAnnouncerProvider>
  );

  it("rings once as its countdown crosses zero and says when, for the overtime", () => {
    const timer: RoomTimerView = { running: true, remaining: 1, anchoredAt: T0 };
    const { result, rerender } = renderHook(
      ({ countdown }: { countdown: number }) => useRoomTimerAlarm(timer, countdown),
      { wrapper, initialProps: { countdown: 1 } }
    );
    expect(result.current).toBeNull();
    advance(1000);
    rerender({ countdown: 0 });
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(T0 + 1000);
    rerender({ countdown: 0 });
    expect(alarm.timesUp).toHaveBeenCalledTimes(1);
    // A new timebox clears it.
    rerender({ countdown: 300 });
    expect(result.current).toBeNull();
  });

  it("doesn't ring for a timer already at zero when this person took over", () => {
    const timer: RoomTimerView = { running: false, remaining: 0, anchoredAt: T0 };
    const { result } = renderHook(() => useRoomTimerAlarm(timer, 0), { wrapper });
    expect(result.current).toBeNull();
    expect(alarm.timesUp).not.toHaveBeenCalled();
  });
});

describe("the Retro big screen", () => {
  it("in Write, shows how many cards each column holds and no card text", () => {
    const board = makeBoard({
      cards: [
        card("a", "start", { text: "Pair more" }),
        card("b", "start", { text: "Secret one" }),
        card("c", "stop", { text: "Long standups" }),
        card("d", "start", { text: "Merged in", groupedWith: "a" }),
      ],
    });
    render(<RetroBigScreenRound board={board} />);
    expect(screen.getByRole("heading", { name: "Write phase" })).toBeInTheDocument();
    const counts = within(screen.getByRole("list", { name: "Cards per column" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(counts).toEqual(["Start2", "Stop1", "Continue0"]);
    expect(screen.queryByText(/Pair more|Secret one|Long standups/)).toBeNull();
  });

  it("from Discuss on, lists everyone's top cards by votes (cards hide only in Write), a group's added to its top card", () => {
    const board = makeBoard({
      phase: "discuss",
      cards: [
        card("a", "start", { text: "Pair more", votes: 2 }),
        card("b", "stop", { text: "Secret one", votes: 8 }),
        card("c", "stop", { text: "Long standups", votes: 5 }),
        card("d", "start", { text: "Merged in", votes: 7, groupedWith: "a" }),
      ],
    });
    render(<RetroBigScreenRound board={board} />);
    const top = within(screen.getByRole("list", { name: "Top cards" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    // "Secret one" was a participant's, hidden while people wrote: it shows now.
    expect(top).toEqual(["Pair more9 votes", "Secret one8 votes", "Long standups5 votes"]);
  });

  it("on a Lean Coffee board, lists the topics as its runner orders them, groups' votes counted", () => {
    const board = makeBoard({
      format: retroFormats.find((f) => f.id === "lean-coffee")!,
      phase: "discuss",
      cards: [
        card("a", "to-discuss", { text: "Flaky tests", votes: 2 }),
        card("b", "to-discuss", { text: "CI is red", votes: 3, groupedWith: "a" }),
        card("c", "to-discuss", { text: "Long stand-ups", votes: 3 }),
      ],
    });
    render(<RetroBigScreenRound board={board} />);
    const top = within(screen.getByRole("list", { name: "Top cards" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(top).toEqual(["Flaky tests5 votes", "Long stand-ups3 votes"]);
  });

  describe("a Lean Coffee thumbs vote", () => {
    const board = makeBoard({ phase: "discuss" });
    const vote = { id: "poll_0000000001", topic: "Standups" };
    const shown = () => screen.getByRole("region", { name: "Keep going or move on?" });

    it("shows how many voted while it's open, not what", () => {
      render(<RetroBigScreenRound board={board} poll={{ ...vote, open: true, voters: 2 }} />);
      expect(shown()).toHaveTextContent("2 people have voted");
      expect(shown()).not.toHaveTextContent(/Keep going \d/);
    });

    it.each([
      ["no voters", 0, "Nobody voted, so there are no totals. Decide together."],
      ["1 voter", 1, "Only 1 person voted, so the totals stay hidden. Decide together."],
      ["2 voters", 2, "Only 2 people voted, so the totals stay hidden. Decide together."],
    ])("closed with %s, shows no totals", (_label, n, line) => {
      // Even a split a host sent anyway isn't shown.
      render(
        <RetroBigScreenRound
          board={board}
          poll={{ ...vote, open: false, voters: n, keep: 0, move: n }}
        />
      );
      expect(screen.getByText(line)).toBeInTheDocument();
      expect(shown()).not.toHaveTextContent(/Keep going \d|Move on \d|Most want|a tie/);
    });

    it("closed with 3 voters, shows the totals, and a tie as before", () => {
      const { rerender } = render(
        <RetroBigScreenRound
          board={board}
          poll={{ ...vote, open: false, voters: 3, keep: 2, move: 1 }}
        />
      );
      expect(screen.getByText("Keep going 2 · Move on 1")).toBeInTheDocument();
      expect(screen.getByText("Most want to keep going.")).toBeInTheDocument();
      rerender(
        <RetroBigScreenRound
          board={board}
          poll={{ ...vote, open: false, voters: 4, keep: 2, move: 2 }}
        />
      );
      expect(screen.getByText("Keep going 2 · Move on 2")).toBeInTheDocument();
      expect(screen.getByText("It's a tie: the facilitator decides.")).toBeInTheDocument();
      expect(shown()).not.toHaveTextContent(/stay hidden|no totals/);
    });
  });

  it("shows the board's own timer while it runs and once it ran out, not while it sits paused", () => {
    const { result, rerender } = renderHook(
      ({ s, running }: { s: number; running: boolean }) =>
        useBoardTimer({ timerSeconds: s, timerRunning: running }),
      { initialProps: { s: 300, running: false } }
    );
    expect(result.current).toBeNull();
    rerender({ s: 2, running: true });
    expect(result.current).toMatchObject({ endsAt: T0 + 2000, pausedSeconds: 2 });
    advance(2000);
    rerender({ s: 0, running: false });
    expect(result.current).toMatchObject({ endsAt: T0 + 2000, pausedSeconds: 0 });
    rerender({ s: 300, running: false });
    expect(result.current).toBeNull();
    // A running board says when it ends: the count is its, whenever this page draws it.
    const own = renderHook(
      ({ s, running }: { s: number; running: boolean }) =>
        useBoardTimer({
          timerSeconds: s,
          timerRunning: running,
          ...(running ? { timerEndsAt: T0 + 5000 } : {}),
        }),
      { initialProps: { s: 300, running: true } }
    );
    expect(own.result.current).toMatchObject({ endsAt: T0 + 5000 });
    advance(30_000);
    own.rerender({ s: 0, running: false });
    expect(own.result.current).toMatchObject({ endsAt: T0 + 5000, pausedSeconds: 0 });
    // First seen at zero: no end time to count from.
    const late = renderHook(() => useBoardTimer({ timerSeconds: 0, timerRunning: false }));
    expect(late.result.current).toBeNull();
  });
});

describe("a wall round on the big screen", () => {
  const round = (o: Partial<WallRoundScreen>): WallRoundScreen => ({
    id: "round_000001",
    prompt: "What slowed us down?",
    open: true,
    mode: "hidden",
    revealed: false,
    count: 3,
    posts: null,
    ...o,
  });

  it("shows only the count while posts are hidden until reveal", () => {
    render(<WallBigScreenRound round={round({})} />);
    expect(screen.getByRole("heading", { name: "What slowed us down?" })).toBeInTheDocument();
    expect(screen.getByText("3 posts so far, hidden until the host reveals them.")).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("shows the visible posts, never the ones the host hid", () => {
    render(
      <WallBigScreenRound
        round={round({
          mode: "live",
          revealed: true,
          posts: [
            { id: "p1", text: "Flaky CI", votes: 2, merged: [] },
            { id: "p2", text: "Off-topic rant", votes: 0, merged: [], hidden: true },
          ],
        })}
      />
    );
    expect(screen.getByText("Flaky CI")).toBeInTheDocument();
    expect(screen.queryByText("Off-topic rant")).toBeNull();
  });

  it("says the wall is opening before the first round", () => {
    render(<WallBigScreenRound round={null} />);
    expect(screen.getByText("The wall opens in a moment.")).toBeInTheDocument();
  });
});
