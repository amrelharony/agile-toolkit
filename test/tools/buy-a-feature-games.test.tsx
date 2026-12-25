import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { TOOL_LIST_MAX, type ProductGame, type Story } from "@/lib/stores/workspace-types";
import type {
  WallRoomHostProps,
  WallSessionState,
} from "@/components/collab/wall-room/wall-room-host";
import type { AllocationRoundResult } from "@/lib/realtime/vote-room/allocation";

/**
 * The product games beside Buy-a-Feature on its page: the Game switcher
 * (Buy a feature stays the default, its page unchanged under it) and the
 * deep links; each game's list with New, Delete, Finish and Reopen; the
 * tree's branches, ideas and sends; the boxes' poll and common points; the
 * look-back's themes, by hand and through the grouping without AI; the
 * example; the one live room (the collect room asks before anything takes
 * its game away, and waits while Buy a feature's own round is open); Amr's
 * start_product_game; the pitch timer leaving another page's timer alone.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/buy-a-feature",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => new Map<string, string>());
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown?: string; filename: string }) => {
    exported.set(filename, markdown ?? "");
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
// The collect room's host, standing in for the real one (which needs Supabase):
// its latest props are kept, so a test can open a session and save a round.
const wall = vi.hoisted(() => ({ props: null as null | WallRoomHostProps }));
vi.mock("@/components/collab/wall-room/wall-room-host", () => ({
  WallRoomHost: (props: WallRoomHostProps) => {
    wall.props = props;
    return <button type="button">{props.startLabel}</button>;
  },
}));
// Buy a feature's own round panel, with its latest props kept.
const vote = vi.hoisted(() => ({
  props: null as null | {
    blockedReason?: string | null;
    onLiveChange?: (r: { minN: number; unsaved: boolean } | null) => void;
    onSave: (r: AllocationRoundResult) => unknown;
  },
}));
vi.mock("@/components/collab/vote-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/collab/vote-room")>();
  return {
    ...actual,
    VoteRoundPanel: (props: typeof vote.props) => {
      vote.props = props;
      return <p data-testid="round-panel">{props?.blockedReason ?? "The round panel"}</p>;
    },
  };
});

import {
  BuyAFeatureClient,
  GAME_TABS,
  PITCH_DOCK_HREF,
} from "@/app/(tools)/buy-a-feature/buy-a-feature-client";
import { PITCH_HREF } from "@/app/(tools)/buy-a-feature/games/pitch-clock";
import { ROOM_GAME_FINISHED, ROOM_GAME_GONE } from "@/app/(tools)/buy-a-feature/games/collect-room";
import { buildProductGameExample } from "@/app/(tools)/buy-a-feature/games/example";
import {
  PRODUCT_GAME_NAMES,
  THEMES_FULL,
  aYearOn,
  addLeaves,
  dayInWords,
  newProductGame,
  readProductGame,
} from "@/lib/buy-a-feature/product-games";
import { productGameStarted } from "@/lib/buy-a-feature/live";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import { countdown, useDockTimer } from "@/lib/timer/dock-timer";
import { PRODUCT_GAME_ROOM_NOTE } from "@/lib/site/workshop-disclosure";
import { fallbackThemes } from "@/lib/ai/tasks/audience-wall.lite";
import { todayLocalISO } from "@/lib/utils/formatters";
import { lookBackClusterInput } from "@/app/(tools)/buy-a-feature/games/look-back-ai";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WORKSHOP_LEAF = readFileSync(
  join(process.cwd(), "src", "lib", "site", "workshop-disclosure.ts"),
  "utf8"
);
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";

const NOW = "2026-11-20T09:00:00.000Z";
const ws = () => useWorkspaceStore.getState();
const game = (id: string) => readProductGame((ws().productGames ?? []).find((g) => g.id === id));
const games = () => ws().productGames ?? [];
const logged = (action: string) => logs.filter((l) => l.action === action).map((l) => l.payload);

function renderPage() {
  return render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <BuyAFeatureClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
}

const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));

/** Click Undo on the newest toast labelled `label`. */
function undo(label: string) {
  const call = [...toastSpy.mock.calls].reverse().find(([l]) => l === label) as
    | [string, { action: { onClick: () => void } }]
    | undefined;
  expect(call, `toast "${label}"`).toBeDefined();
  act(() => call?.[1].action.onClick());
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** A stored tree with ideas on Near (and one on Later), not an example. */
function storedTree(): ProductGame {
  const g = addLeaves(
    newProductGame("tree", { id: "pgame_t", title: "App", now: NOW }),
    ["Saved cards", "Guest checkout"],
    {
      makeId: (() => {
        let n = 0;
        return () => `leaf${++n}`;
      })(),
      ring: "near",
    }
  ).game;
  const withLater = addLeaves(g, ["Family accounts"], {
    makeId: () => "leaf9",
    ring: "later",
  }).game;
  ws().upsertProductGame(withLater);
  return withLater;
}

async function openTab(name: string, heading: string) {
  pick(name);
  return screen.findByRole("heading", { name: heading });
}

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  cheers.length = 0;
  exported.clear();
  wall.props = null;
  vote.props = null;
  window.history.replaceState(null, "", "/buy-a-feature");
  useDockTimer.getState().stop();
  useWorkspaceStore.setState({
    prioritizations: [],
    buyAFeatureGames: [],
    allocationRounds: [],
    stories: [],
    teamMembers: [],
    productGames: [],
    hypothesisTrackers: [],
    epicRoadmaps: [],
  });
});
afterEach(cleanup);

describe("the Game switcher", () => {
  it("opens on Buy a feature, with today's page under it and no game loaded", () => {
    renderPage();
    expect(screen.getByRole("radiogroup", { name: "Game" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Buy a feature" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByRole("button", { name: "Add feature" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Feature trees" })).not.toBeInTheDocument();
  });

  it("names the games as the games' model does, in our own words", () => {
    expect(GAME_TABS.map((t) => t.label)).toEqual([
      "Buy a feature",
      ...Object.values(PRODUCT_GAME_NAMES),
    ]);
  });

  it("keeps Buy a feature mounted under another game, so its round goes on", async () => {
    renderPage();
    await openTab("Feature tree", "Feature trees");
    expect(screen.getByRole("radio", { name: "Feature tree" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    // Hidden, not gone: the round panel is still there.
    expect(screen.getByTestId("round-panel")).not.toBeVisible();
    pick("Buy a feature");
    expect(screen.getByRole("button", { name: "Add feature" })).toBeVisible();
  });

  it("opens a game's tab from ?play= and a game from ?game=, then drops the query", async () => {
    window.history.replaceState(null, "", "/buy-a-feature?play=box");
    const view = renderPage();
    expect(await screen.findByRole("heading", { name: "Box games" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
    view.unmount();
    ws().upsertProductGame(
      newProductGame("future", { id: "pgame_f", title: "App", date: "2027-01-01", now: NOW })
    );
    window.history.replaceState(null, "", "/buy-a-feature?game=pgame_f");
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Future look-back: App" })
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Future look-back" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("says so when a link's game is gone", async () => {
    window.history.replaceState(null, "", "/buy-a-feature?game=pgame_nope");
    renderPage();
    expect(await screen.findByText("That game isn't here any more.")).toBeInTheDocument();
  });
});

describe("a game's list", () => {
  it("starts a game from New, logging its kind", async () => {
    renderPage();
    await openTab("Feature tree", "Feature trees");
    expect(screen.getByText(/No feature trees yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New feature tree" }));
    fireEvent.click(screen.getByRole("button", { name: "Start the feature tree" }));
    expect(await screen.findByText("Name the product.")).toBeInTheDocument();
    type("Product", "Checkout app");
    fireEvent.click(screen.getByRole("button", { name: "Start the feature tree" }));
    expect(
      await screen.findByRole("heading", { name: "Feature tree: Checkout app" })
    ).toBeInTheDocument();
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_GAME_STARTED)).toEqual([{ kind: "tree" }]);
    expect(games()).toHaveLength(1);
  });

  it("asks a look-back for a day after today, with the template's question", async () => {
    renderPage();
    await openTab("Future look-back", "Future look-backs");
    fireEvent.click(screen.getByRole("button", { name: "New look-back" }));
    type("Product", "Checkout app");
    await waitFor(() =>
      expect((screen.getByLabelText("Question") as HTMLTextAreaElement).value).toMatch(
        /^It's .+\. Checkout app has been out a while\. What has it done for you\?$/
      )
    );
    type("Look back from", "2020-01-01");
    fireEvent.click(screen.getByRole("button", { name: "Start the look-back" }));
    expect(await screen.findByText("Pick a day after today.")).toBeInTheDocument();
    type("Look back from", "2099-06-01");
    fireEvent.click(screen.getByRole("button", { name: "Start the look-back" }));
    expect(
      await screen.findByRole("heading", { name: "Future look-back: Checkout app" })
    ).toBeInTheDocument();
    const [g] = games();
    expect(g).toMatchObject({ kind: "future", date: "2099-06-01" });
    expect(g.question).toContain("1 June 2099");
  });

  it("starts a look-back a year on, and leaves a half-typed day alone", async () => {
    renderPage();
    await openTab("Future look-back", "Future look-backs");
    fireEvent.click(screen.getByRole("button", { name: "New look-back" }));
    const day = screen.getByLabelText<HTMLInputElement>("Look back from");
    await waitFor(() => expect(day.value).toBe(aYearOn(todayLocalISO())));
    // A date box reads empty while a part is half typed (the 0 of 01). A day
    // written into it then sent the rest of the digits to the wrong parts.
    type("Product", "Checkout app");
    type("Look back from", "");
    expect(day.value).toBe("");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Question").value).toMatch(/^Checkout app/);
    type("Look back from", "2098-01-15");
    fireEvent.click(screen.getByRole("button", { name: "Start the look-back" }));
    await screen.findByRole("heading", { name: "Future look-back: Checkout app" });
    expect(games()[0]).toMatchObject({ kind: "future", date: "2098-01-15" });
  });

  it("deletes a game with Undo, logging its kind", async () => {
    storedTree();
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    fireEvent.click(screen.getByRole("button", { name: "Delete the feature tree App" }));
    expect(games()).toEqual([]);
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_GAME_REMOVED)).toEqual([{ kind: "tree" }]);
    undo("Deleted the feature tree “App”");
    expect(game("pgame_t")).not.toBeNull();
  });

  it("names each row's Open and Delete apart when two games are about the same product", async () => {
    renderPage();
    await openTab("Feature tree", "Feature trees");
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    // Alone in the list, its name is enough.
    expect(
      await screen.findByRole("button", { name: "Delete the feature tree Checkout app" })
    ).toBeInTheDocument();
    // Then the host starts their own tree for the same product.
    fireEvent.click(screen.getByRole("button", { name: "New feature tree" }));
    type("Product", "Checkout app");
    fireEvent.click(screen.getByRole("button", { name: "Start the feature tree" }));
    const own = games().find((g) => g.id.startsWith("pgame_")) as ProductGame;
    const day = dayInWords(todayLocalISO(new Date(own.createdAt)));
    expect(
      await screen.findByRole("button", { name: "Delete the feature tree Checkout app, example" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Delete the feature tree Checkout app, started ${day}` })
    ).toBeInTheDocument();
    // The Open buttons differ too, by what their second line says.
    const opens = screen
      .getAllByRole("button")
      .filter((b) => b.textContent?.includes("Checkout app") && b.textContent?.includes("Open ·"));
    expect(new Set(opens.map((b) => b.textContent)).size).toBe(opens.length);
    expect(screen.getByText(new RegExp(`· Started ${day}`))).toBeInTheDocument();
  });

  it("finishes a game (read only, Amr cheers), then reopens it", async () => {
    storedTree();
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    expect(await screen.findByLabelText("New idea")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(game("pgame_t")).toMatchObject({ status: "finished" });
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_GAME_FINISHED)).toEqual([{ kind: "tree", items: 3 }]);
    expect(cheers).toEqual([["buy-a-feature", "done"]]);
    await waitFor(() => expect(screen.queryByLabelText("New idea")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(game("pgame_t")).toMatchObject({ status: "open" });
    expect(game("pgame_t")).not.toHaveProperty("finishedAt");
  });

  it("loads the example, which is never sent, and clears it with Undo", async () => {
    renderPage();
    await openTab("Feature tree", "Feature trees");
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      await screen.findByRole("heading", { name: "Feature tree: Checkout app" })
    ).toBeInTheDocument();
    const send = await screen.findByRole("button", { name: "Add 3 near ideas to the backlog" });
    expect(send).toBeDisabled();
    expect(screen.getByText("Example games can't be sent.")).toBeInTheDocument();
    expect(
      screen.getByText("Clear the example to collect from your own room.")
    ).toBeInTheDocument();
    expect(logs).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(games()).toEqual([]);
    undo("Cleared the example");
    expect(games()).toHaveLength(1);
  });
});

describe("the feature tree", () => {
  it("adds a branch and an idea, and deletes the idea with Undo", async () => {
    ws().upsertProductGame(newProductGame("tree", { id: "pgame_t", title: "App", now: NOW }));
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    await screen.findByLabelText("New branch");
    type("New branch", "Payments");
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    expect(game("pgame_t")?.branches).toEqual([
      { id: expect.stringMatching(/^br-/), label: "Payments" },
    ]);
    type("New branch", " payments ");
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    expect(
      await screen.findByText("There's a branch called “Payments” already.")
    ).toBeInTheDocument();
    type("New idea", "Saved cards");
    fireEvent.click(screen.getByRole("button", { name: "Add idea" }));
    expect(game("pgame_t")?.leaves).toEqual([
      expect.objectContaining({ text: "Saved cards", col: null }),
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Delete Saved cards" }));
    expect(game("pgame_t")?.leaves).toEqual([]);
    undo("Deleted “Saved cards”");
    expect(game("pgame_t")?.leaves).toHaveLength(1);
  });

  it("puts focus back on a branch's Rename after Save and after Cancel", async () => {
    ws().upsertProductGame({
      ...newProductGame("tree", { id: "pgame_t", title: "App", now: NOW }),
      branches: [{ id: "br-pay", label: "Payments" }],
    });
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    fireEvent.click(await screen.findByRole("button", { name: "Rename Payments" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Rename Payments" }), {
      target: { value: "Paying" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(game("pgame_t")?.branches?.[0].label).toBe("Paying");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename Paying" }))
    );
    fireEvent.click(screen.getByRole("button", { name: "Rename Paying" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename Paying" }))
    );
  });

  it("moves a leaf off the tree from its Move to… menu: it keeps the ring it was on, the page logs the ring", async () => {
    storedTree();
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    fireEvent.keyDown(await screen.findByRole("button", { name: "Move to…: Saved cards" }), {
      key: "Enter",
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Taken off" }));
    expect((game("pgame_t")?.leaves ?? []).find((l) => l.text === "Saved cards")).toMatchObject({
      col: "off",
      wasRing: "near",
    });
    expect(logged(BUY_FEATURE_ACTIONS.LEAF_MOVED)).toEqual([{ ring: "off" }]);
    expect(await screen.findByText("Taken off, was Near")).toBeInTheDocument();
  });

  it("sends the near ideas to the backlog and the later ones to the roadmap, each once", async () => {
    storedTree();
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    fireEvent.click(await screen.findByRole("button", { name: "Add 2 near ideas to the backlog" }));
    await waitFor(() => expect(ws().stories).toHaveLength(2));
    expect((ws().stories as Story[]).map((s) => s.sourceRef)).toEqual([
      { tool: "buy-a-feature", id: "leaf1", doc: "pgame_t" },
      { tool: "buy-a-feature", id: "leaf2", doc: "pgame_t" },
    ]);
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT)).toEqual([
      { kind: "tree", route: "backlog-story", count: 2 },
    ]);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /near ideas? to the backlog/ })
      ).not.toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("button", { name: "Put 1 later idea on the roadmap" }));
    await waitFor(() => expect(ws().epicRoadmaps?.[0]?.epics).toHaveLength(1));
    // A story deleted since: the idea can go again.
    act(() => useWorkspaceStore.setState({ stories: [] }));
    expect(
      await screen.findByRole("button", { name: "Add 2 near ideas to the backlog" })
    ).toBeInTheDocument();
  });
});

describe("design the box", () => {
  it("adds a team's box, refusing a team twice", async () => {
    ws().upsertProductGame(newProductGame("box", { id: "pgame_b", title: "App", now: NOW }));
    renderPage();
    await openTab("Design the box", "Design the box: App");
    await screen.findByLabelText("Team");
    type("Team", "Blue table");
    fireEvent.click(screen.getByRole("button", { name: "Add a box" }));
    expect(await screen.findByRole("heading", { name: "Box 1: Blue table" })).toBeInTheDocument();
    type("Team", "blue table");
    fireEvent.click(screen.getByRole("button", { name: "Add a box" }));
    expect(await screen.findByText("“Blue table” has a box already.")).toBeInTheDocument();
    expect(
      screen.getByText("Add two boxes or more to ask which one the room would buy.")
    ).toBeInTheDocument();
  });

  it("puts focus back on a team's Rename after Save and after Cancel", async () => {
    ws().upsertProductGame(newProductGame("box", { id: "pgame_b", title: "App", now: NOW }));
    renderPage();
    await openTab("Design the box", "Design the box: App");
    await screen.findByLabelText("Team");
    type("Team", "Blue table");
    fireEvent.click(screen.getByRole("button", { name: "Add a box" }));
    fireEvent.click(await screen.findByRole("button", { name: "Rename the team Blue table" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Rename the team Blue table" }), {
      target: { value: "Green table" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Rename the team Green table" })
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "Rename the team Green table" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Rename the team Green table" })
      )
    );
  });

  it("asks the room in Quick Vote, one numbered option a box, and lists the points on more than one box", async () => {
    const ex = buildProductGameExample("box", NOW);
    ws().upsertProductGame({ ...ex, id: "pgame_b" });
    renderPage();
    await openTab("Design the box", "Design the box: Checkout app");
    const link = await screen.findByRole("link", { name: "Ask the room in Quick Vote" });
    expect(link.getAttribute("href")).toMatch(/^\/quick-vote/);
    expect(link.getAttribute("href")).toMatch(/Tap/);
    expect(screen.getByText(/1 Tap & Go, 2 FastLane, 3 Basket Buddy/)).toBeInTheDocument();
    const common = screen.getByRole("heading", { name: "Points on more than one box" })
      .parentElement as HTMLElement;
    expect(within(common).getByText(/on 2 boxes: Blue table, Green table/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Send to… Pay in one tap/ })[0]).toBeEnabled();
  });

  it("keeps the one pitch clock beside the Game switcher, naming its game, whichever game shows", async () => {
    ws().upsertProductGame(newProductGame("box", { id: "pgame_b", title: "App", now: NOW }));
    ws().upsertProductGame(
      newProductGame("box", { id: "pgame_w", title: "Wallet", now: "2026-11-21T09:00:00.000Z" })
    );
    renderPage();
    await openTab("Design the box", "Design the box: Wallet");
    fireEvent.click(await screen.findByRole("button", { name: "Start the 2-minute timebox" }));
    const clock = await screen.findByRole("group", {
      name: "Pitch timebox: Design the box · Wallet",
    });
    // The start button that had focus is gone: the clock takes it.
    await waitFor(() => expect(document.activeElement).toBe(clock));
    expect(screen.getAllByRole("timer")).toHaveLength(1);
    expect(
      screen.getByText("A pitch is being timed: its clock is under the Game switcher.")
    ).toBeInTheDocument();
    // Another box game doesn't take Wallet's clock for its own.
    fireEvent.click(screen.getByRole("button", { name: /^App/ }));
    expect(await screen.findByRole("heading", { name: "Design the box: App" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Start the 2-minute timebox" })
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("timer")).toHaveLength(1);
    // A finished game, and Buy a feature: the clock stays in reach, Pause and Stop with it.
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(game("pgame_b")).toMatchObject({ status: "finished" });
    pick("Buy a feature");
    expect(
      screen.getByRole("group", { name: "Pitch timebox: Design the box · Wallet" })
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Pause the timebox" })).toBeVisible();
    // Stopped from its own Stop: the clock goes, and focus lands on the chosen game.
    const stop = screen.getByRole("button", { name: "Stop the timebox" });
    act(() => stop.focus());
    fireEvent.click(stop);
    expect(useDockTimer.getState().timer).toBeNull();
    await waitFor(() => expect(screen.queryByRole("timer")).not.toBeInTheDocument());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Buy a feature" }))
    );
  });

  it("pins the page's pitch timer owner to the clock's", () => {
    expect(PITCH_DOCK_HREF).toBe(PITCH_HREF);
  });

  it("starts the pitch timer, but never over another page's timer", async () => {
    ws().upsertProductGame(newProductGame("box", { id: "pgame_b", title: "App", now: NOW }));
    useDockTimer.getState().publish(countdown("Standup", "/standup", 900));
    renderPage();
    await openTab("Design the box", "Design the box: App");
    fireEvent.click(await screen.findByRole("button", { name: "Start the 2-minute timebox" }));
    expect(
      screen.getByText("The “Standup” timer is running. Stop it first to time a pitch.")
    ).toBeInTheDocument();
    expect(useDockTimer.getState().timer?.href).toBe("/standup");
  });
});

describe("the future look-back", () => {
  const lookBack = (answers: string[]) => {
    const g = newProductGame("future", {
      id: "pgame_f",
      title: "App",
      date: "2099-01-01",
      now: NOW,
    });
    ws().upsertProductGame({
      ...g,
      answers: answers.map((text, i) => ({ id: `a${i + 1}`, text })),
    });
  };

  it("groups picked answers as a theme, and removes the theme with Undo", async () => {
    lookBack(["Paid in seconds", "Checkout took seconds", "Shop with flatmates"]);
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    await screen.findByLabelText("Theme name");
    type("Theme name", "Speed");
    fireEvent.click(screen.getByRole("button", { name: "Group as a theme" }));
    expect(
      await screen.findByText("Pick the answers that go in this theme first.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Paid in seconds/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Checkout took seconds/ }));
    fireEvent.click(screen.getByRole("button", { name: "Group as a theme" }));
    expect(game("pgame_f")?.themes).toEqual([
      expect.objectContaining({ name: "Speed", answerIds: ["a1", "a2"] }),
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Remove the theme Speed" }));
    expect(game("pgame_f")?.themes).toEqual([]);
    undo("Removed the theme “Speed”");
    expect(game("pgame_f")?.themes).toHaveLength(1);
  });

  it("keeps a new name of the theme the answers left when the grouping is undone", async () => {
    lookBack(["Paid in seconds", "Checkout took seconds", "Shop with flatmates"]);
    const g = game("pgame_f") as ProductGame;
    ws().upsertProductGame({ ...g, themes: [{ id: "t1", name: "Pay", answerIds: ["a1", "a2"] }] });
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    type("Theme name", "Speed");
    fireEvent.click(screen.getByRole("checkbox", { name: /Checkout took seconds/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Shop with flatmates/ }));
    fireEvent.click(screen.getByRole("button", { name: "Group as a theme" }));
    const now = game("pgame_f") as ProductGame;
    expect(now.themes).toHaveLength(2);
    act(() =>
      ws().upsertProductGame({
        ...now,
        themes: now.themes!.map((t) => (t.id === "t1" ? { ...t, name: "Paying" } : t)),
      })
    );
    undo("Grouped 2 answers as “Speed”");
    expect(game("pgame_f")?.themes).toEqual([
      { id: "t1", name: "Paying", answerIds: ["a1", "a2"] },
    ]);
  });

  it("Keep all counts only the themes that went in, and keeps the ones the cap left out", async () => {
    // Six themes already, and four pairs of answers that share a word each.
    const themed = ["One", "Two", "Three", "Four", "Five", "Six"];
    const free = [
      "Checkout took seconds",
      "Seconds at the checkout",
      "Flatmates share a basket",
      "A basket for flatmates",
      "Receipts by email",
      "Email receipts arrive",
      "Night delivery",
      "Delivery at night",
    ];
    lookBack([...themed, ...free]);
    const g = game("pgame_f") as ProductGame;
    ws().upsertProductGame({
      ...g,
      themes: themed.map((name, i) => ({ id: `t${i + 1}`, name, answerIds: [`a${i + 1}`] })),
    });
    const drafted = fallbackThemes(lookBackClusterInput(game("pgame_f") as ProductGame).input)
      .themes.length;
    expect(drafted).toBeGreaterThan(2);
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    fireEvent.click(await screen.findByRole("button", { name: "Group by shared words" }));
    fireEvent.click(await screen.findByRole("button", { name: `Keep all ${drafted}` }));
    expect(game("pgame_f")?.themes).toHaveLength(TOOL_LIST_MAX.productThemes);
    // The toast says what went in, not what was asked for.
    expect(toastSpy.mock.calls.map(([label]) => label)).toContain("Added 2 themes");
    expect(logged(BUY_FEATURE_ACTIONS.THEMES_ACCEPTED)).toEqual([
      { source: "fallback", themes: 2 },
    ]);
    // The drafts the cap left out stay, and the page says why.
    expect(await screen.findByRole("alert")).toHaveTextContent(THEMES_FULL);
    const left = screen.getAllByRole("button", { name: /^Keep: / });
    expect(left).toHaveLength(drafted - 2);
    // Keep on one of them is refused for the cap, not "in a theme already".
    fireEvent.click(left[0]);
    expect(screen.getAllByRole("button", { name: /^Keep: / })).toHaveLength(drafted - 2);
    expect(screen.queryByText("Their answers are in a theme already.")).not.toBeInTheDocument();
    expect(game("pgame_f")?.themes).toHaveLength(TOOL_LIST_MAX.productThemes);
    // And the grouping button says the same while the look-back is full.
    const groupButton = screen.getByRole("button", { name: "Group by shared words" });
    expect(groupButton).toHaveAttribute("aria-disabled", "true");
    expect(groupButton).toHaveAccessibleDescription(THEMES_FULL);
    undo("Added 2 themes");
    expect(game("pgame_f")?.themes).toHaveLength(6);
  });

  it("puts focus back on a theme's Rename after Save and after Cancel", async () => {
    lookBack(["Paid in seconds"]);
    const g = game("pgame_f") as ProductGame;
    ws().upsertProductGame({ ...g, themes: [{ id: "t1", name: "Speed", answerIds: ["a1"] }] });
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    fireEvent.click(await screen.findByRole("button", { name: "Rename Speed" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Rename Speed" }), {
      target: { value: "Fast" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(game("pgame_f")?.themes?.[0].name).toBe("Fast");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename Fast" }))
    );
    fireEvent.click(screen.getByRole("button", { name: "Rename Fast" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rename Fast" }))
    );
  });

  it("says in plain words why the grouping can't run yet", async () => {
    lookBack(["Paid in seconds"]);
    const view = renderPage();
    await openTab("Future look-back", "Future look-back: App");
    expect(
      await screen.findByRole("button", { name: "Group by shared words" })
    ).toHaveAccessibleDescription("Add two answers or more first.");
    view.unmount();
    // Two answers, one of them in a theme: one left to group.
    lookBack(["Paid in seconds", "Checkout took seconds"]);
    const g = game("pgame_f") as ProductGame;
    ws().upsertProductGame({ ...g, themes: [{ id: "t1", name: "Speed", answerIds: ["a1"] }] });
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    const button = await screen.findByRole("button", { name: "Group by shared words" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAccessibleDescription(
      "Grouping needs two answers or more that aren't in a theme yet."
    );
    fireEvent.click(button);
    expect(screen.queryByRole("heading", { name: /Themes to keep/ })).not.toBeInTheDocument();
  });

  it("groups by shared words without AI: the themes wait until kept, then log their source", async () => {
    lookBack([
      "Checkout took seconds",
      "Paid at checkout in seconds",
      "Flatmates fill one basket",
      "Our basket is shared with flatmates",
    ]);
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    // No AI here (visitor AI is off in tests): the button answers without it, and no AI line shows.
    fireEvent.click(await screen.findByRole("button", { name: "Group by shared words" }));
    const list = await screen.findByRole("heading", { name: /Themes to keep/ });
    expect(screen.queryByText(/to the AI service/)).not.toBeInTheDocument();
    expect(game("pgame_f")?.themes).toEqual([]);
    expect(list).toBeInTheDocument();
    const all = screen.queryByRole("button", { name: /^Keep all/ });
    fireEvent.click(all ?? screen.getByRole("button", { name: /^Keep/ }));
    await waitFor(() => expect((game("pgame_f")?.themes ?? []).length).toBeGreaterThan(0));
    expect(logged(BUY_FEATURE_ACTIONS.THEMES_ACCEPTED)).toEqual([
      { source: "fallback", themes: (game("pgame_f")?.themes ?? []).length },
    ]);
  });

  it("offers each theme Send to the Hypothesis Tracker or the backlog, the example's greyed with its reason once", async () => {
    ws().upsertProductGame(buildProductGameExample("future", NOW));
    renderPage();
    await openTab("Future look-back", "Future look-back: Checkout app");
    const sends = await screen.findAllByRole("button", { name: /^Send to… / });
    expect(sends).toHaveLength(3);
    for (const b of sends) expect(b).toBeDisabled();
    expect(screen.getAllByText("Example games can't be sent.")).toHaveLength(1);
  });

  it("sends a theme to the Hypothesis Tracker, logging the route", async () => {
    lookBack(["Paid in seconds"]);
    const g = game("pgame_f") as ProductGame;
    ws().upsertProductGame({ ...g, themes: [{ id: "t1", name: "Speed", answerIds: ["a1"] }] });
    await loadSendToMenuItems();
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    fireEvent.keyDown(await screen.findByRole("button", { name: "Send to… Speed" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hypothesis" }));
    await waitFor(() =>
      expect(((game("pgame_f")?.themes ?? [])[0] as { sentTo?: unknown[] }).sentTo).toHaveLength(1)
    );
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT)).toEqual([
      { kind: "future", route: "hypothesis", count: 1 },
    ]);
  });

  it("logs a send again after the hypothesis was deleted, but not its Undo", async () => {
    lookBack(["Paid in seconds"]);
    const g = game("pgame_f") as ProductGame;
    ws().upsertProductGame({ ...g, themes: [{ id: "t1", name: "Speed", answerIds: ["a1"] }] });
    await loadSendToMenuItems();
    renderPage();
    await openTab("Future look-back", "Future look-back: App");
    const sendToHypothesis = async () => {
      // A theme sent before (its link kept, its target gone) still reads "(sent)".
      fireEvent.keyDown(await screen.findByRole("button", { name: /^Send to… Speed/ }), {
        key: "Enter",
      });
      fireEvent.click(await screen.findByRole("menuitem", { name: "Hypothesis" }));
    };
    const link = () =>
      ((game("pgame_f")?.themes ?? [])[0] as { sentTo?: { targetId: string }[] }).sentTo?.[0];
    await sendToHypothesis();
    await waitFor(() => expect(link()).toBeDefined());
    const first = link()?.targetId;
    // The hypothesis is deleted in the tracker: the theme can go again, on the same route.
    act(() =>
      useWorkspaceStore.setState({
        hypothesisTrackers: (ws().hypothesisTrackers ?? []).map((t) => ({
          ...t,
          hypotheses: [],
        })),
      })
    );
    await sendToHypothesis();
    await waitFor(() => expect(link()?.targetId).not.toBe(first));
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT)).toEqual([
      { kind: "future", route: "hypothesis", count: 1 },
      { kind: "future", route: "hypothesis", count: 1 },
    ]);
    // Undo brings the dead link back, which is no send.
    const undoSend = [...toastSpy.mock.calls]
      .reverse()
      .find((c) => (c[1] as { action?: unknown } | undefined)?.action) as
      | [string, { action: { onClick: () => void } }]
      | undefined;
    act(() => undoSend?.[1].action.onClick());
    await waitFor(() => expect(link()?.targetId).toBe(first));
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT)).toHaveLength(2);
  });
});

describe("the one live room", () => {
  async function liveRoom(over: Partial<WallSessionState> = {}) {
    storedTree();
    renderPage();
    await openTab("Feature tree", "Feature tree: App");
    await waitFor(() => expect(wall.props?.startLabel).toBe("Collect from the room"));
    // The Audience Wall's room, borrowed: /join shows the lender's name.
    expect(wall.props?.tool).toBe("audience-wall");
    expect(wall.props?.toolName).toBe("Audience Wall");
    expect(wall.props?.defaultMode).toBe("hidden");
    const end = vi.fn(async () => {});
    act(() => wall.props?.onSessionChange?.({ live: true, unsaved: false, end, ...over }));
    return end;
  }

  it("says what the room keeps, in the notice leaf's words (only what the kit does)", () => {
    expect(PRODUCT_GAME_ROOM_NOTE).toBe(
      "People post from their phones without names. A round starts hidden until you reveal it, and nothing reaches the game until you press Save round."
    );
    expect(WORKSHOP_LEAF.trimEnd().split("\n").at(-1)).toBe(
      "// Chains append their own constants below this line."
    );
  });

  it("asks before another game takes the room away, then ends it for every phone", async () => {
    const end = await liveRoom({ unsaved: true });
    pick("Design the box");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("End the live room?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Showing another game ends it for everyone in it, and the posts in its round aren't saved/
      )
    ).toBeInTheDocument();
    // The dialog hides the page from the accessibility tree while it is open.
    expect(screen.getByRole("radio", { name: "Feature tree", hidden: true })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "End it and switch" }));
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Design the box" })).toHaveAttribute(
        "aria-checked",
        "true"
      )
    );
    expect(end).toHaveBeenCalledTimes(1);
    // The host's own change: the room let go of its game, so nothing holds Buy a feature's round.
    await waitFor(() => expect(vote.props?.blockedReason ?? "").not.toMatch(/One live room/));
    expect(screen.queryByText(/This room collects for/)).not.toBeInTheDocument();
  });

  const roundOf = (texts: string[]) => ({
    roundId: "r1",
    tool: "audience-wall" as const,
    prompt: "What next?",
    closedAt: NOW,
    mode: "hidden" as const,
    posts: texts.map((text) => ({ text, votes: 1, merged: [] })),
  });

  it("stays up when Amr or a sync finishes the room's game, and its Save round says why it can't save", async () => {
    const end = await liveRoom({ unsaved: true });
    const before = game("pgame_t") as ProductGame;
    // workspace.product_game.update {status: "finished"}, or the owner's other tab.
    act(() => ws().upsertProductGame({ ...before, status: "finished", finishedAt: NOW }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument());
    // Still mounted, still the page's live room: not ended, and Buy a feature still waits.
    expect(screen.getByRole("button", { name: "Collect from the room" })).toBeInTheDocument();
    expect(end).not.toHaveBeenCalled();
    expect(vote.props?.blockedReason).toBe("One live room at a time: end the room on “App” first.");
    let saved: unknown;
    act(() => {
      saved = wall.props?.onSave(roundOf(["Pay by voice"]));
    });
    expect(saved).toBe(false);
    expect(await screen.findByText(ROOM_GAME_FINISHED)).toBeInTheDocument();
    expect((game("pgame_t")?.leaves ?? []).map((l) => l.text)).not.toContain("Pay by voice");
    // Reopened, the same room saves its round.
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    act(() => {
      saved = wall.props?.onSave(roundOf(["Pay by voice"]));
    });
    expect(saved).toBeTypeOf("function");
    expect((game("pgame_t")?.leaves ?? []).map((l) => l.text)).toContain("Pay by voice");
  });

  it("stays up when Amr or a sync deletes the room's game, says so, and lets go once the host closes it", async () => {
    const end = await liveRoom({ unsaved: true });
    act(() => ws().removeProductGame("pgame_t"));
    expect(
      await screen.findByText(
        "“App” was deleted while this room was open, so its round can't be saved. End the room when you're done."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collect from the room" })).toBeInTheDocument();
    expect(end).not.toHaveBeenCalled();
    expect(vote.props?.blockedReason).toBe("One live room at a time: end the room on “App” first.");
    let saved: unknown;
    act(() => {
      saved = wall.props?.onSave(roundOf(["Pay by voice"]));
    });
    expect(saved).toBe(false);
    expect(await screen.findByText(ROOM_GAME_GONE)).toBeInTheDocument();
    // The host closes the room: it goes with its game.
    act(() => wall.props?.onSessionChange?.(null));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Collect from the room" })
      ).not.toBeInTheDocument()
    );
    expect(screen.queryByText(/was deleted while this room was open/)).not.toBeInTheDocument();
  });

  it("asks before deleting or finishing the room's game, and keeps it when the host says so", async () => {
    await liveRoom();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Finishing the game ends it/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the room" }));
    expect(game("pgame_t")).toMatchObject({ status: "open" });
  });

  it("holds Buy a feature's round while the room is live, and the room waits while that round is open", async () => {
    await liveRoom();
    expect(vote.props?.blockedReason).toBe("One live room at a time: end the room on “App” first.");
    act(() => wall.props?.onSessionChange?.(null));
    act(() => vote.props?.onLiveChange?.({ minN: 3, unsaved: false }));
    expect(
      await screen.findByText(
        /One live room at a time: close the live round under Buy a feature's Play a round first\./
      )
    ).toBeInTheDocument();
  });

  it("puts a saved round's posts in Not placed yet with their upvotes, and the kit's Undo takes them out", async () => {
    await liveRoom();
    const result = {
      roundId: "r1",
      tool: "audience-wall" as const,
      prompt: "What next?",
      closedAt: NOW,
      mode: "hidden" as const,
      posts: [
        { text: "Pay by voice", votes: 3, merged: [] },
        { text: "Saved cards", votes: 1, merged: [] },
      ],
    };
    let back: unknown;
    act(() => {
      back = wall.props?.onSave(result);
    });
    const leaves = game("pgame_t")?.leaves ?? [];
    expect(leaves.find((l) => l.text === "Pay by voice")).toMatchObject({ col: null, votes: 3 });
    expect(leaves.filter((l) => l.text === "Saved cards")).toHaveLength(1);
    expect(logged(BUY_FEATURE_ACTIONS.PRODUCT_ITEMS_COLLECTED)).toEqual([
      { kind: "tree", count: 1 },
    ]);
    act(() => (back as () => void)());
    expect((game("pgame_t")?.leaves ?? []).some((l) => l.text === "Pay by voice")).toBe(false);
  });

  it("Amr's new game waits while the room is live, and opens when none is", async () => {
    await liveRoom();
    ws().upsertProductGame(newProductGame("box", { id: "pgame_new", title: "Boxes", now: NOW }));
    act(() => productGameStarted("pgame_new"));
    expect(
      await screen.findByText("Amr started a game. Open it when the room is closed.")
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Feature tree" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    act(() => wall.props?.onSessionChange?.(null));
    act(() => productGameStarted("pgame_new"));
    expect(
      await screen.findByRole("heading", { name: "Design the box: Boxes" })
    ).toBeInTheDocument();
  });
});
