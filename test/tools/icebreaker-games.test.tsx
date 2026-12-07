import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";

/**
 * Ice Breaker's games (the tools plan's phase 3, P3.9 B1): Play it here on
 * the three playable activities, the game panel that outlives Random Pick
 * and another card, ?play= opening a setup without recording a use, Would
 * You Rather on one screen with its counts, Two Truths with the lie behind
 * its toggle, Team Spectrum's spread, the team's pairs, line-ups and
 * statements with Undo, the answer without AI, and focus after each change.
 */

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
const auth = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => auth.value }));

import { IceBreakerClient } from "@/app/(tools)/icebreaker/icebreaker-client";
import { useIcebreakerSession, useIcebreakerSettings } from "@/app/(tools)/icebreaker/store";
import { useIcebreakerGameTab } from "@/app/(tools)/icebreaker/game-store";
import { toMarkdown } from "@/app/(tools)/icebreaker/markdown";
import { nothingNewNote } from "@/app/(tools)/icebreaker/games/ask-amr-pairs";
import { useIcebreakerGames } from "@/lib/icebreaker/games-store";
import { GAMES_INITIAL } from "@/lib/icebreaker/games-state";
import { ratherItem } from "@/lib/icebreaker/rounds";
import { icebreakers } from "@/lib/constants/icebreakers";
import {
  GAME_TAB_ONLY_LINE,
  ICEBREAKER_AI_LINE,
  ICEBREAKER_SAVED_LINE,
  TWO_TRUTHS_PRIVATE_LINE,
} from "@/lib/site/icebreaker-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank } from "@/lib/stores/workspace-types";
import { useDockTimer } from "@/lib/timer/dock-timer";

// The game panel and each game load on first use (next/dynamic).
vi.setConfig({ testTimeout: 30_000 });

const ib = (id: string) => icebreakers.find((x) => x.id === id)!;
const LONG = { timeout: 10_000 };
const settings = () => useIcebreakerSettings.getState();
const tab = () => useIcebreakerGameTab.getState().session;
const banks = () => useWorkspaceStore.getState().quizBanks ?? [];
const grid = () => screen.getByRole("heading", { name: "Browse All" }).parentElement as HTMLElement;
const logged = (action: string) => logs.filter(([a]) => a === action).map(([, p]) => p);

async function mount(search = "") {
  window.history.replaceState(null, "", `/icebreaker${search}`);
  const view = render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <IceBreakerClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return view;
}

/** Wait for the game panel and the game's own chunk to load. */
async function panel(id: string) {
  const heading = await screen.findByRole("heading", { name: `Now playing: ${ib(id).name}` }, LONG);
  await screen.findByRole("button", { name: "Play on this screen" }, LONG);
  return heading;
}

/** Show an activity from the grid, then open its game with Play it here. */
async function play(id: string) {
  fireEvent.click(within(grid()).getByRole("button", { name: ib(id).name }));
  fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
  return panel(id);
}

/** The toast call for `label`, with its options. */
const toastOf = (label: string) => {
  const call = [...toastSpy.mock.calls].reverse().find((c) => c[0] === label);
  expect(call, `toast "${label}"`).toBeTruthy();
  return call as unknown as [string, { id?: string; action?: { onClick: () => void } }];
};
const undo = (label: string) => act(() => toastOf(label)[1].action!.onClick());

/** Every toast so far was an Undo toast: no new non-error toasts. */
const onlyUndoToasts = () => {
  for (const [label, opts] of toastSpy.mock.calls as unknown as [string, { action?: unknown }][]) {
    expect(opts?.action, label).toBeTruthy();
  }
};

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  auth.value = null;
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

describe("Play it here", () => {
  it("shows on the three playable activities only, saying where they play", async () => {
    await mount();
    for (const [id, hint] of [
      ["q-1", "On this screen, or on everyone's phones."],
      ["q-5", "On this screen, or on everyone's phones."],
      ["q-11", "On this screen."],
    ] as const) {
      fireEvent.click(within(grid()).getByRole("button", { name: ib(id).name }));
      expect(screen.getByRole("button", { name: "Play it here" })).toBeInTheDocument();
      expect(screen.getByText(hint)).toBeInTheDocument();
    }
    for (const id of ["q-2", "g-3", "ag-6"]) {
      fireEvent.click(within(grid()).getByRole("button", { name: ib(id).name }));
      expect(screen.queryByRole("button", { name: "Play it here" })).not.toBeInTheDocument();
    }
  });

  it("opens the game below the card, with focus, and keeps it through Random Pick and another card", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) =>
        ({
          matches: q.includes("reduce"),
          media: q,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList
    );
    await mount();
    const heading = await play("q-5");
    await waitFor(() => expect(heading).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Random Pick" }));
    fireEvent.click(within(grid()).getByRole("button", { name: ib("q-2").name }));
    expect(
      screen.getByRole("heading", { name: "Now playing: Would You Rather" })
    ).toBeInTheDocument();
    expect(tab()).toMatchObject({ game: "rather", activityId: "q-5" });
    // Nothing is recorded until the game starts.
    expect(settings().used).toEqual([]);
  });

  it("opens ?play= as a setup only, and records the use at the first start, once a day, with Undo", async () => {
    await mount("?play=rather");
    await panel("q-5");
    expect(window.location.search).toBe("");
    expect(settings().used).toEqual([]);
    expect(screen.getByRole("heading", { level: 2, name: "Would You Rather" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    expect(settings().used.map((u) => u.icebreakerId)).toEqual(["q-5"]);
    expect(logged("game_started")).toEqual([{ game: "rather", mode: "one-screen" }]);
    expect(logged("use_recorded")).toEqual([
      expect.objectContaining({ promptId: "q-5", how: "played" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Back to the setup" }));
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    expect(settings().used).toHaveLength(1);
    expect(
      toastSpy.mock.calls.filter((c) => c[0] === "Recorded Would You Rather as used")
    ).toHaveLength(1);
    undo("Recorded Would You Rather as used");
    expect(settings().used).toEqual([]);
    onlyUndoToasts();
  });

  it("opens ?activity= on the card without opening a game", async () => {
    await mount("?activity=q-11");
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: "Team Spectrum" })).toBeInTheDocument()
    );
    expect(tab()).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("ends the game with Undo, and gives focus back to the activity", async () => {
    await mount();
    await play("q-5");
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    fireEvent.click(await screen.findByRole("button", { name: "Next" }, LONG));
    fireEvent.click(screen.getByRole("button", { name: "Close the game" }));
    expect(tab()).toBeNull();
    expect(screen.queryByRole("heading", { name: /^Now playing/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Would You Rather" })).toHaveFocus();
    expect(logged("game_ended")).toEqual([{ game: "rather", rounds: 1 }]);
    expect(toastOf("Ended Would You Rather")[1].id).toMatch(/^ib-game-end-rather-\d+$/);
    undo("Ended Would You Rather");
    expect(tab()?.log).toHaveLength(1);
  });

  it("gives each ended game its own Undo, so the newer toast brings back the game it names", async () => {
    useIcebreakerGameTab.setState({
      session: {
        game: "two-truths",
        activityId: "q-1",
        players: [],
        scores: [],
        turn: 0,
        log: [],
        bag: [],
        truths: [{ teller: "Ana", statements: ["One.", "Two.", "Three."], lie: 0 }],
      },
    });
    await mount();
    await panel("q-1");
    await play("q-11");
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    await screen.findByRole("heading", { name: / or .*\?$/ }, LONG);
    await play("q-5");
    const first = toastOf("Ended Two Truths and a Lie")[1].id;
    const second = toastOf("Ended Team Spectrum")[1].id;
    expect(first).not.toBe(second);
    undo("Ended Team Spectrum");
    expect(tab()).toMatchObject({ game: "spectrum", activityId: "q-11", mode: "one-screen" });
  });
});

describe("Would You Rather", () => {
  it("plays on one screen with two optional counts, Next and Skip", async () => {
    await mount();
    await play("q-5");
    fireEvent.change(screen.getByLabelText(/How many pairs/), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    expect(screen.getByRole("button", { name: "Play on this screen" })).toBeInTheDocument();
    // Too few: the count is refused, nothing starts.
    expect(screen.getByText("Pick 3 to 10 pairs.")).toBeInTheDocument();
    expect(tab()?.startedAt).toBeUndefined();

    fireEvent.change(screen.getByLabelText(/How many pairs/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    const heading = await screen.findByRole("heading", { name: /^Would you rather / }, LONG);
    await waitFor(() => expect(heading).toHaveFocus());
    expect(tab()!.bag).toHaveLength(3);
    const counts = screen.getAllByLabelText(/^Hands for /);
    fireEvent.change(counts[0], { target: { value: "3" } });
    fireEvent.change(counts[1], { target: { value: "1" } });
    expect(screen.getByText(/: 3 · .*: 1\. Anyone want to say why\?$/)).toBeInTheDocument();
    const prompt = heading.textContent;
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(tab()!.log).toEqual([{ n: 1, prompt, totals: [3, 1] }]);
    expect(logged("round_saved")).toEqual([{ game: "rather", round: 1 }]);
    expect(screen.getByRole("heading", { name: /^Would you rather / })).toHaveFocus();
    expect(screen.getAllByLabelText(/^Hands for /)[0]).toHaveValue(null);

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(tab()!.log.map((r) => r.totals)).toEqual([[3, 1], []]);
    expect(screen.getByRole("heading", { name: "That was the last pair" })).toBeInTheDocument();
  });

  it("adds a pair to Our pairs, refuses a repeat, and removes one with its own Undo", async () => {
    await mount();
    await play("q-5");
    expect(screen.getByText(ICEBREAKER_SAVED_LINE.visitor)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("First choice"), { target: { value: "tea" } });
    fireEvent.change(screen.getByLabelText("Second choice"), { target: { value: "coffee" } });
    fireEvent.click(screen.getByRole("button", { name: "Add pair" }));
    expect(banks()).toHaveLength(1);
    expect(banks()[0]).toMatchObject({ toolId: "icebreaker", title: "Our pairs", board: "never" });
    expect(banks()[0].questions[0]).toMatchObject({
      kind: "poll",
      prompt: "Would you rather tea or coffee?",
      options: ["tea", "coffee"],
      answer: [],
    });
    expect(banks()[0].questions[0].checked).toBeUndefined();
    expect(logged("deck_lines_added")).toEqual([{ list: "rather", count: 1, via: "typed" }]);

    fireEvent.change(screen.getByLabelText("First choice"), { target: { value: "Coffee" } });
    fireEvent.change(screen.getByLabelText("Second choice"), { target: { value: "TEA" } });
    fireEvent.click(screen.getByRole("button", { name: "Add pair" }));
    expect(screen.getByText("That pair is already in the list.")).toBeInTheDocument();
    expect(banks()[0].questions).toHaveLength(1);

    const id = banks()[0].questions[0].id;
    fireEvent.click(screen.getByRole("button", { name: "Remove “tea or coffee”" }));
    expect(banks()[0].questions).toEqual([]);
    expect(toastOf("Removed “tea or coffee” from Our pairs")[1].id).toBe(`ib-pair-remove-${id}`);
    await waitFor(() => expect(screen.getByLabelText("First choice")).toHaveFocus());
    expect(logged("deck_lines_removed")).toEqual([{ list: "rather", count: 1 }]);
    undo("Removed “tea or coffee” from Our pairs");
    expect(banks()[0].questions.map((q) => q.id)).toEqual([id]);
    onlyUndoToasts();
  });

  it("keeps a typed pair in the boxes when the list is full", async () => {
    const full: QuizBank = {
      id: "quiz_full",
      toolId: "icebreaker",
      title: "Our pairs",
      questions: Array.from({ length: 80 }, (_, i) =>
        ratherItem(`left ${i}`, `right ${i}`, { id: `qq_${i}` })
      ),
      createdAt: "2026-11-01T10:00:00.000Z",
      updatedAt: "2026-11-01T10:00:00.000Z",
    };
    useWorkspaceStore.setState({ quizBanks: [full] });
    await mount();
    await play("q-5");
    fireEvent.change(screen.getByLabelText("First choice"), { target: { value: "pen" } });
    fireEvent.change(screen.getByLabelText("Second choice"), { target: { value: "pencil" } });
    fireEvent.click(screen.getByRole("button", { name: "Add pair" }));
    expect(
      screen.getByText("This list holds 80 pairs, its most. Remove one first.")
    ).toBeInTheDocument();
    expect(banks()[0].questions).toHaveLength(80);
    expect(screen.getByLabelText("First choice")).toHaveValue("pen");
    expect(screen.getByLabelText("Second choice")).toHaveValue("pencil");
  });

  it("keeps Amr's pairs out of play until Mark as checked", async () => {
    const bank: QuizBank = {
      id: "quiz_amr",
      toolId: "icebreaker",
      title: "From Amr",
      questions: [
        ratherItem("cats", "dogs", { id: "qq_1", checked: false }),
        ratherItem("tea", "coffee", { id: "qq_2" }),
      ],
      createdAt: "2026-11-01T10:00:00.000Z",
      updatedAt: "2026-11-01T10:00:00.000Z",
    };
    useWorkspaceStore.setState({ quizBanks: [bank] });
    await mount();
    await play("q-5");
    expect(screen.getByText("From Amr (1 ready to play)")).toBeInTheDocument();
    expect(screen.getByText("Added by Amr: check before playing")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark “cats or dogs” as checked" }));
    expect(banks()[0].questions[0].checked).toBe(true);
    expect(screen.queryByText("Added by Amr: check before playing")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove “cats or dogs”" })).toHaveFocus()
    );
    expect(screen.getByText("From Amr (2 ready to play)")).toBeInTheDocument();
  });

  it("suggests pairs without AI on a theme, adds one and the rest with Undo", async () => {
    await mount();
    await play("q-5");
    expect(screen.getByRole("button", { name: "Suggest without AI" })).toBeInTheDocument();
    // The AI line shows only while the button would send: AI is off here.
    expect(screen.queryByText(ICEBREAKER_AI_LINE)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("A theme for new pairs"), { target: { value: "food" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested for Our pairs" }, LONG);
    expect(within(list).getByText(/Suggested without AI/)).toBeInTheDocument();
    const adds = within(list).getAllByRole("button", { name: /^Add: Would you rather / });
    fireEvent.click(adds[0]);
    expect(banks()[0].questions[0]).toMatchObject({ checked: true, source: "bank" });
    const bankId = banks()[0].id;
    expect(toastOf("Added a pair to Our pairs")[1].id).toBe(`ib-pair-add-${bankId}`);
    expect(logged("deck_lines_added")).toEqual([{ list: "rather", count: 1, via: "fallback" }]);
    // Focus moves to the next suggestion's Add.
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Add: /)
    );
    const rest = within(list).getAllByRole("button", { name: /^Add: / }).length;
    fireEvent.click(within(list).getByRole("button", { name: `Add all ${rest}` }));
    expect(banks()[0].questions).toHaveLength(rest + 1);
    expect(within(list).getByText("All added.")).toBeInTheDocument();
    // One toast for the list's adds: its Undo takes back every pair it covers.
    undo(`Added ${rest} pairs to Our pairs`);
    expect(banks()[0].questions).toEqual([]);
    onlyUndoToasts();
  });

  it("shows the AI line beside Ask Amr while it will send", async () => {
    auth.value = { status: "authenticated", user: { id: "owner" } };
    await mount();
    await play("q-5");
    expect(screen.getAllByText(ICEBREAKER_AI_LINE)).toHaveLength(1);
    expect(screen.getByText(ICEBREAKER_SAVED_LINE.owner)).toBeInTheDocument();
  });
});

describe("Two Truths and a Lie", () => {
  it("keeps the lie behind its toggle, off again after each teller", async () => {
    await mount();
    await play("q-1");
    expect(screen.getByText(TWO_TRUTHS_PRIVATE_LINE)).toBeInTheDocument();
    expect(screen.getByText(GAME_TAB_ONLY_LINE)).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Show the lie" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("radiogroup", { name: "Which one is the lie?" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Teller"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("First statement"), {
      target: { value: "I've lived in Lisbon." },
    });
    fireEvent.change(screen.getByLabelText("Second statement"), {
      target: { value: "I can juggle." },
    });
    fireEvent.change(screen.getByLabelText("Third statement"), {
      target: { value: "I hate tea." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add teller" }));
    expect(screen.getByText("Show the lie and pick which statement it is.")).toBeInTheDocument();
    expect(tab()?.truths ?? []).toEqual([]);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Third" }));
    fireEvent.click(screen.getByRole("button", { name: "Add teller" }));
    expect(tab()?.truths).toEqual([
      {
        teller: "Ana",
        statements: ["I've lived in Lisbon.", "I can juggle.", "I hate tea."],
        lie: 2,
      },
    ]);
    expect(screen.getByRole("button", { name: "Show the lie" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.queryByRole("radiogroup", { name: "Which one is the lie?" })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("Teller")).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Need ideas?" }));
    expect(screen.getByText(/^Try a statement about /)).toBeInTheDocument();
  });

  it("removes a teller with Undo, and plays the tellers on this screen", async () => {
    useIcebreakerGameTab.setState({
      session: {
        game: "two-truths",
        activityId: "q-1",
        players: [],
        scores: [],
        turn: 0,
        log: [],
        bag: [],
        truths: [
          { teller: "Ana", statements: ["One.", "Two.", "Three."], lie: 0 },
          { teller: "Eli", statements: ["Four.", "Five.", "Six."], lie: 1 },
        ],
      },
    });
    await mount();
    await panel("q-1");
    fireEvent.click(screen.getByRole("button", { name: "Remove Ana" }));
    expect(tab()?.truths?.map((t) => t.teller)).toEqual(["Eli"]);
    expect(toastOf("Removed Ana from the tellers")[1].id).toBe("ib-teller-remove-ana");
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove Eli" })).toHaveFocus());
    undo("Removed Ana from the tellers");
    expect(tab()?.truths?.map((t) => t.teller)).toEqual(["Ana", "Eli"]);

    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    expect(
      (await screen.findAllByText("Ana: which one is the lie?", {}, LONG)).length
    ).toBeGreaterThan(0);
    expect(logged("game_started")).toEqual([{ game: "two-truths", mode: "one-screen" }]);
    onlyUndoToasts();
  });
});

describe("Team Spectrum", () => {
  it("plays a line-up with counts as bars and a spread line, and saves the round", async () => {
    await mount();
    await play("q-11");
    expect(screen.queryByRole("button", { name: "Play on everyone's phones" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    const heading = await screen.findByRole("heading", { name: / or .*\?$/ }, LONG);
    await waitFor(() => expect(heading).toHaveFocus());
    expect(
      screen.getByText("Stand in a row from one end to the other, or hold up one to five fingers.")
    ).toBeInTheDocument();
    expect(screen.getByText(GAME_TAB_ONLY_LINE)).toBeInTheDocument();
    const fields = within(
      screen.getByRole("group", { name: /How many at each point/ })
    ).getAllByRole("spinbutton");
    expect(fields).toHaveLength(5);
    fireEvent.change(fields[4], { target: { value: "4" } });
    fireEvent.change(fields[0], { target: { value: "1" } });
    expect(
      screen.getByText(/^Most people are at .*\. Anyone want to say why\?$/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(tab()!.log[0]).toMatchObject({ totals: [1, 0, 0, 0, 4] });
    expect(logged("round_saved")).toEqual([{ game: "spectrum", round: 1 }]);
  });

  it("keeps the team's own line-ups and statements, each removed with its own Undo", async () => {
    await mount();
    await play("q-11");
    // Built-in and own play side by side: the empty lists say so.
    expect(
      screen.getByText("None yet. Add your own to play beside the built-in line-ups.")
    ).toBeInTheDocument();
    expect(
      screen.getByText("None yet. Add your own to play beside the built-in statements.")
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("One end"), { target: { value: "Maps" } });
    fireEvent.change(screen.getByLabelText("The other end"), { target: { value: "Ask the way" } });
    fireEvent.click(screen.getByRole("button", { name: "Add line-up" }));
    const [row] = useIcebreakerGames.getState().lineups;
    expect(row).toMatchObject({ a: "Maps", b: "Ask the way" });
    fireEvent.change(screen.getByLabelText("Statement"), { target: { value: "Maps beat apps." } });
    fireEvent.click(screen.getByRole("button", { name: "Add statement" }));
    expect(useIcebreakerGames.getState().statements.map((s) => s.text)).toEqual([
      "Maps beat apps.",
    ]);
    expect(logged("deck_lines_added")).toEqual([
      { list: "lineup", count: 1, via: "typed" },
      { list: "statement", count: 1, via: "typed" },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Remove “Maps or Ask the way?”" }));
    expect(useIcebreakerGames.getState().lineups).toEqual([]);
    expect(toastOf("Removed “Maps or Ask the way?” from Our line-ups")[1].id).toBe(
      `ib-lineup-remove-${row.id}`
    );
    await waitFor(() => expect(screen.getByLabelText("One end")).toHaveFocus());
    undo("Removed “Maps or Ask the way?” from Our line-ups");
    expect(useIcebreakerGames.getState().lineups).toHaveLength(1);

    // Our line-ups now play too.
    expect(screen.getByLabelText("Our line-ups (1)")).toBeChecked();
    onlyUndoToasts();
  });

  it("keeps a typed line-up or statement in the boxes when its list is full", async () => {
    useIcebreakerGames.setState({
      lineups: Array.from({ length: 40 }, (_, i) => ({
        id: `lu_${i}`,
        a: `Up ${i}`,
        b: `Down ${i}`,
      })),
      statements: Array.from({ length: 40 }, (_, i) => ({ id: `st_${i}`, text: `Line ${i}.` })),
    });
    await mount();
    await play("q-11");
    fireEvent.change(screen.getByLabelText("One end"), { target: { value: "Pen" } });
    fireEvent.change(screen.getByLabelText("The other end"), { target: { value: "Pencil" } });
    fireEvent.click(screen.getByRole("button", { name: "Add line-up" }));
    expect(useIcebreakerGames.getState().lineups).toHaveLength(40);
    expect(screen.getByText(/full/)).toBeInTheDocument();
    expect(screen.getByLabelText("One end")).toHaveValue("Pen");
    expect(screen.getByLabelText("The other end")).toHaveValue("Pencil");

    fireEvent.change(screen.getByLabelText("Statement"), { target: { value: "Pens win." } });
    fireEvent.click(screen.getByRole("button", { name: "Add statement" }));
    expect(useIcebreakerGames.getState().statements).toHaveLength(40);
    expect(screen.getByLabelText("Statement")).toHaveValue("Pens win.");
  });

  it("suggests line-ups without AI and keeps every end to 30 characters", async () => {
    await mount();
    await play("q-11");
    fireEvent.change(screen.getByLabelText("A theme for new line-ups"), {
      target: { value: "travel" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested for Our line-ups" }, LONG);
    fireEvent.click(within(list).getAllByRole("button", { name: /^Add: / })[0]);
    const [row] = useIcebreakerGames.getState().lineups;
    expect(row.a.length).toBeLessThanOrEqual(30);
    expect(logged("deck_lines_added")).toEqual([{ list: "lineup", count: 1, via: "fallback" }]);
    expect(toastOf("Added a line-up to Our line-ups")[1].id).toBe("ib-lineup-add");
  });
});

describe("Ask Amr's note when nothing new came back", () => {
  it("says every suggestion is already in the list only when that's why", () => {
    expect(nothingNewNote("lineup", [{ a: "night owl", b: "EARLY BIRD" }], "Our line-ups")).toBe(
      "Nothing new this time: every suggestion is already in Our line-ups. Try another theme."
    );
    // An end over 30 characters is left out for its length, not for being in the list.
    expect(
      nothingNewNote(
        "lineup",
        [
          { a: "A long morning walk before any work at all", b: "Straight to the desk" },
          { a: "Early bird", b: "Night owl" },
        ],
        "Our line-ups"
      )
    ).toBe("Nothing new this time: none of the suggestions fit Our line-ups. Try another theme.");
    expect(nothingNewNote("rather", [{ a: "tea", b: "TEA" }], "Our pairs")).toBe(
      "Nothing new this time: none of the suggestions fit Our pairs. Try another theme."
    );
  });
});

describe("the export", () => {
  it("adds the game's rounds only when a game was played", () => {
    const base = { selected: null, people: null, favorites: [], used: [] };
    expect(toMarkdown(base)).not.toContain("Played here");
    const md = toMarkdown({
      ...base,
      game: {
        name: "Would You Rather",
        mode: "one-screen",
        rounds: [
          { n: 1, prompt: "Would you rather tea or coffee?", totals: [3, 1] },
          { n: 2, prompt: "Would you rather cats or dogs?", totals: [] },
        ],
      },
    });
    expect(md).toContain("## Played here");
    expect(md).toContain("Would You Rather, on this screen.");
    expect(md).toContain("| 1 | Would you rather tea or coffee? | 3 · 1 |  |");
    expect(md).toContain("| 2 | Would you rather cats or dogs? | Not counted |  |");
  });
});
