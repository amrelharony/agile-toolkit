import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { KnowFact, KnowProfile } from "@/lib/stores/workspace-types";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { KNOW_SETTINGS_INITIAL } from "@/lib/know-each-other/state";
import { useKnowSettings } from "@/lib/know-each-other/store";
import { KNOW_GAME_LIVE_NOTE, KNOW_GAME_SCREEN_NOTE } from "@/lib/site/know-disclosure";
import { GUESS_FACT_LINE } from "@/lib/site/quiz-disclosure";
import type { QuizGame } from "@/lib/quiz/game";
import { liveQuizStatus, registerLiveQuiz } from "@/lib/quiz/live";
import { KNOW_DECK_CHANGED, KNOW_DECK_CHANGED_LIVE } from "@/lib/know-each-other/game";
import { inLiveGame } from "@/lib/know-each-other/live";
import { isExampleId } from "@/lib/utils/example-id";

/**
 * Know Each Other's Game tab, on the page: the facts hidden until asked for
 * and refused with brackets; Set up the game (3 people with facts, or the
 * example's game); Play on this screen through the quiz kit's runner, its
 * score line, the cheer in the same tick as `game_played`, the facts it
 * reached marked as played; Game over (keep, or delete with Undo); an
 * example game that saves and logs nothing and never opens on phones; and
 * Play on everyone's phones through the base's quiz room (its open room
 * stood in for): no `onSave`, the deck's people held and Remove everyone
 * off while live, the room kept mounted across tabs, Clear example ending
 * it through the signed end, `game_room_closed` with what it reached, and
 * the kit's reason when live rooms are off.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const rooms = vi.hoisted(() => ({
  value: { available: true, reason: null } as { available: boolean; reason: string | null },
}));
const host = vi.hoisted(() => ({
  mounts: 0,
  ends: 0,
  props: null as Record<string, unknown> | null,
  /** The props of its latest render. */
  latest: null as Record<string, unknown> | null,
  /** How far the stand-in's game is: its phase and question number. */
  phase: "reveal" as "lobby" | "reveal",
  question: 2,
}));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/know-each-other",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({
  cheer: (tool: string, reason: string, opts?: { sound?: boolean }) =>
    logs.push({ action: "cheer", payload: { tool, reason, sound: opts?.sound } }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/realtime/vote-room/use-vote-room", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/realtime/vote-room/use-vote-room")>()),
  useVoteRoomsAvailable: () => rooms.value,
}));
// The open room (the quiz kit's, frozen) stood in for: StandInRoom, below.
vi.mock("@/components/collab/quiz-room/host-quiz-room", () => ({
  HostQuizRoom: (props: StandInProps) => <StandInRoom {...props} />,
}));

import { KnowEachOtherClient } from "@/app/(tools)/know-each-other/know-each-other-client";

interface StandInProps {
  tool: string;
  game: QuizGame | null;
  onSave?: unknown;
  endRoomRef?: { current: (() => Promise<void>) | null };
  onEndedChange?: (ended: boolean) => void;
  onClosed: () => void;
}

/**
 * The open room: it records what it was given, reports a game two
 * questions in with three players (its status, counts only), and ends
 * through the page's endRoomRef as the real one does.
 */
function StandInRoom(props: StandInProps) {
  useEffect(() => {
    host.mounts++;
    host.props = props as unknown as Record<string, unknown>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    host.latest = props as unknown as Record<string, unknown>;
  });
  useEffect(
    () =>
      registerLiveQuiz({
        kind: props.tool,
        status: () =>
          liveQuizStatus({
            title: props.game?.title,
            phase: host.phase,
            question: host.question,
            of: props.game?.questions.length ?? 0,
            answered: 3,
            people: 4,
            secondsLeft: null,
            board: "end",
            unsaved: false,
          }),
        next: () => null,
        reveal: () => null,
        openBoard: () => null,
        closeQuestion: () => null,
        addSeconds: () => null,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  useEffect(() => {
    const ref = props.endRoomRef;
    if (!ref) return;
    ref.current = async () => {
      host.ends++;
      props.onClosed();
    };
    return () => {
      ref.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <button type="button" onClick={props.onClosed}>
        Close the stand-in room
      </button>
      {/* The room ending on its own (End room, idle, its limit): its ended panel stays until Close. */}
      <button type="button" onClick={() => props.onEndedChange?.(true)}>
        End the stand-in room
      </button>
    </>
  );
}

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-20T09:00:00.000Z";
const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const fact = (id: string, text: string): KnowFact => ({ id, text });
const person = (id: string, name: string, facts: KnowFact[] = []): KnowProfile => ({
  id,
  name,
  ...(facts.length ? { facts } : {}),
  createdAt: AT,
  updatedAt: AT,
});
const FACTS: Record<string, string> = {
  "I once rowed across a lake at night.": "Maya",
  "I can whistle two notes at once.": "Omar",
  "I've read every book in a small library.": "Lena",
};
const team = () => [
  person("know_maya", "Maya", [fact("m1", "I once rowed across a lake at night.")]),
  person("know_omar", "Omar", [fact("o1", "I can whistle two notes at once.")]),
  person("know_lena", "Lena", [fact("l1", "I've read every book in a small library.")]),
];
const row = (id: string) => (ws().knowProfiles ?? []).find((p) => p.id === id);
const logged = (action: string) => logs.filter((l) => l.action === action);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
/** Load an example: it loads on click, so wait for its people to be in the store. */
const loadExample = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Load an example" }, LOADED));
  await waitFor(
    () => expect((ws().knowProfiles ?? []).some((p) => isExampleId(p.id))).toBe(true),
    LOADED
  );
};

const renderGame = async () => {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KnowEachOtherClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  tab("Game");
  await screen.findByRole("heading", { name: "Guess the teammate" }, LOADED);
};
const setUp = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Set up the game" }));
  });
  return screen.getByText(/^Set up: /);
};

/** Answer each question with the fact's owner until the runner ends. */
async function playThrough() {
  for (let i = 0; i < 10; i++) {
    const lock = await screen.findByRole("button", { name: "Lock in" }, LOADED);
    const shown = Object.keys(FACTS).find((t) => screen.queryAllByText(t).length > 0)!;
    const owner = FACTS[shown];
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`\\. ${owner}$`) }));
    await act(async () => {
      fireEvent.click(lock);
    });
    const next = await screen.findByRole("button", { name: /^(Next question|See your score)$/ });
    const last = next.textContent?.includes("See your score");
    await act(async () => {
      fireEvent.click(next);
    });
    if (last) return;
  }
}

beforeAll(async () => {
  await Promise.all([
    import("@/app/(tools)/know-each-other/manuals-tab"),
    import("@/app/(tools)/know-each-other/game-tab"),
    import("@/app/(tools)/know-each-other/fill-link"),
    import("@/app/(tools)/know-each-other/reply-import"),
    import("@/components/quiz/practice-runner"),
    import("@/components/collab/quiz-room/quiz-room-host"),
    import("@/components/collab/quiz-room/host-quiz-room"),
  ]);
});

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  host.mounts = 0;
  host.ends = 0;
  host.props = null;
  host.latest = null;
  host.phase = "reveal";
  host.question = 2;
  rooms.value = { available: true, reason: null };
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/know-each-other");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ knowProfiles: team(), teamMembers: [], workingAgreements: [] });
  useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("game facts", () => {
  it("keeps facts hidden until asked for, and refuses brackets", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [
        person("know_maya", "Maya", [fact("m1", "I once rowed across a lake at night.")]),
      ],
    });
    await renderGame();
    expect(screen.getByText("1 fact, hidden until you play")).toBeInTheDocument();
    expect(screen.queryByText("I once rowed across a lake at night.")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show facts for Maya" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("I once rowed across a lake at night.")).toBeInTheDocument();
    expect(screen.getByText(GUESS_FACT_LINE)).toBeInTheDocument();
    const add = screen.getByRole("textbox", { name: "Add to Maya's facts" });
    fireEvent.change(add, { target: { value: "My [secret] talent" } });
    fireEvent.keyDown(add, { key: "Enter" });
    expect(await screen.findByText("Take out the [brackets].")).toBeInTheDocument();
    expect(row("know_maya")?.facts).toHaveLength(1);
    fireEvent.change(add, { target: { value: "I keep bees." } });
    fireEvent.keyDown(add, { key: "Enter" });
    await waitFor(() => expect(row("know_maya")?.facts).toHaveLength(2));
    expect(logged(KNOW_EACH_OTHER_ACTIONS.ENTRIES_SAVED)).toEqual([
      { action: "entries_saved", payload: { part: "facts", count: 2 } },
    ]);
  });

  it("wraps Show facts for a long name, so a phone never scrolls sideways", async () => {
    const long = "Maria-Fernanda Gonzalez de la Fuente Rodriguez";
    useWorkspaceStore.setState({
      knowProfiles: [person("know_maya", long, [fact("m1", "I once rowed across a lake.")])],
    });
    await renderGame();
    const button = screen.getByRole("button", { name: `Show facts for ${long}` });
    expect(button).toHaveClass(
      "whitespace-normal",
      "[overflow-wrap:anywhere]",
      "max-w-full",
      "h-auto"
    );
    expect(button).not.toHaveClass("shrink-0");
  });

  it("asks for facts from 3 people before a game", async () => {
    useWorkspaceStore.setState({ knowProfiles: team().slice(0, 2) });
    await renderGame();
    expect(screen.getByRole("button", { name: "Set up the game" })).toBeDisabled();
    expect(screen.getByText("Add facts for at least 3 people first.")).toBeInTheDocument();
  });
});

describe("the set-up line", () => {
  it("says facts not in a game yet are picked first only where the deck picks", async () => {
    const played = (id: string, text: string): KnowFact => ({ id, text, playedAt: AT });
    useWorkspaceStore.setState({
      knowProfiles: [
        person("know_maya", "Maya", [
          played("m0", "I sang on a radio show once."),
          fact("m1", "I once rowed across a lake at night."),
        ]),
        ...team().slice(1),
      ],
    });
    await renderGame();
    // One fact each: Maya's fact not in a game yet is picked over her played one.
    const line = screen.getByText(/^3 people have facts: 3 not in a game yet, 1 played before\./);
    expect(line).toHaveTextContent(/\. Facts not in a game yet are picked first\.$/);
    // Every fact, all within one game: every fact plays, so nothing is picked first.
    fireEvent.click(screen.getByRole("radio", { name: "Every fact" }));
    expect(line).toHaveTextContent(/^3 people have facts: 3 not in a game yet, 1 played before\.$/);
    expect(screen.queryByText(/come first/)).toBeNull();
  });
});

describe("a game on this screen", () => {
  it("plays through the runner, cheers as it logs, and marks the facts played", async () => {
    await renderGame();
    expect(screen.getByText(/3 people have facts: 3 not in a game yet/)).toBeInTheDocument();
    expect(await setUp()).toHaveTextContent("Set up: 3 facts from 3 people.");
    expect(screen.getByText(KNOW_GAME_SCREEN_NOTE)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    });
    // Every fact on show is hidden while a game runs.
    expect(screen.getByRole("button", { name: "Show facts for Maya" })).toBeDisabled();
    await playThrough();
    const over = await screen.findByRole("heading", { name: "Game over" }, LOADED);
    await waitFor(() => expect(over).toHaveFocus());
    expect(screen.getByText("The room got 3 of 3 right.")).toBeInTheDocument();
    const at = logs.findIndex((l) => l.action === "game_played");
    expect(logs[at]).toEqual({
      action: "game_played",
      payload: { facts: 3, players: 3, right: 3 },
    });
    expect(logs[at + 1]).toEqual({
      action: "cheer",
      payload: { tool: "know-each-other", reason: "done", sound: true },
    });
    for (const id of ["know_maya", "know_omar", "know_lena"]) {
      expect(row(id)?.facts?.[0].playedAt).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Delete the facts we played" }));
    for (const id of ["know_maya", "know_omar", "know_lena"])
      expect(row(id)?.facts).toBeUndefined();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.FACTS_DELETED)).toEqual([
      { action: "facts_deleted", payload: { facts: 3 } },
    ]);
    // Nobody has facts now, so Set up is off: focus lands on why.
    expect(screen.getByRole("button", { name: "Set up the game" })).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByText("Add facts for at least 3 people first.")).toHaveFocus()
    );
    undoLast();
    for (const id of ["know_maya", "know_omar", "know_lena"])
      expect(row(id)?.facts).toHaveLength(1);
  });

  it("keeps the facts for another game, and asks before stopping one", async () => {
    await renderGame();
    await setUp();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    });
    await screen.findByRole("button", { name: "Lock in" }, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Stop the game" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop the game?" });
    expect(dialog).toHaveTextContent("The score so far is lost.");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Stop the game" }));
    });
    await waitFor(() => expect(screen.getByText(/^Set up: /)).toHaveFocus());
    expect(logged("game_played")).toEqual([]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    });
    await playThrough();
    await screen.findByRole("heading", { name: "Game over" }, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Keep the facts for another game" }));
    expect(row("know_maya")?.facts).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Set up the game" })).toBeInTheDocument();
  });

  it("plays the example's game, saving and logging nothing, never on phones", async () => {
    useWorkspaceStore.setState({ knowProfiles: [] });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <KnowEachOtherClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await loadExample();
    tab("Game");
    await screen.findByRole("heading", { name: "Guess the teammate" }, LOADED);
    expect(screen.getByText(/Try it with the example\./)).toBeInTheDocument();
    await setUp();
    expect(
      await screen.findByText(/The example's game plays on this screen only\./, undefined, LOADED)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on everyone's phones" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    });
    // Finished before the first answer: nothing was played.
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Finish now" }, LOADED));
    });
    expect(
      await screen.findByText("The game ended before any fact was played.", undefined, LOADED)
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Game over" })).toBeNull();
    // One answer, then Finish now.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    });
    await screen.findByRole("button", { name: "Lock in" }, LOADED);
    fireEvent.click(screen.getAllByRole("radio")[0]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Finish now" }, LOADED));
    });
    await screen.findByRole("heading", { name: "Game over" }, LOADED);
    expect(screen.getByText(/^The room got [01] of 1 right\.$/)).toBeInTheDocument();
    expect(
      screen.getByText("That was the example's game, so nothing was saved.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete the facts we played" })).toBeNull();
    expect((ws().knowProfiles ?? []).every((p) => (p.facts ?? []).every((f) => !f.playedAt))).toBe(
      true
    );
    expect(logs.filter((l) => l.action !== "cheer")).toEqual([]);
  });
});

describe("a deck set up earlier", () => {
  it("goes once a person it names is removed, so neither way can play it", async () => {
    // Ravi has no facts: only his name is on the deck.
    useWorkspaceStore.setState({ knowProfiles: [...team(), person("know_ravi", "Ravi")] });
    await renderGame();
    expect(await setUp()).toHaveTextContent("Set up: 3 facts from 3 people.");
    await screen.findByRole("button", { name: "Play on everyone's phones" }, LOADED);
    // A person added changes nothing the deck shows.
    act(() => ws().upsertKnowProfile(person("know_zoe", "Zoe")));
    expect(screen.getByRole("button", { name: "Play on this screen" })).toBeInTheDocument();

    act(() => ws().removeKnowProfile("know_ravi"));
    expect(await screen.findByText(KNOW_DECK_CHANGED)).toBeInTheDocument();
    expect(screen.queryByText(/^Set up: /)).toBeNull();
    expect(screen.queryByRole("button", { name: "Play on this screen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Play on everyone's phones" })).toBeNull();
    expect(screen.getByRole("button", { name: "Set up the game" })).toBeEnabled();

    // Set up again, then remove a fact's owner: two people with facts are left.
    await setUp();
    act(() => ws().removeKnowProfile("know_maya"));
    expect(await screen.findByText(KNOW_DECK_CHANGED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on this screen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Set up the game" })).toBeDisabled();
    expect(logs.filter((l) => l.action.startsWith("game_"))).toEqual([]);
  });

  it("goes once one of its facts is reworded or deleted, and never plays the old words", async () => {
    await renderGame();
    await setUp();
    act(() =>
      ws().upsertKnowProfile(
        person("know_omar", "Omar", [fact("o1", "I can whistle three notes at once.")])
      )
    );
    expect(await screen.findByText(KNOW_DECK_CHANGED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on this screen" })).toBeNull();
    // A new set-up deals the new words.
    await setUp();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play on this screen" }));
    });
    await screen.findByRole("button", { name: "Lock in" }, LOADED);
    expect(screen.queryByText("I can whistle two notes at once.")).toBeNull();

    // A deleted fact: the deck goes too (here once the game on this screen is stopped).
    fireEvent.click(screen.getByRole("button", { name: "Stop the game" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop the game?" });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Stop the game" }));
    });
    expect(screen.getByText(/^Set up: /)).toBeInTheDocument();
    act(() => ws().upsertKnowProfile(person("know_lena", "Lena")));
    expect(await screen.findByText(KNOW_DECK_CHANGED)).toBeInTheDocument();
    expect(screen.queryByText(/^Set up: /)).toBeNull();
  });

  it("goes when the example it was dealt from is cleared", async () => {
    useWorkspaceStore.setState({ knowProfiles: [] });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <KnowEachOtherClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await loadExample();
    tab("Game");
    await screen.findByRole("heading", { name: "Guess the teammate" }, LOADED);
    await setUp();
    expect(screen.getByRole("button", { name: "Play on this screen" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(await screen.findByText(KNOW_DECK_CHANGED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on this screen" })).toBeNull();
  });
});

describe("a game on everyone's phones", () => {
  const openRoom = async () => {
    await setUp();
    expect(
      await screen.findByText(`${KNOW_GAME_LIVE_NOTE} ${GUESS_FACT_LINE}`, undefined, LOADED)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play on everyone's phones" }));
    const dialog = await screen.findByRole("dialog", { name: /Start a live Know Each Other room/ });
    fireEvent.change(within(dialog).getByLabelText(/Your name/), { target: { value: "Pat" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
    });
    await screen.findByRole("button", { name: "Close the stand-in room" }, LOADED);
  };

  it("runs the room with no onSave, holds the deck's people, and logs what it reached", async () => {
    // Ravi has no facts, but his name is offered on every question.
    useWorkspaceStore.setState({ knowProfiles: [...team(), person("know_ravi", "Ravi")] });
    await renderGame();
    await openRoom();
    expect(host.props).not.toHaveProperty("onSave");
    expect((host.props?.game as QuizGame).questions[0].options).toContain("Ravi");
    // Everyone the questions name is held from Remove, here and for Amr.
    for (const id of ["know_maya", "know_omar", "know_lena", "know_ravi"]) {
      expect(inLiveGame(id)).toBe(true);
    }
    expect((host.props?.game as QuizGame).title).toBe("Guess the teammate");
    expect(screen.getByRole("tab", { name: "Game · live" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set up again" })).toBeDisabled();
    expect(screen.getByText("End the live round to change this.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on this screen" })).toBeNull();
    // Switching tabs keeps the room mounted.
    tab("User manuals");
    expect(screen.getByRole("button", { name: "Remove everyone" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Close the stand-in room", hidden: true })
    ).toBeTruthy();
    tab("Game · live");
    expect(host.mounts).toBe(1);
    // The tab reads the room's status (counts only) once a second.
    await act(() => new Promise((r) => setTimeout(r, 1100)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close the stand-in room" }));
    });
    expect(await screen.findByRole("heading", { name: "Game over" })).toBeInTheDocument();
    expect(screen.getByText("2 facts played.")).toBeInTheDocument();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.GAME_ROOM_CLOSED)).toEqual([
      { action: "game_room_closed", payload: { facts: 2, players: 3 } },
    ]);
    expect(logs.filter((l) => l.action === "cheer")).toEqual([]);
    const played = ["know_maya", "know_omar", "know_lena"].filter(
      (id) => row(id)?.facts?.[0].playedAt
    );
    expect(played).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Remove everyone" })).toBeEnabled();
    expect(inLiveGame("know_ravi")).toBe(false);
  });

  it("asks before Clear example takes the room away, and ends it for every phone", async () => {
    useWorkspaceStore.setState({ knowProfiles: [] });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <KnowEachOtherClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await loadExample();
    act(() => {
      for (const p of team()) ws().upsertKnowProfile(p);
    });
    tab("Game");
    await screen.findByRole("heading", { name: "Guess the teammate" }, LOADED);
    await openRoom();
    await act(() => new Promise((r) => setTimeout(r, 1100)));
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    const dialog = await screen.findByRole("dialog", { name: "End the game for everyone?" });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End the game" }));
    });
    await waitFor(() => expect(host.ends).toBe(1));
    await waitFor(() =>
      expect((ws().knowProfiles ?? []).map((p) => p.id).sort()).toEqual([
        "know_lena",
        "know_maya",
        "know_omar",
      ])
    );
    expect(await screen.findByRole("heading", { name: "Game over" })).toBeInTheDocument();
    expect(screen.getByText("2 facts played.")).toBeInTheDocument();
  });

  it("keeps an open room's deck, but blocks its Start once a sync changed what it shows", async () => {
    // The room stays in its lobby: no game has started.
    host.phase = "lobby";
    host.question = 0;
    await renderGame();
    await openRoom();
    expect(host.latest?.blockedReason).toBeNull();
    // A sync from another tab removes Maya (the page's Remove is held).
    act(() => ws().removeKnowProfile("know_maya"));
    await waitFor(() => expect(host.latest?.blockedReason).toBe(KNOW_DECK_CHANGED_LIVE));
    expect(host.mounts).toBe(1);
    expect(screen.queryByText(KNOW_DECK_CHANGED)).toBeNull();
    // Once the room closes before the game began, the deck goes.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close the stand-in room" }));
    });
    expect(await screen.findByText(KNOW_DECK_CHANGED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on this screen" })).toBeNull();
  });

  it("says when the room closed before any fact was played", async () => {
    host.phase = "lobby";
    host.question = 0;
    await renderGame();
    await openRoom();
    await act(() => new Promise((r) => setTimeout(r, 1100)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close the stand-in room" }));
    });
    expect(
      await screen.findByText("The room closed before any fact was played.")
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/^Set up: /)).toHaveFocus());
    expect(screen.queryByRole("heading", { name: "Game over" })).toBeNull();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.GAME_ROOM_CLOSED)).toEqual([
      { action: "game_room_closed", payload: { facts: 0, players: 3 } },
    ]);
    expect(row("know_maya")?.facts?.[0].playedAt).toBeUndefined();
  });

  it("lets the deck's people go and shows Game over once the room has ended, before Close", async () => {
    await renderGame();
    await openRoom();
    expect(inLiveGame("know_maya")).toBe(true);
    await act(() => new Promise((r) => setTimeout(r, 1100)));
    // The room ends (End room, idle, its limit); its ended panel would show until Close.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End the stand-in room" }));
    });
    expect(await screen.findByRole("heading", { name: "Game over" })).toBeInTheDocument();
    expect(screen.getByText("2 facts played.")).toBeInTheDocument();
    expect(inLiveGame("know_maya")).toBe(false);
    expect(screen.getByRole("button", { name: "Remove everyone" })).toBeEnabled();
    expect(screen.queryByRole("tab", { name: "Game · live" })).toBeNull();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.GAME_ROOM_CLOSED)).toEqual([
      { action: "game_room_closed", payload: { facts: 2, players: 3 } },
    ]);
  });

  it("says when the room ended before any fact was played", async () => {
    host.phase = "lobby";
    host.question = 0;
    await renderGame();
    await openRoom();
    await act(() => new Promise((r) => setTimeout(r, 1100)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End the stand-in room" }));
    });
    expect(
      await screen.findByText("The room ended before any fact was played.")
    ).toBeInTheDocument();
    expect(inLiveGame("know_maya")).toBe(false);
    expect(screen.getByRole("button", { name: "Set up again" })).toBeEnabled();
    expect(screen.queryByText("End the live round to change this.")).toBeNull();
    // Closing its ended panel afterwards says and logs nothing more.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close the stand-in room" }));
    });
    expect(logged(KNOW_EACH_OTHER_ACTIONS.GAME_ROOM_CLOSED)).toHaveLength(1);
    expect(screen.queryByText("The room closed before any fact was played.")).toBeNull();
  });

  it("shows the kit's reason when live rooms are off, and keeps the one-screen way", async () => {
    rooms.value = { available: false, reason: "flag-off" };
    await renderGame();
    await setUp();
    expect(
      await screen.findByText(
        "Live rooms are off on this site, so this can't run on people's phones.",
        undefined,
        LOADED
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play on everyone's phones" })).toBeNull();
    expect(screen.getByRole("button", { name: "Play on this screen" })).toBeInTheDocument();
  });
});
