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
import { gameMarkdownOf } from "@/app/(tools)/icebreaker/markdown";
import { startIcebreakerTimer } from "@/app/(tools)/icebreaker/timer";
import { DRAW_WORDS } from "@/lib/icebreaker/draw-words";
import { bingoCard, printCardCodes } from "@/lib/icebreaker/bingo";
import { bingoLink, readPlayHash } from "@/lib/icebreaker/play-pack";
import { PLAY_LINK_LINE } from "@/lib/site/icebreaker-disclosure";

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
  it("shows on the six playable activities only, saying where they play", async () => {
    await mount();
    for (const [id, hint] of [
      ["q-1", "On this screen, or on everyone's phones."],
      ["q-5", "On this screen, or on everyone's phones."],
      ["q-11", "On this screen."],
      ["g-3", "On this screen."],
      ["ag-6", "On this screen, with cards on phones or paper."],
      ["g-11", "On this screen or on everyone's phones, with clues on phones or paper."],
    ] as const) {
      fireEvent.click(within(grid()).getByRole("button", { name: ib(id).name }));
      expect(screen.getByRole("button", { name: "Play it here" })).toBeInTheDocument();
      expect(screen.getByText(hint)).toBeInTheDocument();
    }
    for (const id of ["q-2", "g-10", "ag-7"]) {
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

  it("leaves a game started since on when an ended one is undone", async () => {
    await mount();
    await play("q-5");
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    fireEvent.click(await screen.findByRole("button", { name: "Next" }, LONG));
    await play("q-11");
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    await screen.findByRole("heading", { name: / or .*\?$/ }, LONG);
    undo("Ended Would You Rather");
    expect(tab()).toMatchObject({ game: "spectrum", mode: "one-screen" });
    expect(toastSpy.mock.calls.at(-1)![0]).toBe("Not undone: another game has started since.");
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

  it("adds the drawing game's scores, the bingo words called and an escape's time", () => {
    const base = { selected: null, people: null, favorites: [], used: [] };
    const draw = gameMarkdownOf(
      {
        game: "draw",
        activityId: "g-3",
        startedAt: "2026-12-01T10:00:00.000Z",
        mode: "one-screen",
        players: ["Ana", "Ben"],
        scores: [2, 1],
        turn: 3,
        log: [{ n: 1, prompt: "Kite", totals: [], note: "Ana drew it; Ben guessed it." }],
        bag: [],
      },
      "Guess the Drawing"
    );
    const drawMd = toMarkdown({ ...base, game: draw });
    expect(drawMd).toContain("| Ana | 2 |");
    expect(drawMd).toContain("| 1 | Kite | Not counted | Ana drew it; Ben guessed it. |");

    const escape = gameMarkdownOf(
      {
        game: "escape",
        activityId: "g-11",
        startedAt: "2026-12-01T10:00:00.000Z",
        mode: "one-screen",
        players: [],
        scores: [],
        turn: 0,
        log: [],
        bag: [],
        escape: {
          chainId: "stuck-release",
          players: 4,
          minutes: 15,
          startedAt: "2026-12-01T10:00:00.000Z",
          finishedAt: "2026-12-01T10:12:30.000Z",
          hints: { "lock-1": 2 },
          opened: 4,
        },
      },
      "Escape the Release"
    );
    const escapeMd = toMarkdown({ ...base, game: escape });
    expect(escapeMd).toContain(
      "Opened 4 of 4 locks in 12:30 with 4 players, and 2 hints: 14:30 with hints."
    );
    expect(escapeMd).not.toContain("No rounds saved.");

    const bingo = gameMarkdownOf(
      {
        game: "bingo",
        activityId: "ag-6",
        startedAt: "2026-12-01T10:00:00.000Z",
        mode: "one-screen",
        players: [],
        scores: [],
        turn: 0,
        log: [],
        bag: [],
        bingo: {
          roundId: "ABCD2345",
          title: "Sprint",
          words: "abcdefghi".split(""),
          size: 3,
          free: false,
          called: [0, 4],
        },
      },
      "Agile Jargon Bingo"
    );
    expect(toMarkdown({ ...base, game: bingo })).toContain(
      "Sprint: 2 of 9 words called, on 3×3 cards."
    );
  });
});

describe("Guess the Drawing", () => {
  it("plays turns with the word behind its toggle, Copy the word, and a countdown that leaves the dock alone", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    startIcebreakerTimer(ib("g-3"), Date.now());
    useIcebreakerSession.setState({ runningId: "g-3" });
    const dock = useDockTimer.getState().timer;
    await mount();
    await play("g-3");
    for (const name of ["Ana", "Ben"]) {
      const input = screen.getByLabelText("Players", { selector: "input" });
      fireEvent.change(input, { target: { value: name } });
      fireEvent.keyDown(input, { key: "Enter" });
    }
    // A longer name than the game keeps is turned down with a word, not cut.
    const players = screen.getByLabelText("Players", { selector: "input" });
    fireEvent.change(players, { target: { value: "x".repeat(41) } });
    fireEvent.keyDown(players, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("Keep each name to 40 characters");
    fireEvent.change(players, { target: { value: "" } });
    expect(tab()?.players).toEqual(["Ana", "Ben"]);
    expect(screen.getByText(GAME_TAB_ONLY_LINE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    const heading = await screen.findByRole("heading", { name: / draws$/ }, LONG);
    await waitFor(() => expect(heading).toHaveFocus());
    expect(logged("game_started")).toEqual([{ game: "draw", mode: "one-screen" }]);

    const session = tab()!;
    const word = DRAW_WORDS.find((w) => `draw:${w.id}` === session.bag[session.turn])!.text;
    const artist = heading.textContent!.replace(/ draws$/, "");
    const toggle = screen.getByRole("button", { name: "Show the word" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(word)).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText(word)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy the word" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(word));
    expect(
      screen.getByText(
        "Sharing your screen? Use Copy the word and send it to the artist in private."
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Start the 90-second turn" }));
    expect(screen.getByText("1:30")).toBeInTheDocument();
    // The turn's clock is the page's own: the activity's dock timer is untouched.
    expect(useDockTimer.getState().timer).toEqual(dock);
    expect(useIcebreakerSession.getState().runningId).toBe("g-3");

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    // Back goes with the list of names: focus returns to Got it.
    await waitFor(() =>
      expect(
        within(screen.getByRole("group", { name: "Who guessed it first?" })).getAllByRole(
          "button"
        )[0]
      ).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Got it" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    const who = screen.getByRole("group", { name: "Who guessed it first?" });
    const guesser = artist === "Ana" ? "Ben" : "Ana";
    expect(within(who).queryByRole("button", { name: artist })).toBeNull();
    fireEvent.click(within(who).getByRole("button", { name: guesser }));
    const after = tab()!;
    expect(after.scores[after.players.indexOf(guesser)]).toBe(1);
    expect(after.log).toEqual([
      { n: 1, prompt: word, totals: [], note: `${artist} drew it; ${guesser} guessed it.` },
    ]);
    expect(logged("round_saved")).toEqual([{ game: "draw", round: 1 }]);
    // The next turn is the other player's, with the word hidden again.
    expect(await screen.findByRole("heading", { name: `${guesser} draws` })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Show the word" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip word" }));
    expect(screen.getByRole("heading", { name: `${guesser} draws` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nobody" }));
    expect(tab()!.log.at(-1)?.note).toBe(`${guesser} drew it; nobody guessed it.`);
  });

  it("keeps the team's own words to draw, each removed with its own Undo, and suggests more without AI", async () => {
    await mount();
    await play("g-3");
    expect(
      screen.getByText("None yet. Add your own to draw beside the built-in words.")
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Word to draw"), { target: { value: "Rubber duck" } });
    fireEvent.click(screen.getByRole("button", { name: "Add word" }));
    const [row] = useIcebreakerGames.getState().drawWords;
    expect(row).toMatchObject({ text: "Rubber duck" });
    expect(logged("deck_lines_added")).toEqual([{ list: "draw", count: 1, via: "typed" }]);
    fireEvent.change(screen.getByLabelText("Word to draw"), { target: { value: "rubber DUCK" } });
    fireEvent.click(screen.getByRole("button", { name: "Add word" }));
    expect(screen.getByText("That word is already in Our drawing words.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove “Rubber duck”" }));
    expect(useIcebreakerGames.getState().drawWords).toEqual([]);
    expect(toastOf("Removed “Rubber duck” from Our drawing words")[1].id).toBe(
      `ib-draw-remove-${row.id}`
    );
    await waitFor(() => expect(screen.getByLabelText("Word to draw")).toHaveFocus());
    undo("Removed “Rubber duck” from Our drawing words");
    expect(useIcebreakerGames.getState().drawWords).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("A theme for new words"), {
      target: { value: "office" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole(
      "region",
      { name: "Suggested for Our drawing words" },
      LONG
    );
    fireEvent.click(within(list).getAllByRole("button", { name: /^Add: / })[0]);
    expect(useIcebreakerGames.getState().drawWords).toHaveLength(2);
    expect(toastOf("Added a word to Our drawing words")[1].id).toBe("ib-draw-add");
    expect(logged("deck_lines_added").at(-1)).toEqual({ list: "draw", count: 1, via: "fallback" });
    onlyUndoToasts();
  });
});

describe("Agile Jargon Bingo", () => {
  it("starts a round of a built-in list, shares cards, calls words and checks a card by code or link", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await mount();
    await play("ag-6");
    expect(screen.getByRole("radio", { name: "Agile words (36)" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "3×3" }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Sprint" } });
    fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    const heading = await screen.findByRole("heading", { name: "Sprint" }, LONG);
    await waitFor(() => expect(heading).toHaveFocus());
    const round = tab()!.bingo!;
    expect(round).toMatchObject({
      title: "Sprint",
      size: 3,
      free: false,
      list: "agile",
      called: [],
    });
    expect(logged("game_started")).toEqual([{ game: "bingo", mode: "one-screen" }]);

    fireEvent.click(screen.getByRole("button", { name: "Share cards" }));
    expect(logged("play_link_shared")).toEqual([{ game: "bingo" }]);
    // The button goes once pressed: focus moves to the link's Copy the link.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Copy the link" })).toHaveFocus()
    );
    const link = screen.getByText(/\/icebreaker\/play#bingo=/).textContent!;
    const read = readPlayHash(link.slice(link.indexOf("#")));
    expect(read).toMatchObject({ kind: "bingo", play: { r: round.roundId, list: "agile" } });
    // A built-in list's link is short enough for a QR code.
    expect(
      screen.getByRole("img", { name: "QR code for the bingo card link" })
    ).toBeInTheDocument();
    expect(screen.getByText(PLAY_LINK_LINE)).toBeInTheDocument();

    // Call the first row of a printed card's words.
    const [code] = printCardCodes(round.roundId, 1);
    const src = { r: round.roundId, words: round.words, size: 3 as const, free: false };
    const row = bingoCard(src, code).slice(0, 3) as string[];
    const words = screen.getByRole("list", { name: "Words to call" });
    for (const w of row) fireEvent.click(within(words).getByRole("button", { name: w }));
    expect(within(words).getByRole("button", { name: row[0] })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(tab()!.bingo!.called).toHaveLength(3);

    fireEvent.change(screen.getByLabelText("Card code or card link"), {
      target: { value: code.toLowerCase() },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    const checked = () =>
      within(screen.getByRole("region", { name: "Check a card" })).getByRole("status");
    expect(checked()).toHaveTextContent(`Card ${code}: Bingo on row 1.`);

    // A player's link holds its own round: checked against the words called here.
    const playerLink = `${bingoLink("https://x.test", { roundId: round.roundId, title: "Sprint", words: round.words, size: 3, free: false, list: "agile" })}&c=7KQ2MX&m=0`;
    fireEvent.change(screen.getByLabelText("Card code or card link"), {
      target: { value: playerLink },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    expect(checked()).toHaveTextContent(/^Card 7KQ2MX: /);

    fireEvent.click(screen.getByRole("button", { name: "Undo the last call" }));
    expect(tab()!.bingo!.called).toHaveLength(2);

    fireEvent.change(screen.getByLabelText(/How many cards/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy the 3 cards" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const printed = (writeText.mock.calls.at(-1) as unknown as [string])[0];
    for (const c of printCardCodes(round.roundId, 3)) expect(printed).toContain(`card ${c}`);
    expect(screen.getByText(GAME_TAB_ONLY_LINE)).toBeInTheDocument();
  });

  it("says why a list is too short for the card, and keeps the team's own lists with Undo", async () => {
    await mount();
    await play("ag-6");
    fireEvent.change(screen.getByLabelText("New list's name"), { target: { value: "Retro" } });
    fireEvent.change(screen.getByLabelText("Its words, one per line"), {
      target: { value: "one\ntwo\nthree" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add list" }));
    expect(screen.getByText("A bingo list needs at least 9 words.")).toBeInTheDocument();
    expect(useIcebreakerGames.getState().bingoLists).toEqual([]);

    const nine = "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine";
    fireEvent.change(screen.getByLabelText("Its words, one per line"), { target: { value: nine } });
    fireEvent.click(screen.getByRole("button", { name: "Add list" }));
    const [list] = useIcebreakerGames.getState().bingoLists;
    expect(list).toMatchObject({ name: "Retro", words: nine.split("\n") });
    expect(logged("deck_lines_added")).toEqual([{ list: "bingo", count: 9, via: "typed" }]);

    // A 4×4 card needs 16 words: the setup says so.
    fireEvent.click(screen.getByRole("radio", { name: "Retro (9)" }));
    expect(screen.getByText("Retro has 9 words: a 4×4 card needs 16.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play on this screen" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Edit the words of Retro" }));
    fireEvent.change(screen.getByLabelText("The words of Retro, one per line"), {
      target: { value: `${nine.split("\n").slice(1).join("\n")}\nten\neleven` },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save words" }));
    expect(useIcebreakerGames.getState().bingoLists[0].words).toHaveLength(10);
    expect(toastOf("Changed the words of Retro")[1].id).toBe(`ib-bingo-edit-${list.id}`);
    expect(logged("deck_lines_removed")).toEqual([{ list: "bingo", count: 1 }]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit the words of Retro" })).toHaveFocus()
    );
    undo("Changed the words of Retro");
    expect(useIcebreakerGames.getState().bingoLists[0].words).toEqual(nine.split("\n"));

    fireEvent.click(screen.getByRole("button", { name: "Remove Retro" }));
    expect(useIcebreakerGames.getState().bingoLists).toEqual([]);
    expect(toastOf("Removed the bingo list Retro")[1].id).toBe(`ib-bingo-remove-${list.id}`);
    await waitFor(() => expect(screen.getByLabelText("New list's name")).toHaveFocus());
    undo("Removed the bingo list Retro");
    expect(useIcebreakerGames.getState().bingoLists).toHaveLength(1);
    onlyUndoToasts();
  });

  it("keeps a word added to a bingo list since when an edit of its words is undone", async () => {
    await mount();
    await play("ag-6");
    const nine = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
    fireEvent.change(screen.getByLabelText("New list's name"), { target: { value: "Retro" } });
    fireEvent.change(screen.getByLabelText("Its words, one per line"), {
      target: { value: nine.join("\n") },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add list" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit the words of Retro" }));
    fireEvent.change(screen.getByLabelText("The words of Retro, one per line"), {
      target: { value: [...nine.slice(1), "ten"].join("\n") },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save words" }));
    const words = () => useIcebreakerGames.getState().bingoLists[0].words;
    act(() =>
      useIcebreakerGames.setState((s) => ({
        bingoLists: s.bingoLists.map((l) => ({ ...l, words: [...l.words, "since"] })),
      }))
    );
    undo("Changed the words of Retro");
    expect([...words()].sort()).toEqual([...nine, "since"].sort());
  });

  it("keeps a full bingo list as it is, and says so, when an Undo would take it past 40 words", async () => {
    const forty = Array.from({ length: 40 }, (_, i) => `word ${i + 1}`);
    useIcebreakerGames.setState({ bingoLists: [{ id: "full", name: "Retro", words: forty }] });
    await mount();
    await play("ag-6");
    fireEvent.click(screen.getByRole("button", { name: "Edit the words of Retro" }));
    fireEvent.change(screen.getByLabelText("The words of Retro, one per line"), {
      target: { value: forty.slice(1).join("\n") },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save words" }));
    act(() =>
      useIcebreakerGames.setState((s) => ({
        bingoLists: s.bingoLists.map((l) => ({ ...l, words: [...l.words, "since"] })),
      }))
    );
    undo("Changed the words of Retro");
    // A list holds 40 words at most, so the one taken out has no room to come back.
    expect(useIcebreakerGames.getState().bingoLists[0].words).toEqual([...forty.slice(1), "since"]);
    expect(toastSpy.mock.calls.at(-1)![0]).toBe("Not undone: “Retro” has changed since.");
  });

  it("suggests bingo words without AI into a new list named after the theme, with Undo", async () => {
    await mount();
    await play("ag-6");
    fireEvent.change(screen.getByLabelText("A theme for new bingo words"), {
      target: { value: "remote calls" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested for Remote calls" }, LONG);
    // One word can't start a list of nine.
    fireEvent.click(within(list).getAllByRole("button", { name: /^Add: / })[0]);
    expect(useIcebreakerGames.getState().bingoLists).toEqual([]);
    expect(
      screen.getByText("A new list needs at least 9 words, so add them all at once with Add all.")
    ).toBeInTheDocument();
    const all = within(list).getByRole("button", { name: /^Add all \d+$/ });
    fireEvent.click(all);
    const [made] = useIcebreakerGames.getState().bingoLists;
    expect(made.name).toBe("Remote calls");
    expect(made.words.length).toBeGreaterThanOrEqual(9);
    expect(toastOf(`Added ${made.words.length} words to Remote calls`)[1].id).toBe(
      `ib-bingo-add-${made.id}`
    );
    expect(logged("deck_lines_added")).toEqual([
      { list: "bingo", count: made.words.length, via: "fallback" },
    ]);
    undo(`Added ${made.words.length} words to Remote calls`);
    expect(useIcebreakerGames.getState().bingoLists).toEqual([]);
  });

  it("keeps the team's own word in a list the suggestions started, on Undo", async () => {
    await mount();
    await play("ag-6");
    fireEvent.change(screen.getByLabelText("A theme for new bingo words"), {
      target: { value: "remote calls" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested for Remote calls" }, LONG);
    fireEvent.click(within(list).getByRole("button", { name: /^Add all \d+$/ }));
    const [made] = useIcebreakerGames.getState().bingoLists;
    act(() =>
      useIcebreakerGames.setState((s) => ({
        bingoLists: s.bingoLists.map((l) => ({ ...l, words: [...l.words, "Our own word"] })),
      }))
    );
    undo(`Added ${made.words.length} words to Remote calls`);
    // One word is no bingo list, so taking the rest away would take this one too.
    expect(useIcebreakerGames.getState().bingoLists.map((l) => l.words)).toEqual([
      [...made.words, "Our own word"],
    ]);
    expect(toastSpy.mock.calls.at(-1)![0]).toBe("Not undone: “Remote calls” has changed since.");
  });

  it("puts suggestions into a list already named after the theme, and Undo keeps that list", async () => {
    const words = "one two three four five six seven eight nine".split(" ");
    useIcebreakerGames.setState({
      ...GAMES_INITIAL,
      bingoLists: [{ id: "bl_remote", name: "Remote calls", words }],
    });
    await mount();
    await play("ag-6");
    fireEvent.change(screen.getByLabelText("A theme for new bingo words"), {
      target: { value: "remote calls" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested for Remote calls" }, LONG);
    fireEvent.click(within(list).getAllByRole("button", { name: /^Add: / })[0]);
    const [kept] = useIcebreakerGames.getState().bingoLists;
    expect(kept).toMatchObject({ id: "bl_remote", name: "Remote calls" });
    expect(kept.words).toHaveLength(10);
    undo("Added a word to Remote calls");
    expect(useIcebreakerGames.getState().bingoLists).toEqual([
      { id: "bl_remote", name: "Remote calls", words },
    ]);
  });

  it("drops suggestions when the theme changes, so they never go into the only list, and Undo keeps it", async () => {
    const words = "one two three four five six seven eight nine".split(" ");
    const review = { id: "bl_review", name: "Sprint review", words };
    useIcebreakerGames.setState({ ...GAMES_INITIAL, bingoLists: [review] });
    await mount();
    await play("ag-6");
    const theme = () => screen.getByLabelText("A theme for new bingo words");
    fireEvent.change(theme(), { target: { value: "remote work" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    await screen.findByRole("region", { name: "Suggested for Remote work" }, LONG);

    // Clearing the theme takes the suggestions away with it.
    fireEvent.change(theme(), { target: { value: "" } });
    expect(screen.queryByRole("region", { name: /^Suggested for / })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add all \d+$/ })).toBeNull();
    expect(useIcebreakerGames.getState().bingoLists).toEqual([review]);

    // Asked again, they start a list of their own; Undo takes back only that list.
    fireEvent.change(theme(), { target: { value: "remote work" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested for Remote work" }, LONG);
    fireEvent.click(within(list).getByRole("button", { name: /^Add all \d+$/ }));
    const lists = useIcebreakerGames.getState().bingoLists;
    expect(lists).toHaveLength(2);
    expect(lists[0]).toEqual(review);
    const made = lists[1];
    expect(made.name).toBe("Remote work");
    undo(`Added ${made.words.length} words to Remote work`);
    expect(useIcebreakerGames.getState().bingoLists).toEqual([review]);
  });
});
