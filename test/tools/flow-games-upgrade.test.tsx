import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Flow Games on its tool store: the empty state and the example (loaded,
 * read-only, cleared with Undo); a game started from the picker (named
 * seats, a count out of range, the 12-game limit, ?game= and ?run=); the
 * penny game's simulation, chart table, settings and real-coin stopwatch;
 * a dot game round on the docked timer and the line when another page holds
 * the dock; a ball pass round moving the dock through Plan, Play and
 * Improve; Finish game cheering once and Play again; delete with Undo and
 * where focus goes; the export; the debrief without AI, the AI line only
 * while it would send, a kept line sent to Retro Actions with Undo, an
 * example line never sent, a deleted target not read as sent; and no
 * non-error toasts.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const undo = vi.hoisted(() => ({
  all: [] as { label: string; id?: string; apply: () => void; revert: () => void }[],
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; id?: string; apply: () => void; revert: () => void }) => {
    undo.all.push(a);
    a.apply();
  },
}));
const lastUndo = () => undo.all[undo.all.length - 1];
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/flow-games",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
const exported = vi.hoisted(() => ({ markdown: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown: string }) => {
    exported.markdown = markdown;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { FlowGamesClient } from "@/app/(tools)/flow-games/flow-games-client";
import { foundLine } from "@/app/(tools)/flow-games/debrief-panel";
import { buildExample } from "@/app/(tools)/flow-games/example";
import { runLine } from "@/app/(tools)/flow-games/saved-games";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { RETRO_BOARD_ID } from "@/lib/handoffs/targets/retro-board";
import { FLOW_GAMES_ACTIONS as A } from "@/lib/history/event-actions";
import { sprintFaces } from "@/lib/flow-games/dice-of-debt";
import { dayFlips, playDay, settle } from "@/lib/flow-games/featureban";
import {
  FLOW_GAMES_INITIAL,
  type FbCard,
  type FbRound,
  type FlowGameRun,
  type FlowGamesState,
} from "@/lib/flow-games/state";
import { flowGamesState, hydrateFlowGames, useFlowGames } from "@/lib/flow-games/store";
import { FLOW_GAMES_AI_LINE } from "@/lib/site/flow-games-disclosure";
import { useDockTimer } from "@/lib/timer/dock-timer";

const NOW = "2026-12-01T09:00:00.000Z";
const id = (k: number) => `fg_${String(k).padStart(8, "0")}`;
const state = () => flowGamesState();
const runById = (rid: string) => state().runs.find((r) => r.id === rid);
const dock = () => useDockTimer.getState().timer;
const SLOW = { timeout: 5000 };

const base = (k: number) => ({
  id: id(k),
  title: `Game ${k}`,
  createdAt: new Date(Date.parse(NOW) + k * 60_000).toISOString(),
  updatedAt: NOW,
});
const pennyRun = (k: number, over: Partial<FlowGameRun> = {}): FlowGameRun =>
  ({
    ...base(k),
    game: "penny",
    players: ["Ana", "Ben", "Chloe", "Dev"],
    play: { coins: 20, flipSeconds: [2, 2, 2, 2], batches: [20, 5, 1], real: [], simulated: false },
    ...over,
  }) as FlowGameRun;
const dotsRun = (k: number, over: Partial<FlowGameRun> = {}): FlowGameRun =>
  ({
    ...base(k),
    game: "dots",
    players: ["Ana", "Ben", "Chloe"],
    play: { rounds: [] },
    ...over,
  }) as FlowGameRun;
const ballRun = (k: number, over: Partial<FlowGameRun> = {}): FlowGameRun =>
  ({ ...base(k), game: "ball-point", players: [], play: { rounds: [] }, ...over }) as FlowGameRun;
const twoBallRounds = {
  play: {
    rounds: [
      { n: 1, estimate: 20, actual: 12 },
      { n: 2, estimate: 25, actual: 22 },
    ],
  },
};

const seed = (runs: FlowGameRun[], activeRunId: string | null = runs[0]?.id ?? null) =>
  useFlowGames.setState({ ...FLOW_GAMES_INITIAL, runs, activeRunId } as FlowGamesState);

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <FlowGamesClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (role: "textbox" | "spinbutton" | "combobox", name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole(role, { name }), { target: { value } });
const openSend = (words: RegExp) =>
  fireEvent.keyDown(screen.getByRole("button", { name: words }), { key: "Enter" });
const statusSays = (re: RegExp) =>
  expect(screen.getAllByRole("status").some((el) => re.test(el.textContent ?? ""))).toBe(true);

beforeAll(async () => {
  await loadSendToMenuItems();
});

beforeEach(async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  undo.all = [];
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  toastSpy.mockClear();
  toastSpy.success.mockClear();
  toastSpy.info.mockClear();
  window.history.replaceState(null, "", "/flow-games");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  await hydrateFlowGames();
  useFlowGames.setState({ ...FLOW_GAMES_INITIAL });
  useWorkspaceStore.setState({ retroBoards: [], workingAgreements: [], teamMembers: [] });
  useDockTimer.setState({ timer: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(toastSpy).not.toHaveBeenCalled();
  expect(toastSpy.success).not.toHaveBeenCalled();
  expect(toastSpy.info).not.toHaveBeenCalled();
});

describe("an empty page and the example", () => {
  it("says what to do, and loads three finished example games that are read-only", async () => {
    renderPage();
    expect(await screen.findByText(/No games yet/)).toBeInTheDocument();
    expect(screen.getByText(/to see three finished games/)).toBeInTheDocument();
    click("Load an example");
    // The example loads on click.
    await waitFor(() =>
      expect(state().runs.map((r) => r.id)).toEqual([
        "example-fg-penny",
        "example-fg-kanban",
        "example-fg-ball",
      ])
    );
    expect(
      await screen.findByRole("heading", { name: "Penny game (example)" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Example games are read-only/)).toBeInTheDocument();
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    // Read-only: no settings, no Simulate, no stopwatch, no Finish game.
    expect(
      (await screen.findAllByText(/With batches of 1 the first coins reached/, {}, SLOW)).length
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Simulate" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Finish game" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
    expect(logs).toEqual([]);
  }, 20_000);

  it("clears the example with Undo", async () => {
    seed([pennyRun(1), ...buildExample(new Date(NOW))], null);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Clear example/ }));
    expect(state().runs.map((r) => r.id)).toEqual([id(1)]);
    expect(lastUndo().id).toBe("fg-clear-example");
    act(() => lastUndo().revert());
    expect(state().runs).toHaveLength(4);
  });

  it("keeps focus on the open game's heading when Clear example goes with one of your own open", async () => {
    seed([pennyRun(1), ...buildExample(new Date(NOW))], id(1));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Clear example/ }));
    expect(state().activeRunId).toBe(id(1));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Game 1" }))
    );
  });
});

describe("starting a game", () => {
  it("starts a penny game with named and unnamed stations and the default title", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Penny game/ }));
    expect(screen.getByRole("button", { name: /^Penny game/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const picker = screen.getByRole("combobox", { name: "Stations" });
    fireEvent.change(picker, { target: { value: "Ana" } });
    fireEvent.keyDown(picker, { key: "Enter" });
    type("spinbutton", "How many stations", "3");
    click("Start game");
    const run = state().runs[0];
    expect(run).toMatchObject({ game: "penny", players: ["Ana", "Player 2", "Player 3"] });
    expect(run.title).toMatch(/^Penny game · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(state().activeRunId).toBe(run.id);
    expect(logs).toEqual([{ action: A.RUN_CREATED, payload: { game: "penny", players: 3 } }]);
    expect(await screen.findByRole("heading", { name: run.title })).toBeInTheDocument();
    statusSays(/^Started “Penny game/);
  });

  it("refuses a count out of range and a 13th game, saying why", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Dot game/ }));
    type("spinbutton", "How many stations", "9");
    click("Start game");
    expect(screen.getByText("Choose 2 to 8.")).toBeInTheDocument();
    expect(state().runs).toEqual([]);

    seed(
      Array.from({ length: 12 }, (_, k) => ballRun(k + 1)),
      null
    );
    fireEvent.click(screen.getByRole("button", { name: /^Ball pass/ }));
    expect(screen.getByText("The whole team plays together.")).toBeInTheDocument();
    click("Start game");
    statusSays(/^12 games are saved\. Remove one to start another\.$/);
    expect(state().runs).toHaveLength(12);
  });

  it("opens a game from ?run= and chooses one from ?game=", async () => {
    seed([ballRun(1), ballRun(2)], null);
    window.history.replaceState(null, "", `/flow-games?run=${id(2)}`);
    const { unmount } = renderPage();
    expect(await screen.findByRole("heading", { name: "Game 2" })).toBeInTheDocument();
    expect(state().activeRunId).toBe(id(2));
    expect(window.location.search).toBe("");
    unmount();

    window.history.replaceState(null, "", "/flow-games?game=dots");
    renderPage();
    expect(await screen.findByRole("heading", { name: "Start a Dot game" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Dot game/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(state().activeRunId).toBeNull();
  });

  it("says when a linked game isn't saved here", async () => {
    window.history.replaceState(null, "", "/flow-games?run=fg_nothere");
    renderPage();
    await waitFor(() => statusSays(/That game isn't saved here any more/));
  });
});

describe("the penny game", () => {
  // T162: nothing said why the first coins out moved so much more than all done.
  it("says under the figures why the first coins out move more than all done", async () => {
    seed([pennyRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Simulate" }, SLOW));
    expect(
      await screen.findByText(/^Smaller batches bring the first coins out much sooner/)
    ).toBeInTheDocument();
    // The figures say they're simulated, as the export does (T162 review).
    const figures = screen.getByRole("table", { name: "Seconds, by batch size" });
    for (const name of [
      "First coins out, simulated",
      "All done, simulated",
      "Waiting, all stations, simulated",
    ]) {
      expect(within(figures).getByRole("columnheader", { name })).toBeInTheDocument();
    }
    expect(within(figures).queryByRole("columnheader", { name: "First coins out" })).toBeNull();
  });

  it("simulates the batch sizes: a timeline, the figures, a chart table and what changed", async () => {
    seed([pennyRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Simulate" }, SLOW));
    expect(
      runById(id(1))?.game === "penny" &&
        (runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play.simulated
    ).toBe(true);
    expect(logs).toEqual([{ action: A.SIMULATION_RUN, payload: { game: "penny", count: 3 } }]);
    // Simulate goes once pressed: focus lands on the timeline's batch size.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(screen.getByRole("radiogroup", { name: "Timeline for" })).getByRole("radio", {
          name: "Batches of 1",
        })
      )
    );
    const timelineImg = screen.getByRole("img", {
      name: /^Timeline for batches of 1: the first coins out after 8 s, all done after 46 s/,
    });
    // Station names are page text at text-xs (12 px), never SVG text that shrinks on a phone.
    expect(timelineImg.querySelectorAll("text")).toHaveLength(0);
    const names = Array.from(timelineImg.querySelectorAll("[data-station-name]"));
    expect(names.map((n) => n.textContent)).toEqual(["Ana", "Ben", "Chloe", "Dev"]);
    for (const n of names) expect(n).toHaveClass("text-xs", "truncate");
    // What changed is said once, as the chart's summary, not again under the figures.
    expect(
      screen.getAllByText(
        "With batches of 1 the first coins reached the customer after 8 s instead of 160 s, and the whole job took 46 s instead of 160 s."
      )
    ).toHaveLength(1);
    const figures = screen.getByRole("table", { name: "Seconds, by batch size" });
    expect(within(figures).getByRole("rowheader", { name: "20" })).toBeInTheDocument();
    click("View as table");
    const data = screen.getByRole("table", {
      name: "Seconds to the first coins out and to all done, by batch size",
    });
    expect(within(data).getByRole("rowheader", { name: "Batches of 5" })).toBeInTheDocument();
    // Switching the timeline to another batch size.
    const timeline = screen.getByRole("radiogroup", { name: "Timeline for" });
    fireEvent.click(within(timeline).getByRole("radio", { name: "Batches of 20" }));
    expect(
      screen.getByRole("img", { name: /^Timeline for batches of 20: .* after 160 s/ })
    ).toBeInTheDocument();
  });

  it("saves the settings, refusing coins out of range", async () => {
    seed([pennyRun(1)]);
    renderPage();
    await screen.findByRole("button", { name: "Save settings" }, SLOW);
    type("spinbutton", "Coins", "3");
    click("Save settings");
    expect(screen.getByText("Coins are a whole number from 4 to 40.")).toBeInTheDocument();
    type("spinbutton", "Coins", "12");
    type("textbox", "Batch sizes", "12, 3");
    type("spinbutton", "Chloe: seconds a flip", "4");
    click("Save settings");
    const run = runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>;
    expect(run.play).toMatchObject({ coins: 12, batches: [12, 3], flipSeconds: [2, 2, 4, 2] });
    await waitFor(() => statusSays(/^Settings saved\.$/));
  });

  it("times a batch size with real coins: Start, First coins out, All done", async () => {
    seed([pennyRun(1)]);
    let t = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => t);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }, SLOW));
    expect(logs).toEqual([{ action: A.ROUND_STARTED, payload: { game: "penny", round: 1 } }]);
    t += 74_000;
    click("First coins out");
    expect(screen.getByText("First coins out after 74 s.")).toBeInTheDocument();
    t += 6_000;
    click("All done");
    const run = runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>;
    expect(run.play.real).toEqual([{ batch: 20, firstOutSeconds: 74, allDoneSeconds: 80 }]);
    expect(logs[1]).toEqual({ action: A.ROUND_RECORDED, payload: { game: "penny", round: 1 } });
    statusSays(/^Batches of 20: all done after 80 s\.$/);
    // Yours beside the simulation, in the figures and the chart.
    expect(
      await screen.findByRole("columnheader", { name: "All done, yours" })
    ).toBeInTheDocument();
    expect(undo.all).toEqual([]);
  });

  it("says when a settings save clears the rounds timed, and brings them back with Undo", async () => {
    const timed = [
      { batch: 20, firstOutSeconds: 74, allDoneSeconds: 80 },
      { batch: 5, allDoneSeconds: 40 },
      { batch: 1, allDoneSeconds: 30 },
    ];
    const play = { coins: 20, flipSeconds: [2, 2, 2, 2], batches: [20, 5, 1], real: timed };
    seed([pennyRun(1, { play: { ...play, simulated: false } } as Partial<FlowGameRun>)]);
    renderPage();
    await screen.findByRole("button", { name: "Save settings" }, SLOW);
    expect(
      screen.getByText(/^Changing the coins clears the rounds timed with real coins/)
    ).toBeInTheDocument();
    // A flip time alone clears nothing: no Undo.
    type("spinbutton", "Chloe: seconds a flip", "4");
    click("Save settings");
    const penny = () => (runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play;
    expect(penny().real).toEqual(timed);
    expect(undo.all).toEqual([]);
    // Other coins clear all three, with an Undo of their own.
    type("spinbutton", "Coins", "30");
    click("Save settings");
    expect(penny()).toMatchObject({ coins: 30, real: [] });
    expect(lastUndo()).toMatchObject({
      id: `fg-settings-${id(1)}`,
      label: "Saved the settings and cleared 3 timed rounds",
    });
    act(() => lastUndo().revert());
    expect(penny()).toMatchObject({ coins: 20, flipSeconds: [2, 2, 4, 2], real: timed });
  });

  it("leaves a round timed since the settings were saved alone on Undo", async () => {
    const timed = [{ batch: 20, allDoneSeconds: 80 }];
    const play = { coins: 20, flipSeconds: [2, 2, 2, 2], batches: [20, 5, 1], real: timed };
    seed([pennyRun(1, { play: { ...play, simulated: false } } as Partial<FlowGameRun>)]);
    renderPage();
    await screen.findByRole("button", { name: "Save settings" }, SLOW);
    type("spinbutton", "Coins", "30");
    click("Save settings");
    const penny = () => (runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play;
    expect(penny()).toMatchObject({ coins: 30, real: [] });
    const { revert } = lastUndo();
    let t = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => t);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    t += 3_000;
    click("All done");
    const since = penny().real;
    expect(since).toHaveLength(1);
    act(() => revert());
    expect(penny()).toMatchObject({ coins: 30, real: since });
    expect(toastSpy).toHaveBeenCalledWith("Not undone: the game changed again since.", {
      kind: "warning",
    });
    toastSpy.mockClear();
  });

  it("keeps the keyboard's place through the stopwatch, the station times and the settings", async () => {
    seed([pennyRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }, SLOW));
    click("First coins out");
    await waitFor(() => expect(screen.getByRole("button", { name: "All done" })).toHaveFocus());
    click("All done");
    for (const box of screen.getAllByRole("spinbutton", { name: /seconds, batches of 20$/ }))
      fireEvent.change(box, { target: { value: "12.5" } });
    const save = screen.getByRole("button", { name: "Save station times" });
    save.focus();
    fireEvent.click(save);
    // The boxes stay open, and say it.
    statusSays(/^Station times saved\.$/);
    expect(screen.getByRole("button", { name: "Save station times" })).toHaveFocus();
    type("spinbutton", "Coins", "24");
    click("Save settings");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toHaveFocus()
    );
  });

  it("cancels the stopwatch without saving, and holds Save settings while it runs", async () => {
    seed([pennyRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }, SLOW));
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    // Settings wait: the running batch size could go from under the watch.
    type("textbox", "Batch sizes", "12, 3");
    click("Save settings");
    expect(
      screen.getByText(
        "The stopwatch is running. Press All done or Cancel timing, then save the settings."
      )
    ).toBeInTheDocument();
    expect((runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play.batches).toEqual([
      20, 5, 1,
    ]);
    click("Cancel timing");
    expect((runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play.real).toEqual([]);
    statusSays(/^Timing cancelled\. Nothing was saved\.$/);
    expect(screen.queryByRole("button", { name: "Cancel timing" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start" }))
    );
    expect(logs.map((l) => l.action)).toEqual([A.ROUND_STARTED]);
  });

  it("replaces a batch size timed before with Undo, bringing back its times", async () => {
    const earlier = {
      batch: 20,
      firstOutSeconds: 74,
      allDoneSeconds: 80,
      stationSeconds: [20, 20, 20, 20],
    };
    seed([
      pennyRun(1, {
        play: {
          coins: 20,
          flipSeconds: [2, 2, 2, 2],
          batches: [20, 5, 1],
          real: [earlier],
          simulated: false,
        },
      } as Partial<FlowGameRun>),
    ]);
    let t = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => t);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }, SLOW));
    t += 3_000;
    click("All done");
    const real = () => (runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play.real;
    expect(real()).toEqual([{ batch: 20, allDoneSeconds: 3 }]);
    expect(lastUndo()).toMatchObject({
      id: `fg-real-${id(1)}-20`,
      label: "Replaced the times for batches of 20",
    });
    act(() => lastUndo().revert());
    expect(real()).toEqual([earlier]);
  });

  it("leaves the times taken again since alone when the replaced ones are undone", async () => {
    const earlier = { batch: 20, allDoneSeconds: 80 };
    const play = { coins: 20, flipSeconds: [2, 2, 2, 2], batches: [20, 5, 1], real: [earlier] };
    seed([pennyRun(1, { play: { ...play, simulated: false } } as Partial<FlowGameRun>)]);
    let t = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => t);
    renderPage();
    const time = async (ms: number) => {
      fireEvent.click(await screen.findByRole("button", { name: "Start" }, SLOW));
      t += ms;
      click("All done");
    };
    await time(3_000);
    const { revert } = lastUndo();
    await time(5_000);
    act(() => revert());
    const real = (runById(id(1)) as Extract<FlowGameRun, { game: "penny" }>).play.real;
    expect(real).toEqual([{ batch: 20, allDoneSeconds: 5 }]);
    expect(toastSpy).toHaveBeenCalledWith(
      "Not undone: the times for batches of 20 changed again since.",
      { kind: "warning" }
    );
    toastSpy.mockClear();
  });
});

describe("the dot game and the docked timer", () => {
  it("plays a round on the dock, then saves its counts", async () => {
    seed([dotsRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round" }, SLOW));
    expect(dock()).toMatchObject({
      label: "Dot game round 1",
      href: "/flow-games",
      totalSeconds: 180,
    });
    expect(dock()?.endsAt).not.toBeNull();
    expect(logs).toEqual([{ action: A.ROUND_STARTED, payload: { game: "dots", round: 1 } }]);
    // Paused from the pill on another page: this one says so and runs it on.
    act(() => useDockTimer.getState().pause());
    expect(screen.getByText("Paused")).toBeInTheDocument();
    click("Resume");
    expect(dock()?.endsAt).not.toBeNull();
    expect(screen.queryByText("Paused")).toBeNull();
    type("spinbutton", "Done", "4");
    type("spinbutton", "In progress", "6");
    type("spinbutton", "Rejected", "1");
    type("textbox", "Note (optional)", "Station 3 waited");
    click("Save round");
    const run = runById(id(1)) as Extract<FlowGameRun, { game: "dots" }>;
    expect(run.play.rounds).toEqual([
      {
        n: 1,
        rule: "push",
        batch: 5,
        minutes: 3,
        done: 4,
        inProgress: 6,
        rejected: 1,
        note: "Station 3 waited",
      },
    ]);
    expect(logs[1]).toEqual({ action: A.ROUND_RECORDED, payload: { game: "dots", round: 1 } });
    expect(dock()).toBeNull();
    expect(await screen.findByText("Round 1: push in batches · 3 min")).toBeInTheDocument();
    // The next round starts on the next rule, and focus moves to it from the gone Save round.
    expect(screen.getByRole("radio", { name: "One at a time" })).toBeChecked();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("radio", { name: "One at a time" }))
    );
  });

  it("says who holds the dock, and replaces nothing", async () => {
    const standup = {
      label: "Standup",
      href: "/standup",
      totalSeconds: 900,
      endsAt: Date.now() + 600_000,
      pausedRemaining: 900,
    };
    useDockTimer.setState({ timer: standup });
    seed([dotsRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round" }, SLOW));
    expect(
      screen.getByText("The Standup timer is running. Stop it before starting this one.")
    ).toBeInTheDocument();
    expect(dock()).toEqual(standup);
    expect(logs).toEqual([]);
  });

  it("starts no clock on minutes a round can't have, and says why", async () => {
    seed([dotsRun(1)]);
    renderPage();
    await screen.findByRole("button", { name: "Start round" }, SLOW);
    type("spinbutton", "Minutes", "15");
    click("Start round");
    expect(dock()).toBeNull();
    statusSays(/^A round is 1 to 10 minutes\.$/);
    type("spinbutton", "Minutes", "5");
    click("Start round");
    expect(dock()?.totalSeconds).toBe(300);
  });

  it("refuses a round with counts missing", async () => {
    seed([dotsRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }, SLOW));
    expect(screen.getByText("Count the notes done: 0 to 999.")).toBeInTheDocument();
    expect((runById(id(1)) as Extract<FlowGameRun, { game: "dots" }>).play.rounds).toEqual([]);
  });
});

describe("ball pass on the step timer", () => {
  it("never takes half a number for no estimate, and keeps the keyboard's place", async () => {
    seed([ballRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round" }, SLOW));
    const box = () =>
      screen.getByRole<HTMLInputElement>("spinbutton", { name: "How many balls will you pass?" });
    await waitFor(() => expect(box()).toHaveFocus());
    // "1e": the browser gives "" for it.
    Object.defineProperty(box(), "validity", { value: { badInput: true }, configurable: true });
    click("Next step");
    expect(screen.getByText("The estimate is a whole number from 0 to 999.")).toBeInTheDocument();
    Object.defineProperty(box(), "validity", { value: { badInput: false }, configurable: true });
    click("Next step");
    click("+1 ball (0 passed)");
    const off = screen.getByRole("button", { name: /^Take one off/ });
    off.focus();
    fireEvent.click(off);
    expect(screen.getByRole("button", { name: "Take one off (0 passed)" })).toHaveFocus();
    fireEvent.click(off);
    expect(screen.getByRole("button", { name: "+1 ball (0 passed)" })).toBeInTheDocument();
  });

  it("counts on from what another tab counted in the same round", async () => {
    seed([ballRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round" }, SLOW));
    click("Next step");
    click("+1 ball (0 passed)");
    const played = () => (runById(id(1)) as Extract<FlowGameRun, { game: "ball-point" }>).play;
    act(() => {
      useFlowGames.setState((s) => ({
        runs: s.runs.map((r) =>
          r.game === "ball-point"
            ? { ...r, play: { ...r.play, rounds: [{ n: 1, actual: 5, dropped: 2 }] } }
            : r
        ),
      }));
    });
    click("+1 ball (5 passed)");
    expect(played().rounds).toEqual([{ n: 1, actual: 6, dropped: 2 }]);
  });

  it("moves the dock through Plan, Play and Improve, saving each step", async () => {
    seed([ballRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round" }, SLOW));
    expect(dock()?.label).toBe("Ball pass round 1 · Plan");
    expect(logs).toEqual([{ action: A.ROUND_STARTED, payload: { game: "ball-point", round: 1 } }]);
    type("spinbutton", "How many balls will you pass?", "20");
    click("Next step");
    expect(dock()?.label).toBe("Ball pass round 1 · Play");
    for (let i = 0; i < 3; i++) click(/^\+1 ball/);
    click(/^Take one off/);
    click(/^Dropped/);
    expect(screen.getByRole("button", { name: "+1 ball (2 passed)" })).toBeInTheDocument();
    click("Next step");
    expect(dock()?.label).toBe("Ball pass round 1 · Improve");
    expect(logs[1]).toEqual({
      action: A.ROUND_RECORDED,
      payload: { game: "ball-point", round: 1 },
    });
    // The Improve field and its column are a round note, as the AI line names what it sends.
    // Pinned whole for the owner's approval of the wording (D14 a): a debt dice debrief
    // sends one row per team, so the line names each round's or team's numbers.
    expect(FLOW_GAMES_AI_LINE).toBe(
      "Sends the game, the numbers of each round or team and any round notes you typed to the AI service. The page leaves out the players' and teams' names."
    );
    type("textbox", "Round note: what will you change next round?", "Stand in a circle");
    click("Finish round");
    expect(dock()).toBeNull();
    const run = runById(id(1)) as Extract<FlowGameRun, { game: "ball-point" }>;
    expect(run.play.rounds).toEqual([
      { n: 1, estimate: 20, actual: 2, dropped: 1, change: "Stand in a circle" },
    ]);
    expect(screen.getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Round note" })).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Start round" }))
    );
  });
});

describe("ball pass after leaving the page mid-round", () => {
  it("saves each count at once and carries on at the same step after Close game", async () => {
    seed([ballRun(1), ballRun(2)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round" }, SLOW));
    expect((runById(id(1)) as Extract<FlowGameRun, { game: "ball-point" }>).play.live).toEqual({
      n: 1,
      step: 0,
    });
    type("spinbutton", "How many balls will you pass?", "20");
    click("Next step");
    for (let i = 0; i < 3; i++) click(/^\+1 ball/);
    click(/^Dropped/);
    const ball = () => (runById(id(1)) as Extract<FlowGameRun, { game: "ball-point" }>).play;
    // Each press is saved, so nothing counted is lost when the page goes.
    expect(ball()).toEqual({
      rounds: [{ n: 1, estimate: 20, actual: 3, dropped: 1 }],
      live: { n: 1, step: 1 },
    });
    click("Close game");
    // Another game opened and closed on the way does nothing to it.
    fireEvent.click(screen.getByRole("button", { name: "Open “Game 2”" }));
    expect(await screen.findByRole("button", { name: "Start round" }, SLOW)).toBeInTheDocument();
    click("Close game");
    fireEvent.click(screen.getByRole("button", { name: "Open “Game 1”" }));
    // Back at round 1's Play, with the count so far, not offered round 2.
    expect(await screen.findByText("Step 2 of 3: Play", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+1 ball (3 passed)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start round" })).toBeNull();
    click(/^\+1 ball/);
    click("Next step");
    click("Finish round");
    expect(ball()).toEqual({ rounds: [{ n: 1, estimate: 20, actual: 4, dropped: 1 }] });
    expect(logs.map((l) => l.action)).toEqual([A.ROUND_STARTED, A.ROUND_RECORDED]);
  });

  it("carries on after a reload, from the store alone", async () => {
    seed([
      ballRun(1, {
        play: { rounds: [{ n: 1, estimate: 12, actual: 9, dropped: 2 }], live: { n: 1, step: 1 } },
      } as Partial<FlowGameRun>),
    ]);
    renderPage();
    expect(await screen.findByText("Step 2 of 3: Play", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+1 ball (9 passed)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dropped (2 so far)" })).toBeInTheDocument();
  });
});

describe("finishing and the saved games", () => {
  it("finishes a game once, with the milestone cheer, then offers Play again", async () => {
    seed([ballRun(1, twoBallRounds as Partial<FlowGameRun>)]);
    renderPage();
    click("Finish game");
    expect(runById(id(1))?.finishedAt).toBeTruthy();
    expect(logs).toEqual([{ action: A.RUN_FINISHED, payload: { game: "ball-point", rounds: 2 } }]);
    expect(cheers).toEqual([["flow-games", "milestone"]]);
    expect(screen.queryByRole("button", { name: "Finish game" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start round" })).toBeNull();
    statusSays(/^Game finished\./);
  });

  it("plays a finished game again with the same players", async () => {
    seed([
      pennyRun(1, {
        finishedAt: NOW,
        players: ["Ana", "Ben"],
        play: { coins: 12, flipSeconds: [2, 4], batches: [12, 3], real: [], simulated: true },
      } as Partial<FlowGameRun>),
    ]);
    renderPage();
    click("Play again");
    const again = state().runs[0];
    expect(again.id).not.toBe(id(1));
    expect(again).toMatchObject({ game: "penny", players: ["Ana", "Ben"] });
    expect(again.game === "penny" && again.play).toMatchObject({
      coins: 12,
      batches: [12, 3],
      simulated: false,
    });
    expect(logs).toEqual([{ action: A.RUN_CREATED, payload: { game: "penny", players: 2 } }]);
  });

  it("deletes a game with Undo, focusing the next row, then the games when the list empties", async () => {
    seed([ballRun(2), ballRun(1)], null);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Delete “Game 2”" }));
    expect(state().runs.map((r) => r.id)).toEqual([id(1)]);
    expect(lastUndo().id).toBe(`fg-remove-${id(2)}`);
    expect(logs).toEqual([{ action: A.RUN_REMOVED, payload: { game: "ball-point" } }]);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open “Game 1”" }))
    );
    act(() => lastUndo().revert());
    expect(state().runs.map((r) => r.id)).toEqual([id(2), id(1)]);
    click("Delete “Game 1”");
    click("Delete “Game 2”");
    expect(state().runs).toEqual([]);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Penny game/ }))
    );
  });

  it("names each row's Open and Delete apart when titles repeat", async () => {
    const same = { title: "Same" } as Partial<FlowGameRun>;
    seed(
      [
        ballRun(3, same),
        ballRun(2, { ...same, ...twoBallRounds } as Partial<FlowGameRun>),
        ballRun(1, same),
      ],
      null
    );
    renderPage();
    const opens = await screen.findAllByRole("button", { name: /^Open “Same”/ });
    const deletes = screen.getAllByRole("button", { name: /^Delete “Same”/ });
    expect(new Set(opens.map((b) => b.getAttribute("aria-label"))).size).toBe(3);
    expect(new Set(deletes.map((b) => b.getAttribute("aria-label"))).size).toBe(3);
    // The row's own line tells them apart, and a number where even that repeats.
    expect(
      screen.getByRole("button", { name: "Open “Same”, Ball pass · 2 rounds · 1 Dec 2026" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Delete “Same”, Ball pass · 0 rounds · 1 Dec 2026 (2)" })
    ).toBeInTheDocument();
  });

  it("opens a saved game, closes it, and exports the open one", async () => {
    seed([ballRun(1, twoBallRounds as Partial<FlowGameRun>), dotsRun(2)], null);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Open “Game 1”" }));
    expect(await screen.findByRole("heading", { name: "Game 1" })).toBeInTheDocument();
    expect(exported.markdown).toMatch(/^# Flow game: Game 1\n\nBall pass · /);
    expect(exported.markdown).toContain("| 2 | 25 | 22 | – | – |");
    click("Close game");
    expect(state().activeRunId).toBeNull();
    expect(screen.getByRole("heading", { name: "Pick a game" })).toBeInTheDocument();
  });

  it("moves focus to the first game card after New game", async () => {
    seed([ballRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "New game" }));
    expect(state().activeRunId).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Penny game/ }))
    );
  });
});

describe("the debrief", () => {
  it("suggests questions without AI, keeps one with Undo, and hides the AI line", async () => {
    seed([ballRun(1, twoBallRounds as Partial<FlowGameRun>)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, SLOW));
    const q = "We went from 12 balls in round 1 to 22 in round 2. Which change helped most?";
    fireEvent.click(await screen.findByRole("button", { name: `Keep: ${q}` }));
    expect(runById(id(1))?.debrief?.map((l) => l.text)).toEqual([q]);
    expect(lastUndo().id).toBe(`fg-debrief-${id(1)}`);
    expect(logs).toEqual([{ action: A.DEBRIEF_ADDED, payload: { count: 1, via: "fallback" } }]);
    expect(screen.queryByText(FLOW_GAMES_AI_LINE)).toBeNull();
    act(() => lastUndo().revert());
    expect(runById(id(1))?.debrief).toBeUndefined();
  });

  it("keeps what fits under the 8 on Keep all, leaving the rest on offer and saying why", async () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({
      id: `fd_0000000${i + 1}`,
      text: `Seeded line ${i + 1}`,
    }));
    seed([ballRun(1, { ...twoBallRounds, debrief: seven } as Partial<FlowGameRun>)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, SLOW));
    const offered = await screen.findAllByRole("button", { name: /^Keep: / });
    expect(offered.length).toBeGreaterThan(1);
    click(`Keep all ${offered.length}`);
    expect(runById(id(1))?.debrief).toHaveLength(8);
    expect(logs).toEqual([{ action: A.DEBRIEF_ADDED, payload: { count: 1, via: "fallback" } }]);
    // The lines that didn't fit stay, unsaved, and the page says why.
    expect(screen.getAllByRole("button", { name: /^Keep: / })).toHaveLength(offered.length - 1);
    statusSays(/^This game keeps 8 debrief lines\. Remove one to add another\.$/);
  });

  it("announces the suggestions found, one line in the singular", () => {
    expect(foundLine(1)).toBe("1 debrief line below. Keep it if it fits.");
    expect(foundLine(6)).toBe("6 debrief lines below. Keep the ones that fit.");
  });

  it("shows the AI line beside Ask Amr while the button would send", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    seed([ballRun(1, twoBallRounds as Partial<FlowGameRun>)]);
    renderPage();
    expect(
      await screen.findByRole("button", { name: "Ask Amr for debrief questions" }, SLOW)
    ).toBeInTheDocument();
    expect(screen.getByText(FLOW_GAMES_AI_LINE)).toBeInTheDocument();
  });

  const withLine = (sentTo?: FlowGameRun["debrief"]) =>
    ballRun(1, {
      ...twoBallRounds,
      debrief: sentTo ?? [{ id: "fd_00000001", text: "What will we change next sprint?" }],
    } as Partial<FlowGameRun>);

  it("sends a kept line to Retro Actions with Undo, logging the route", async () => {
    seed([withLine()]);
    renderPage();
    await screen.findByRole("list", { name: "Debrief lines" }, SLOW);
    openSend(/^Send to… What will we change next sprint\?/);
    fireEvent.click(screen.getByRole("menuitem", { name: "Retro action" }));
    const board = (useWorkspaceStore.getState().retroBoards ?? []).find(
      (b) => b.id === RETRO_BOARD_ID
    )!;
    const card = board.cards.find((c) => c.text === "What will we change next sprint?")!;
    expect(card.sourceRef).toEqual({ tool: "flow-games", id: "fd_00000001", doc: id(1) });
    expect(runById(id(1))?.debrief?.[0].sentTo).toEqual([
      expect.objectContaining({ route: "retro-action", targetId: card.id }),
    ]);
    expect(logs).toEqual([{ action: A.TAKEAWAY_SENT, payload: { route: "retro-action" } }]);
    act(() => lastUndo().revert());
    expect(runById(id(1))?.debrief?.[0].sentTo).toBeUndefined();
    expect(logs).toHaveLength(1);
  });

  it("removes a line with Undo", async () => {
    seed([withLine()]);
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove “What will we change next sprint?”" }, SLOW)
    );
    expect(runById(id(1))?.debrief).toBeUndefined();
    expect(lastUndo().id).toBe("fg-line-fd_00000001");
    act(() => lastUndo().revert());
    expect(runById(id(1))?.debrief).toHaveLength(1);
  });

  it("reads a deleted target as not sent", async () => {
    seed([
      withLine([
        {
          id: "fd_00000001",
          text: "What will we change next sprint?",
          sentTo: [{ route: "retro-action", targetId: "card_gone", at: NOW }],
        },
      ]),
    ]);
    renderPage();
    await screen.findByRole("list", { name: "Debrief lines" }, SLOW);
    openSend(/^Send to… What will we change next sprint\?/);
    expect(screen.getByRole("menuitem", { name: "Retro action" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Sent · Open/ })).toBeNull();
  });

  it("never sends an example's lines, and says why once", async () => {
    seed(buildExample(new Date(NOW)), "example-fg-ball");
    renderPage();
    const list = await screen.findByRole("list", { name: "Debrief lines" }, SLOW);
    const sends = within(list).getAllByRole("button", { name: /^Send to…/ });
    expect(sends).toHaveLength(2);
    for (const b of sends) expect(b).toBeDisabled();
    expect(screen.getAllByText("Example games can't be sent.")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Suggest without AI" })).toBeNull();
  });
});

/* ── Coin-flip kanban and debt dice ──────────────────────────────────── */

const fbRun = (k: number, over: Partial<FlowGameRun> = {}): FlowGameRun =>
  ({
    ...base(k),
    game: "featureban",
    players: ["Ana", "Ben"],
    play: { seed: 7, rounds: [] },
    ...over,
  }) as FlowGameRun;
const debtRun = (k: number, over: Partial<FlowGameRun> = {}): FlowGameRun =>
  ({
    ...base(k),
    game: "dice-of-debt",
    players: ["Red", "Blue"],
    play: { seed: 5, sprints: 10, teams: [{ played: [] }, { played: [] }] },
    ...over,
  }) as FlowGameRun;
const fbOf = (rid: string) => runById(rid) as Extract<FlowGameRun, { game: "featureban" }>;
const debtOf = (rid: string) => runById(rid) as Extract<FlowGameRun, { game: "dice-of-debt" }>;
const card = (cid: string, owner: number, stage: number): FbCard => ({
  id: cid,
  owner,
  stage,
  blocked: false,
  startDay: 0,
  blockedDays: 0,
});
/** A round with cards on the board at day 0. */
const boardRound = (cards: FbCard[], days = 3): FbRound =>
  settle({
    n: 1,
    days,
    limits: { doing: 0, checking: 0 },
    day: 0,
    fresh: true,
    counts: [],
    cycles: [],
    unfinished: 0,
    unfinishedAge: 0,
    cards,
  });

describe("coin-flip kanban", () => {
  it("starts a round, plays a day once every player flipped, says it once and undoes it", async () => {
    seed([fbRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start round 1" }, SLOW));
    expect(logs).toEqual([{ action: A.ROUND_STARTED, payload: { game: "featureban", round: 1 } }]);
    // Each Heads and Tails button says whose flip it is.
    for (const name of ["Heads for Ana", "Tails for Ana", "Heads for Ben", "Tails for Ben"])
      expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    click("Heads for Ana");
    expect(screen.getByRole("button", { name: "Heads for Ana" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(fbOf(id(1)).play.rounds[0].day).toBe(0);
    click("Tails for Ben");
    expect(fbOf(id(1)).play.rounds[0].day).toBe(1);
    expect(lastUndo().id).toBe(`fg-undo-day-${id(1)}-1-1`);
    expect(screen.getByText("Ana: heads, started A1.")).toBeInTheDocument();
    expect(screen.getByText("Ben: tails, started B1.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Day 1: Ana: heads, started A1. Ben: tails, started B1."
      )
    );
    // The next day's Flip for everyone takes focus from the gone buttons.
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Flip for everyone" }))
    );
    act(() => lastUndo().revert());
    expect(fbOf(id(1)).play.rounds[0].day).toBe(0);
    // The undone day's moves go with it.
    expect(screen.queryByText("Ana: heads, started A1.")).toBeNull();
    expect(screen.getByRole("button", { name: "Heads for Ana" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("flips for everyone from the run's seed, on a board whose columns never squeeze", async () => {
    const round = boardRound([card("A1", 0, 1), card("B1", 1, 2)]);
    seed([fbRun(1, { play: { seed: 7, rounds: [round] } } as Partial<FlowGameRun>)]);
    renderPage();
    const columns = await waitFor(() => {
      const found = document.querySelectorAll("[data-fb-column]");
      expect(found).toHaveLength(4);
      return found;
    }, SLOW);
    for (const col of Array.from(columns)) expect(col).toHaveClass("min-w-0");
    click("Flip for everyone");
    const expected = playDay(round, dayFlips(7, 1, 1, 2), ["Ana", "Ben"]).round;
    expect(fbOf(id(1)).play.rounds[0]).toEqual(expected);
  });

  it("moves a card by hand from its Change menu, and keeps focus on it", async () => {
    seed([
      fbRun(1, {
        play: { seed: 7, rounds: [boardRound([card("A1", 0, 1), card("B1", 1, 2)])] },
      } as Partial<FlowGameRun>),
    ]);
    renderPage();
    const trigger = await screen.findByRole("button", { name: "Change A1, Ana's card" }, SLOW);
    // At least 44 px each way on a touch screen, however short the card's id.
    expect(trigger).toHaveClass("pointer-coarse:min-h-11", "pointer-coarse:min-w-11");
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "Block" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to Done" }));
    const a1 = fbOf(id(1)).play.rounds[0].cards?.find((c) => c.id === "A1");
    expect(a1).toMatchObject({ stage: 3, doneDay: 0 });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Change A1, Ana's card" })
      )
    );
  });

  it("greys a move into a full column with the reason, and keeps focus on a card whose change is refused, saying why once", async () => {
    const round = {
      ...boardRound([card("A1", 0, 1), card("B1", 1, 2)]),
      limits: { doing: 0, checking: 1 },
    };
    seed([fbRun(1, { play: { seed: 7, rounds: [round] } } as Partial<FlowGameRun>)]);
    renderPage();
    const a1 = () => fbOf(id(1)).play.rounds[0].cards?.find((c) => c.id === "A1");
    const trigger = await screen.findByRole("button", { name: "Change A1, Ana's card" }, SLOW);
    // The column keeps its capital in the board's heading.
    expect(
      screen.getByRole("heading", { name: "Board, round 1: Checking limit 1, day 0 of 3" })
    ).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: "Enter" });
    // Checking is full: the move is greyed but reachable, named apart from its reason.
    const full = screen.getByRole("menuitem", { name: "Move to Checking" });
    expect(full).toHaveAttribute("aria-disabled", "true");
    expect(full).toHaveAccessibleDescription("Checking is at its limit.");
    fireEvent.click(full);
    expect(a1()).toMatchObject({ stage: 1 });
    // The menu stays open on the reason.
    expect(screen.getByRole("menuitem", { name: "Move to Done" })).toBeInTheDocument();
    // A change refused when it's chosen (here the games aren't read back yet).
    vi.spyOn(useFlowGames.persist, "hasHydrated").mockReturnValue(false);
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to Done" }));
    expect(a1()).toMatchObject({ stage: 1 });
    const why = "The games are still loading. Try again in a moment.";
    expect(screen.getByText(why)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("live-polite")).toHaveTextContent(why));
    // Focus goes back to the card, never to the page.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Change A1, Ana's card" })
      )
    );
  });

  it("records a round on its last day, shows its results, then starts the next on the same board", async () => {
    // A round of 3 days (the fewest) with 2 played.
    let round = boardRound([], 3);
    for (const day of [1, 2]) round = playDay(round, dayFlips(7, 1, day, 2), ["Ana", "Ben"]).round;
    seed([fbRun(1, { play: { seed: 7, rounds: [round] } } as Partial<FlowGameRun>)]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Flip for everyone" }, SLOW));
    expect(fbOf(id(1)).play.rounds[0].day).toBe(3);
    expect(logs).toEqual([{ action: A.ROUND_RECORDED, payload: { game: "featureban", round: 1 } }]);
    expect(screen.getByText("Lead time (Little's Law)")).toBeInTheDocument();
    expect(screen.getByText("Finished cards only")).toBeInTheDocument();
    const boardChoice = screen.getByRole("radiogroup", { name: "Board" });
    fireEvent.click(within(boardChoice).getByRole("radio", { name: /Carry on/ }));
    click("Start round 2");
    const rounds = fbOf(id(1)).play.rounds;
    expect(rounds).toHaveLength(2);
    expect(rounds[0].cards).toBeUndefined();
    // A later round tries the default limits: Doing at players − 1 (at least 2), Checking at half.
    expect(rounds[1]).toMatchObject({ n: 2, fresh: false, limits: { doing: 2, checking: 1 } });
  });

  it("shows the example's two rounds compared, read-only", async () => {
    seed(buildExample(new Date(NOW)), "example-fg-kanban");
    renderPage();
    expect(
      await screen.findByRole("table", { name: "The rounds compared" }, SLOW)
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Round 2 (limits 3 and 2) took about 6.3 days from start to done against 25.5 in round 1, and finished 4 cards instead of 2."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Flip for everyone" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Start round/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Change / })).toBeNull();
  });
});

describe("debt dice", () => {
  it("starts a game with typed team names", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Debt dice/ }));
    expect(screen.getByText("1 to 4.")).toBeInTheDocument();
    type("textbox", "Team names (optional)", "Red, Blue");
    click("Start game");
    expect(state().runs[0]).toMatchObject({ game: "dice-of-debt", players: ["Red", "Blue"] });
    expect(logs).toEqual([
      { action: A.RUN_CREATED, payload: { game: "dice-of-debt", players: 2 } },
    ]);
  });

  it("disables the choices that break a rule, with the reason, and rolls a sprint with Undo", async () => {
    seed([debtRun(1)]);
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Rush it/ }, SLOW));
    // Each choice's cost shows once, beside its box, while a sprint is being chosen.
    expect(screen.getAllByText("Gives 1 extra die this sprint and adds 2 debt.")).toHaveLength(1);
    expect(screen.queryByText("Before each sprint a team may choose:")).toBeNull();
    expect(screen.getByRole("checkbox", { name: /^Tidy up the code/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /^Automate the tests/ })).toBeDisabled();
    expect(screen.getAllByText("Rushing leaves no time to invest.")).toHaveLength(2);
    expect(screen.getByText("5 dice + 1 to rush = 6 dice")).toBeInTheDocument();
    click("Roll");
    const played = debtOf(id(1)).play.teams[0].played;
    expect(played).toEqual([
      expect.objectContaining({
        n: 1,
        rush: true,
        rolled: 6,
        debtAfter: 3,
        faces: sprintFaces(5, 1),
      }),
    ]);
    expect(logs).toEqual([
      { action: A.ROUND_RECORDED, payload: { game: "dice-of-debt", round: 1 } },
    ]);
    expect(lastUndo().id).toBe(`fg-undo-sprint-${id(1)}-0-1`);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        /^Red, sprint 1: \d+ from 6 dice\. Debt now 3\.$/
      )
    );
    expect(screen.getByRole("table", { name: "Red: sprints played" })).toBeInTheDocument();
    act(() => lastUndo().revert());
    expect(debtOf(id(1)).play.teams[0].played).toEqual([]);
  });

  it("says when no die would be left, and checks a typed total from N to 6N", async () => {
    const heavy = {
      n: 1,
      tidy: false,
      automate: false,
      rush: true,
      diceBefore: 5,
      rolled: 6,
      faces: null,
      typedTotal: 20,
      value: 20,
      debtAfter: 12,
      automated: false,
    };
    seed([
      debtRun(1, {
        play: { seed: 5, sprints: 10, teams: [{ played: [heavy] }, { played: [] }] },
      } as Partial<FlowGameRun>),
    ]);
    renderPage();
    expect(await screen.findByRole("checkbox", { name: /^Tidy up the code/ }, SLOW)).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /^Automate the tests/ })).toBeDisabled();
    expect(screen.getAllByText("Not enough dice left.")).toHaveLength(2);
    expect(screen.getByText("5 dice − 4 for debt = 1 die")).toBeInTheDocument();
    type("spinbutton", "Or type the total your team rolled", "9");
    click("Save total");
    // The reason is the field's own error: marked invalid, described by it and said once.
    const range = "With 1 die the total is a whole number from 1 to 6.";
    const totalBox = screen.getByRole("spinbutton", { name: "Or type the total your team rolled" });
    expect(totalBox).toHaveAttribute("aria-invalid", "true");
    expect(totalBox).toHaveAccessibleDescription(`1 to 6. ${range}`);
    expect(screen.getByRole("alert")).toHaveTextContent(range);
    expect(screen.getAllByText(range)).toHaveLength(1);
    expect(debtOf(id(1)).play.teams[0].played).toHaveLength(1);
    type("spinbutton", "Or type the total your team rolled", "4");
    expect(totalBox).not.toHaveAttribute("aria-invalid");
    click("Save total");
    expect(debtOf(id(1)).play.teams[0].played[1]).toMatchObject({
      n: 2,
      faces: null,
      typedTotal: 4,
      value: 4,
    });
  });

  it("says once why a sprint wasn't played", async () => {
    seed([debtRun(1)]);
    renderPage();
    const roll = await screen.findByRole("button", { name: "Roll" }, SLOW);
    // The games aren't read back yet, so the page refuses the sprint.
    vi.spyOn(useFlowGames.persist, "hasHydrated").mockReturnValue(false);
    fireEvent.click(roll);
    const why = "The games are still loading. Try again in a moment.";
    expect(debtOf(id(1)).play.teams[0].played).toEqual([]);
    expect(screen.getByText(why)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("live-polite")).toHaveTextContent(why));
  });

  it("sets the sprints before any is played, and shows one team at a time", async () => {
    seed([debtRun(1)]);
    renderPage();
    const sprints = await screen.findByRole("radiogroup", { name: "Sprints a team plays" }, SLOW);
    fireEvent.click(within(sprints).getByRole("radio", { name: "12 sprints" }));
    expect(debtOf(id(1)).play.sprints).toBe(12);
    expect(screen.getByText("Sprint 1 of 12. Debt 0.")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Team" })).getByRole("radio", {
        name: /^Blue/,
      })
    );
    click("Roll");
    expect(debtOf(id(1)).play.teams.map((t) => t.played.length)).toEqual([0, 1]);
    expect(screen.getByRole("table", { name: "Blue: sprints played" })).toBeInTheDocument();
    // The game's line (under its heading and in the saved games) counts sprints, as the page does.
    expect(screen.getAllByText("Debt dice · 2 teams · 1 sprint · 1 Dec 2026")).not.toHaveLength(0);
    expect(screen.queryByText(/· 1 round ·/)).toBeNull();
    expect(runLine(debtRun(2))).toBe("Debt dice · 2 teams · 0 sprints · 1 Dec 2026");
    expect(runLine(fbRun(2))).toBe("Coin-flip kanban · 2 players · 0 rounds · 1 Dec 2026");
  });
});
