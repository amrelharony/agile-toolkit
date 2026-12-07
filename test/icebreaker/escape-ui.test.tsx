import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";

/**
 * Escape the Release on the page (P3.9 B2): the clue link, the clock on the
 * activity's own docked timer, the hints on this screen only, and a
 * finished run kept as counts only, with Undo. On one screen the summary
 * logs the finish and Amr cheers once, a milestone; on everyone's phones
 * the room's Save keeps the counts and the room's own end does the
 * cheering. The quiz runner and the room are stand-ins: the kit's own
 * tests cover them.
 */

vi.setConfig({ testTimeout: 30_000 });

const host = vi.hoisted(() => ({
  props: null as null | {
    game: { board: string; questions: { id: string; kind: string; prompt: string }[] } | null;
    onSave?: (result: unknown) => void | false | (() => void);
  },
}));
vi.mock("@/components/collab/quiz-room", () => ({
  QuizRoomHost: (props: { startLabel?: string }) => {
    host.props = props as typeof host.props;
    return <p>{props.startLabel}</p>;
  },
}));
vi.mock("@/components/quiz/practice-runner", () => ({
  PracticeRunner: (props: {
    game: { questions: { id: string }[] };
    onFinish?: (summary: unknown, state: unknown) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        props.onFinish?.(
          { right: 3, of: 4, points: 0, missed: ["lock-3"], left: 0 },
          {
            game: props.game,
            timed: false,
            phase: "done",
            index: 3,
            openedAt: null,
            answers: props.game.questions.map((q, i) => ({
              id: q.id,
              pick: [],
              fraction: i === 2 ? 0 : 1,
              right: i !== 2,
              points: 0,
            })),
          }
        )
      }
    >
      Finish the stand-in
    </button>
  ),
}));
const cheerSpy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: cheerSpy }));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
const logs = vi.hoisted(() => [] as [string, Record<string, unknown>][]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload: Record<string, unknown>) => logs.push([action, payload]),
  }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { IceBreakerClient } from "@/app/(tools)/icebreaker/icebreaker-client";
import { useIcebreakerSession, useIcebreakerSettings } from "@/app/(tools)/icebreaker/store";
import { useIcebreakerGameTab } from "@/app/(tools)/icebreaker/game-store";
import { icebreakers } from "@/lib/constants/icebreakers";
import { escapeLockItems } from "@/lib/icebreaker/escape-locks";
import { GAMES_INITIAL } from "@/lib/icebreaker/games-state";
import { useIcebreakerGames } from "@/lib/icebreaker/games-store";
import { readPlayHash } from "@/lib/icebreaker/play-pack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { claimDock, countdown, useDockTimer } from "@/lib/timer/dock-timer";

const ib = (id: string) => icebreakers.find((x) => x.id === id)!;
const LONG = { timeout: 10_000 };
const grid = () => screen.getByRole("heading", { name: "Browse All" }).parentElement as HTMLElement;
const tab = () => useIcebreakerGameTab.getState().session;
const results = () => useIcebreakerGames.getState().escapeResults;
const logged = (action: string) => logs.filter(([a]) => a === action).map(([, p]) => p);
const toastOf = (label: string) => {
  const call = [...toastSpy.mock.calls].reverse().find((c) => c[0] === label);
  expect(call, `toast "${label}"`).toBeTruthy();
  return call as unknown as [string, { id?: string; action?: { onClick: () => void } }];
};

async function openEscape() {
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <IceBreakerClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(within(grid()).getByRole("button", { name: ib("g-11").name }));
  fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
  await screen.findByRole("heading", { name: "Now playing: Escape the Release" }, LONG);
  await screen.findByRole("button", { name: "Play on this screen" }, LONG);
}

beforeEach(() => {
  host.props = null;
  cheerSpy.mockReset();
  toastSpy.mockReset();
  logs.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  useDockTimer.setState({ timer: null });
  useIcebreakerSettings.setState({ favorites: [], used: [], hideRecent: false });
  useIcebreakerSession.setState({ selectedId: null, runningId: null });
  useIcebreakerGameTab.setState({ session: null });
  useIcebreakerGames.setState({ ...GAMES_INITIAL });
  useWorkspaceStore.setState({ teamMembers: [], quizBanks: [] });
});
afterEach(() => vi.restoreAllMocks());

describe("Escape the Release, set up", () => {
  it("sends a clue link for the players picked, and logs that it went out", async () => {
    await openEscape();
    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    fireEvent.click(screen.getByRole("button", { name: "Send clue links" }));
    const link = screen.getByText(/\/icebreaker\/play#clues=/).textContent!;
    expect(readPlayHash(link.slice(link.indexOf("#")))).toEqual({
      kind: "clues",
      play: { chain: "stuck-release", players: 3 },
    });
    expect(logged("play_link_shared")).toEqual([{ game: "escape" }]);
    // The button goes once pressed: focus moves to the link's Copy the link.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Copy the link" })).toHaveFocus()
    );
    expect(screen.getByRole("button", { name: "Copy the clue cards" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show every clue here" }));
    expect(screen.getByText("Ben spoke straight after Eli.")).toBeInTheDocument();
  });
});

describe("Escape the Release on one screen", () => {
  it("runs the clock on the dock, shows hints here, and keeps the result as counts, cheering once", async () => {
    await openEscape();
    fireEvent.click(screen.getByRole("radio", { name: "4" }));
    fireEvent.click(screen.getByRole("radio", { name: "20 min" }));
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    await screen.findByRole("button", { name: "Finish the stand-in" }, LONG);
    expect(useDockTimer.getState().timer).toMatchObject({
      label: "Escape the Release",
      href: "/icebreaker",
      totalSeconds: 20 * 60,
    });
    expect(useIcebreakerSession.getState().runningId).toBe("g-11");
    expect(screen.getByText("The clock is on the docked timer.")).toBeInTheDocument();
    expect(logged("game_started")).toEqual([{ game: "escape", mode: "one-screen" }]);
    expect(logged("timer_started")).toEqual([{ promptId: "g-11", minutes: 20 }]);
    expect(tab()?.escape).toMatchObject({ chainId: "stuck-release", players: 4, minutes: 20 });

    fireEvent.click(screen.getByRole("button", { name: "Show a hint for Lock 1" }));
    const hint = screen.getByText("Start with who spoke first and last.");
    await waitFor(() => expect(hint).toHaveFocus());
    expect(tab()?.escape?.hints).toEqual({ "lock-1": 1 });

    fireEvent.click(screen.getByRole("button", { name: "Finish the stand-in" }));
    await waitFor(() => expect(results()).toHaveLength(1));
    expect(results()[0]).toMatchObject({
      chainId: "stuck-release",
      mode: "one-screen",
      players: 4,
      hints: 1,
      right: [1, 1, 0, 1],
      answered: [1, 1, 1, 1],
    });
    expect(Object.keys(results()[0]).sort()).toEqual(
      ["answered", "at", "chainId", "hints", "id", "mode", "players", "right", "seconds"].sort()
    );
    expect(logged("escape_finished")).toEqual([
      { seconds: expect.any(Number), hints: 1, opened: 3, players: 4 },
    ]);
    expect(cheerSpy).toHaveBeenCalledTimes(1);
    expect(cheerSpy).toHaveBeenCalledWith("icebreaker", "milestone");
    expect(useDockTimer.getState().timer).toBeNull();
    expect(
      await screen.findByRole("heading", { name: "Time to talk it over" }, LONG)
    ).toHaveFocus();
    // The run's clock stopped with it: no line about the dock.
    expect(screen.queryByText(/docked timer/)).toBeNull();
    expect(screen.getByText(/^Opened 3 of 4 locks in \d+:\d\d, with 1 hint: /)).toBeInTheDocument();
    expect(
      screen.getByText("Who held the piece you needed last, and how did you find out?")
    ).toBeInTheDocument();

    expect(screen.queryByText("This result isn't saved.")).toBeNull();

    // Undo takes back the stored result only: the summary stays, the locks don't start again.
    const [, opts] = toastOf("Saved the escape result");
    expect(opts.id).toBe(`ib-escape-save-${results()[0].id}`);
    act(() => opts.action!.onClick());
    await waitFor(() => expect(results()).toEqual([]));
    expect(tab()?.escape).toMatchObject({ finishedAt: expect.any(String), opened: 3 });
    expect(tab()?.escape?.resultId).toBeUndefined();
    expect(screen.getByRole("heading", { name: "Time to talk it over" })).toBeInTheDocument();
    expect(screen.getByText("This result isn't saved.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finish the stand-in" })).toBeNull();
    expect(screen.queryByText(/docked timer/)).toBeNull();
  });
});

describe("Escape the Release's clock line", () => {
  it("says when the dock stops timing the run, and when another timer holds it", async () => {
    await openEscape();
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    await screen.findByRole("button", { name: "Finish the stand-in" }, LONG);
    expect(screen.getByText("The clock is on the docked timer.")).toBeInTheDocument();

    // Stopped from the pill: nothing holds the dock, and nothing else is claimed.
    act(() => useDockTimer.getState().stop());
    expect(screen.getByText("The docked timer isn't timing this game.")).toBeInTheDocument();
    expect(screen.queryByText(/another timer holds it/)).toBeNull();

    act(() => {
      claimDock(countdown("Daily stand-up", "/ceremony-timer", 900));
    });
    expect(
      screen.getByText("The docked timer isn't timing this game: another timer holds it.")
    ).toBeInTheDocument();
  });
});

describe("Escape the Release on everyone's phones", () => {
  it("hands the room the four locks, and its Save keeps counts only, with no second cheer", async () => {
    await openEscape();
    fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
    await waitFor(() => expect(host.props?.game?.questions).toHaveLength(4));
    expect(host.props?.game?.board).toBe("never");
    expect(tab()).toMatchObject({ mode: "live" });
    expect(
      await screen.findByText(/The locks are in the room below/, undefined, LONG)
    ).toBeInTheDocument();

    const items = escapeLockItems("stuck-release");
    const result = {
      gameId: "g1",
      tool: "icebreaker",
      title: "Escape the Release",
      closedAt: new Date(Date.now() + 600_000).toISOString(),
      players: 5,
      questions: items.map((q, i) => ({
        prompt: q.prompt,
        kind: q.kind,
        options: q.options,
        answer: q.answer,
        answered: 5,
        right: [5, 4, 0, 3][i],
        counts: null,
      })),
    };
    let undo: unknown;
    act(() => {
      undo = host.props!.onSave!(result);
    });
    expect(typeof undo).toBe("function");
    await waitFor(() => expect(results()).toHaveLength(1));
    expect(results()[0]).toMatchObject({
      mode: "live",
      right: [5, 4, 0, 3],
      answered: [5, 5, 5, 5],
    });
    expect(results()[0].seconds).toBeGreaterThanOrEqual(599);
    expect(logged("escape_finished")).toEqual([
      { seconds: results()[0].seconds, hints: 0, opened: 3, players: 4 },
    ]);
    expect(cheerSpy).not.toHaveBeenCalled();
    act(() => (undo as () => void)());
    await waitFor(() => expect(results()).toEqual([]));
    expect(screen.getByText("This result isn't saved.")).toBeInTheDocument();
  });

  it("closes the hints with a saved run, and saves another game in the room as a run of its own", async () => {
    await openEscape();
    fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
    await waitFor(() => expect(host.props?.game?.questions).toHaveLength(4));
    await screen.findByText(/The locks are in the room below/, undefined, LONG);
    fireEvent.click(screen.getByRole("button", { name: "Show a hint for Lock 1" }));
    expect(tab()?.escape?.hints).toEqual({ "lock-1": 1 });

    const items = escapeLockItems("stuck-release");
    const startedAt = Date.parse(tab()!.escape!.startedAt);
    const resultAt = (closedAt: number) => ({
      gameId: "g1",
      tool: "icebreaker",
      title: "Escape the Release",
      closedAt: new Date(closedAt).toISOString(),
      players: 4,
      questions: items.map((q) => ({
        prompt: q.prompt,
        kind: q.kind,
        options: q.options,
        answer: q.answer,
        answered: 4,
        right: 4,
        counts: null,
      })),
    });
    const first = resultAt(startedAt + 600_000);
    act(() => {
      host.props!.onSave!(first);
    });
    await waitFor(() => expect(results()).toHaveLength(1));
    expect(results()[0]).toMatchObject({ seconds: 600, hints: 1 });
    // The run is closed: no more hints for it.
    expect(screen.queryByRole("button", { name: /^Show a hint for / })).toBeNull();
    expect(
      screen.getByText(
        "Another game in this room is timed from the end of this one, with no hints."
      )
    ).toBeInTheDocument();

    // The room's Start another game: timed from the first game's end, with no hints.
    let undo: unknown;
    act(() => {
      undo = host.props!.onSave!(resultAt(startedAt + 900_000));
    });
    await waitFor(() => expect(results()).toHaveLength(2));
    expect(results()[0]).toMatchObject({ seconds: 300, hints: 0 });
    expect(results()[1]).toMatchObject({ seconds: 600, hints: 1 });
    expect(logged("escape_finished").at(-1)).toEqual({
      seconds: 300,
      hints: 0,
      opened: 4,
      players: 4,
    });
    expect(tab()?.escape).toMatchObject({
      startedAt: first.closedAt,
      hints: {},
      resultId: results()[0].id,
    });

    // Undone and saved again, the same game keeps its own run.
    act(() => (undo as () => void)());
    await waitFor(() => expect(results()).toHaveLength(1));
    act(() => {
      host.props!.onSave!(resultAt(startedAt + 900_000));
    });
    await waitFor(() => expect(results()).toHaveLength(2));
    expect(results()[0]).toMatchObject({ seconds: 300, hints: 0 });
  });
});
