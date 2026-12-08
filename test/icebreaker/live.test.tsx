import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";

/**
 * Ice Breaker's live games: the game panel alone holds the page's one quiz
 * room, so Random Pick, Browse All and another card never unmount it;
 * switching to another game, Close the game and a new start while it is open ask
 * first ("End the live room?"), then end it through `endRoomRef` (the signed
 * end); Would You Rather and Two Truths pass no `onSave`, so nothing from
 * the room is kept. The room itself is a stand-in that counts its mounts:
 * the kit's own tests cover the room.
 */

vi.setConfig({ testTimeout: 30_000 });

const host = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
  props: null as null | {
    tool: string;
    toolName: string;
    game: { title: string; board: string; questions: { prompt: string; kind: string }[] } | null;
    onSave?: unknown;
    startLabel?: string;
  },
  end: null as null | (() => Promise<void>),
}));
vi.mock("@/components/collab/quiz-room", async () => {
  const { useEffect } = await import("react");
  function QuizRoomHost(props: {
    startLabel?: string;
    onLiveChange?: (live: { unsaved: boolean } | null) => void;
    onRoomEndedChange?: (ended: boolean) => void;
    endRoomRef?: { current: (() => Promise<void>) | null };
  }) {
    host.props = props as typeof host.props;
    useEffect(() => {
      host.mounts += 1;
      if (props.endRoomRef) props.endRoomRef.current = host.end;
      return () => {
        host.unmounts += 1;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <>
        <button type="button" onClick={() => props.onLiveChange?.({ unsaved: false })}>
          {props.startLabel}
        </button>
        {/* The room ending on its own (End room, idle, its limit), with or without a result to save. */}
        <button type="button" onClick={() => props.onRoomEndedChange?.(true)}>
          Fake the room ending
        </button>
        <button type="button" onClick={() => props.onLiveChange?.({ unsaved: true })}>
          Fake an unsaved result
        </button>
      </>
    );
  }
  return { QuizRoomHost };
});
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { IceBreakerClient } from "@/app/(tools)/icebreaker/icebreaker-client";
import { useIcebreakerSession, useIcebreakerSettings } from "@/app/(tools)/icebreaker/store";
import { useIcebreakerGameTab } from "@/app/(tools)/icebreaker/game-store";
import { icebreakers } from "@/lib/constants/icebreakers";
import { GAME_TAB_ONLY_LINE, TWO_TRUTHS_LIVE_LINE } from "@/lib/site/icebreaker-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useDockTimer } from "@/lib/timer/dock-timer";

const ib = (id: string) => icebreakers.find((x) => x.id === id)!;
const LONG = { timeout: 10_000 };
const grid = () => screen.getByRole("heading", { name: "Browse All" }).parentElement as HTMLElement;
const tab = () => useIcebreakerGameTab.getState().session;

async function mount() {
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
}

async function open(id: string) {
  fireEvent.click(within(grid()).getByRole("button", { name: ib(id).name }));
  fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
  await screen.findByRole("heading", { name: `Now playing: ${ib(id).name}` }, LONG);
  await screen.findByRole("button", { name: "Play on this screen" }, LONG);
}

/** Hand the game to the room, and open the room (the stand-in says it's live). */
async function goLive() {
  fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open the room" }, LONG));
}

beforeEach(() => {
  host.mounts = 0;
  host.unmounts = 0;
  host.props = null;
  host.end = vi.fn(async () => {});
  toastSpy.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  useDockTimer.setState({ timer: null });
  useIcebreakerSettings.setState({ favorites: [], used: [], hideRecent: false });
  useIcebreakerSession.setState({ selectedId: null, runningId: null });
  useIcebreakerGameTab.setState({ session: null });
  useWorkspaceStore.setState({ teamMembers: [], quizBanks: [] });
  vi.spyOn(window, "matchMedia").mockImplementation(
    (q: string) =>
      ({
        matches: q.includes("reduce"),
        media: q,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList
  );
});
afterEach(() => vi.restoreAllMocks());

describe("the page's one live room", () => {
  it("plays Would You Rather as polls with nothing saved, and outlives Random Pick and another card", async () => {
    await mount();
    await open("q-5");
    await goLive();
    expect(host.props).toMatchObject({ tool: "icebreaker", toolName: "Ice Breaker" });
    expect(host.props?.onSave).toBeUndefined();
    expect(host.props?.game?.board).toBe("never");
    expect(host.props?.game?.questions).toHaveLength(5);
    expect(host.props?.game?.questions.every((q) => q.kind === "poll")).toBe(true);
    expect(tab()).toMatchObject({ mode: "live" });

    fireEvent.click(screen.getByRole("button", { name: "Random Pick" }));
    fireEvent.click(within(grid()).getByRole("button", { name: ib("q-2").name }));
    fireEvent.click(within(grid()).getByRole("button", { name: ib("g-1").name }));
    expect(
      screen.getByRole("heading", { name: "Now playing: Would You Rather" })
    ).toBeInTheDocument();
    expect(host.mounts).toBe(1);
    expect(host.unmounts).toBe(0);
  });

  it("asks before switching to another game, then ends the room for every phone", async () => {
    await mount();
    await open("q-5");
    await goLive();
    fireEvent.click(within(grid()).getByRole("button", { name: ib("q-11").name }));
    fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("End the live room?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "The room on Would You Rather is still live. Switching to another game ends it for every phone in it."
      )
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the room" }));
    expect(tab()?.game).toBe("rather");
    expect(host.end).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "End it and switch" })
    );
    await waitFor(() => expect(host.end).toHaveBeenCalledTimes(1));
    await screen.findByRole("heading", { name: "Now playing: Team Spectrum" }, LONG);
    expect(tab()?.game).toBe("spectrum");
  });

  it("never calls an ended room live: it goes at once with nothing to lose, and asks only about the result", async () => {
    await mount();
    await open("q-5");
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Fake the room ending" }));
    // Nothing unsaved: switching asks nothing, ends nothing, and the next game gets a fresh room.
    fireEvent.click(within(grid()).getByRole("button", { name: ib("q-11").name }));
    fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
    await screen.findByRole("heading", { name: "Now playing: Team Spectrum" }, LONG);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(host.end).not.toHaveBeenCalled();
    await waitFor(() => expect(host.unmounts).toBe(1));

    // With a result not saved, it asks about the result, not a live room.
    fireEvent.click(within(grid()).getByRole("button", { name: ib("q-5").name }));
    fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
    await screen.findByRole("heading", { name: "Now playing: Would You Rather" }, LONG);
    await screen.findByRole("button", { name: "Play on this screen" }, LONG);
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Fake an unsaved result" }));
    fireEvent.click(screen.getByRole("button", { name: "Fake the room ending" }));
    fireEvent.click(screen.getByRole("button", { name: "Close the game" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Lose the room's result?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "The room on Would You Rather has ended, and its result isn't saved yet. Closing the game loses it."
      )
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/still live/)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the result" }));
    expect(tab()?.game).toBe("rather");
  });

  it("unlocks the tellers once the room has ended", async () => {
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
          { teller: "Ben", statements: ["Four.", "Five.", "Six."], lie: 1 },
        ],
      },
    });
    await mount();
    await screen.findByRole("button", { name: "Play on everyone's phones" }, LONG);
    await goLive();
    expect(screen.getByRole("button", { name: "Remove Ana" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Fake the room ending" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove Ana" })).toBeEnabled());
    expect(screen.queryByText("End the live round to change this.")).toBeNull();
  });

  it("asks before a new start while the room is open, and gives the next game a fresh room", async () => {
    await mount();
    await open("q-5");
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/Starting a new game ends it for every phone in it\./)
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "End it and start" }));
    await waitFor(() => expect(host.end).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(host.mounts).toBe(2));
    expect(host.unmounts).toBe(1);
  });

  it("asks before Close the game while live, then closes the game", async () => {
    await mount();
    await open("q-5");
    await goLive();
    // Not the room's own End game, which ends only the quiz in play.
    expect(screen.queryByRole("button", { name: "End game" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close the game" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/Closing the game ends it for every phone in it\./)
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close the game" }));
    await waitFor(() => expect(tab()).toBeNull());
    expect(host.end).toHaveBeenCalledTimes(1);
  });

  it("plays Two Truths as one question per teller, with nothing saved from the room", async () => {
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
          { teller: "Eli", statements: ["Four.", "Five.", "Six."], lie: 2 },
        ],
      },
    });
    await mount();
    await screen.findByRole("button", { name: "Play on everyone's phones" }, LONG);
    expect(screen.getByText("Tellers skip their own question.")).toBeInTheDocument();
    await goLive();
    expect(host.props?.onSave).toBeUndefined();
    expect(host.props?.game?.questions.map((q) => q.prompt)).toEqual([
      "Ana: which one is the lie?",
      "Eli: which one is the lie?",
    ]);
    expect(host.props?.game?.board).toBe("end");
  });

  it("hands the room the tellers as they are until it opens, then locks them", async () => {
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
          { teller: "Ben", statements: ["Four.", "Five.", "Six."], lie: 1 },
          { teller: "Chloe", statements: ["Seven.", "Eight.", "Nine."], lie: 2 },
        ],
      },
    });
    await mount();
    await screen.findByRole("button", { name: "Play on everyone's phones" }, LONG);
    // Beside the button: what it sends; the tab-only line goes once it has.
    expect(screen.getByText(TWO_TRUTHS_LIVE_LINE)).toBeInTheDocument();
    expect(screen.getByText(GAME_TAB_ONLY_LINE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
    await screen.findByRole("button", { name: "Open the room" }, LONG);
    expect(screen.queryByText(GAME_TAB_ONLY_LINE)).not.toBeInTheDocument();
    expect(screen.getByText(TWO_TRUTHS_LIVE_LINE)).toBeInTheDocument();
    expect(host.props?.game?.questions).toHaveLength(3);
    expect(
      screen.getByText("3 tellers' questions are ready for everyone's phones, in the room below.")
    ).toBeInTheDocument();

    // Chloe asks to be left out before the room opens: the room's game drops her.
    fireEvent.click(screen.getByRole("button", { name: "Remove Chloe" }));
    await waitFor(() => expect(host.props?.game?.questions).toHaveLength(2));
    expect(host.props?.game?.questions.map((q) => q.prompt)).toEqual([
      "Ana: which one is the lie?",
      "Ben: which one is the lie?",
    ]);
    expect(
      screen.getByText("2 tellers' questions are ready for everyone's phones, in the room below.")
    ).toBeInTheDocument();

    // A teller added before the room opens goes in too.
    fireEvent.change(screen.getByLabelText("Teller"), { target: { value: "Dev" } });
    fireEvent.change(screen.getByLabelText("First statement"), { target: { value: "Red." } });
    fireEvent.change(screen.getByLabelText("Second statement"), { target: { value: "Blue." } });
    fireEvent.change(screen.getByLabelText("Third statement"), { target: { value: "Green." } });
    fireEvent.click(screen.getByRole("button", { name: "Show the lie" }));
    fireEvent.click(screen.getByRole("radio", { name: "Second" }));
    fireEvent.click(screen.getByRole("button", { name: "Add teller" }));
    await waitFor(() => expect(host.props?.game?.questions).toHaveLength(3));
    expect(host.props?.game?.questions.at(-1)?.prompt).toBe("Dev: which one is the lie?");

    // Once the room is open, the tellers it plays are locked.
    fireEvent.click(screen.getByRole("button", { name: "Open the room" }));
    expect(screen.getByRole("button", { name: "Remove Ana" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add teller" })).not.toBeInTheDocument();
    expect(screen.getByText("End the live round to change this.")).toBeInTheDocument();
    expect(host.mounts).toBe(1);
  });

  it("follows the team's pairs until the room opens, and locks the picker while it is", async () => {
    const pair = (id: string, a: string, b: string) => ({
      id,
      kind: "poll" as const,
      prompt: `Would you rather ${a} or ${b}?`,
      options: [a, b],
      answer: [],
    });
    useWorkspaceStore.setState({
      quizBanks: [
        {
          id: "quiz_ours",
          toolId: "icebreaker",
          title: "Our pairs",
          questions: [
            pair("qq_a", "tea", "coffee"),
            pair("qq_b", "cats", "dogs"),
            pair("qq_c", "sea", "hills"),
          ],
          createdAt: "2026-11-01T10:00:00.000Z",
          updatedAt: "2026-11-01T10:00:00.000Z",
        },
      ],
    });
    await mount();
    await open("q-5");
    fireEvent.click(screen.getByLabelText(/^Built-in pairs/));
    fireEvent.change(screen.getByLabelText(/How many pairs/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
    await screen.findByRole("button", { name: "Open the room" }, LONG);
    expect(host.props?.game?.questions).toHaveLength(3);
    expect(
      screen.getByText("3 pairs are ready for everyone's phones, in the room below.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove “cats or dogs”" }));
    await waitFor(() => expect(host.props?.game?.questions).toHaveLength(2));
    expect(host.props?.game?.questions.map((q) => q.prompt)).not.toContain(
      "Would you rather cats or dogs?"
    );
    expect(
      screen.getByText("2 pairs are ready for everyone's phones, in the room below.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open the room" }));
    expect(screen.getByLabelText(/^Built-in pairs/)).toBeDisabled();
    expect(screen.getByLabelText(/How many pairs/)).toBeDisabled();
    expect(screen.getByText("End the live round to change this.")).toBeInTheDocument();
  });

  it("says nothing is ready for the phones after a reload, when the page holds no room", async () => {
    useIcebreakerGameTab.setState({
      session: {
        game: "two-truths",
        activityId: "q-1",
        startedAt: "2026-11-30T10:00:00.000Z",
        mode: "live",
        players: [],
        scores: [],
        turn: 0,
        log: [],
        bag: [],
        truths: [{ teller: "Ana", statements: ["One.", "Two.", "Three."], lie: 0 }],
      },
    });
    await mount();
    await screen.findByRole("button", { name: "Play on everyone's phones" }, LONG);
    expect(screen.queryByText(/ready for everyone's phones/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "On everyone's phones" })).toBeNull();
    expect(host.mounts).toBe(0);
  });

  it("suggests one screen to fewer than 3 people", async () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Ana" },
        { id: "m2", name: "Bo" },
      ],
    });
    // Two people: the filters hide Would You Rather (3 or more), so it's on screen already.
    useIcebreakerSession.setState({ selectedId: "q-5", runningId: null });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Play it here" }));
    await screen.findByRole("button", { name: "Play on this screen" }, LONG);
    expect(
      screen.getByText(
        "With fewer than 3 people, play on this screen: on phones the picks stay hidden below 3 answers."
      )
    ).toBeInTheDocument();
  });
});
