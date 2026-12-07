import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank, QuizItem, QuizRun } from "@/lib/stores/workspace-types";
import type { QuizGame } from "@/lib/quiz/game";
import type { QuizRoundResult } from "@/lib/quiz/result";
import { liveQuiz, liveQuizStatus, registerLiveQuiz } from "@/lib/quiz/live";

/**
 * Quiz's Live quiz tab (P3.5b, chain b2), on the page, with the base's open
 * room stood in for (the real `QuizRoomHost` and its consent run; only its
 * frozen open room, host-quiz-room, is replaced): the game built from
 * playable questions only; "A live quiz needs at least 3 checked
 * questions."; the room kept mounted across tabs, its game held, and the
 * picker and one screen off while it's open; Save results storing counts
 * only with Undo, then "Practise the missed ones"; deleting the quiz a room
 * plays, and clearing the example it plays, asking first and ending the
 * room; an example quiz saving nothing; live rooms off, and one screen
 * still playing; team scores on one screen saving the team count and never
 * the names; Results practising what most of a team missed.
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
vi.mock("next/navigation", () => ({
  usePathname: () => "/quiz",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
const rooms = vi.hoisted(() => ({
  value: { available: true, reason: null } as { available: boolean; reason: string | null },
}));
vi.mock("@/lib/realtime/vote-room/use-vote-room", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/realtime/vote-room/use-vote-room")>()),
  useVoteRoomsAvailable: () => rooms.value,
}));
// How many built-in set loads fail next (0: they all load).
const setLoads = vi.hoisted(() => ({ fail: 0 }));
vi.mock("@/lib/quiz/banks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/quiz/banks")>();
  return {
    ...actual,
    loadBuiltInSet: (id: string | null | undefined) => {
      if (setLoads.fail > 0) {
        setLoads.fail--;
        return Promise.reject(new Error("offline"));
      }
      return actual.loadBuiltInSet(id);
    },
  };
});
// The real confirm dialog, with the words each render gives it (they show while it fades out).
const dialogWords = vi.hoisted(
  () => [] as { title: string; open: boolean; description: string; confirmLabel: string }[]
);
vi.mock("@/components/shared/confirm-dialog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/shared/confirm-dialog")>();
  const Real = actual.ConfirmDialog;
  return {
    ...actual,
    ConfirmDialog: (props: import("@/components/shared/confirm-dialog").ConfirmDialogProps) => {
      dialogWords.push({
        title: props.title,
        open: props.open,
        description: typeof props.description === "string" ? props.description : "",
        confirmLabel: props.confirmLabel,
      });
      return <Real {...props} />;
    },
  };
});
const host = vi.hoisted(() => ({
  mounts: 0,
  ends: 0,
  props: null as Record<string, unknown> | null,
  latest: null as Record<string, unknown> | null,
}));
// The open room (the quiz kit's, frozen) stood in for: StandInRoom, below.
vi.mock("@/components/collab/quiz-room/host-quiz-room", () => ({
  HostQuizRoom: (props: StandInProps) => <StandInRoom {...props} />,
}));

import { QuizClient } from "@/app/(tools)/quiz/quiz-client";
import { EXAMPLE_QUIZ_ID } from "@/app/(tools)/quiz/example";
import {
  LIVE_PICKER_CLOSE_REASON,
  LIVE_PICKER_REASON,
  LIVE_WAY_NAMES,
  SCREEN_WHILE_LIVE,
  SET_LOAD_FAILED,
} from "@/app/(tools)/quiz/live-tab";
import { RUN_MODES } from "@/components/collab/run-modes";
import type { SaveQuizResult } from "@/components/collab/quiz-room/quiz-room-host";
import { useSaveQuizResult } from "@/components/collab/quiz-room/save-quiz-result";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { builtInQuestionsFor } from "@/lib/quiz-tool/refs";
import { LIVE_TOO_FEW, ONLY_POLLS_PLAYED, TEAMS_SAME_NAME } from "@/lib/quiz-tool/team-runs";
import {
  QUIZ_LIVE_NAMES_LINE,
  QUIZ_SAVED_LINE,
  QUIZ_SCREEN_TEAMS_LINE,
} from "@/lib/site/learning-disclosure";

interface StandInProps {
  tool: string;
  game: QuizGame | null;
  onSave?: SaveQuizResult;
  endRoomRef?: { current: (() => Promise<void>) | null };
  onUnsavedChange: (unsaved: boolean) => void;
  onEndedChange?: (ended: boolean) => void;
  onClosed: () => void;
}

const RUN_ID = "run-1";

/** What the real room's `next` answers after a finished game whose results aren't saved. */
const NEXT_UNSAVED =
  "This game's results aren't saved yet. Save them on the page, or start another game there.";

/**
 * The open room, its game finished: it records what it was given,
 * registers its live quiz while open (and, as the real one, its `next`
 * starts the game again unless results are unsaved, which they can be only
 * with `onSave`), saves through the kit's real save hook (its Undo toast
 * included) a game every player answered, the first question missed by 3
 * of 4, or a game ended after its first question, and ends through the
 * page's endRoomRef as the real one does (the results stay until the host
 * closes it).
 */
function StandInRoom(props: StandInProps) {
  const { save, isSaved } = useSaveQuizResult(props.onSave);
  const [closed, setClosed] = useState(false);
  const unsaved = Boolean(props.onSave) && !isSaved(RUN_ID);
  const unsavedNow = useRef(unsaved);
  unsavedNow.current = unsaved;
  useEffect(() => {
    host.mounts++;
    host.props = props as unknown as Record<string, unknown>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    host.latest = props as unknown as Record<string, unknown>;
  });
  useEffect(() => {
    if (closed) return;
    return registerLiveQuiz({
      kind: props.tool,
      status: () =>
        liveQuizStatus({
          title: props.game?.title,
          phase: "done",
          question: props.game?.questions.length ?? 0,
          of: props.game?.questions.length ?? 0,
          answered: 0,
          people: 5,
          secondsLeft: null,
          board: "end",
          unsaved: unsavedNow.current,
        }),
      next: () => (unsavedNow.current ? NEXT_UNSAVED : null),
      reveal: () => null,
      openBoard: () => null,
      closeQuestion: () => null,
      addSeconds: () => null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed]);
  useEffect(() => {
    const ref = props.endRoomRef;
    if (!ref) return;
    ref.current = async () => {
      host.ends++;
      setClosed(true);
    };
    return () => {
      ref.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    props.onUnsavedChange(unsaved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsaved]);
  // As the real one: whether its ended panel shows, now and when that changes.
  useEffect(() => {
    props.onEndedChange?.(closed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed]);
  const result = (reached = Infinity): QuizRoundResult => ({
    gameId: props.game!.id,
    tool: "quiz",
    title: props.game!.title,
    closedAt: AT,
    players: 4,
    questions: props.game!.questions.slice(0, reached).map((q, i) => ({
      prompt: q.prompt,
      kind: q.kind,
      options: [...q.options],
      answer: [...q.answer],
      answered: 4,
      right: q.kind === "poll" ? 0 : i === 0 ? 1 : 3,
      counts: null,
    })),
  });
  return (
    <div>
      <p>{closed ? "The stand-in room has ended." : "The stand-in room is open."}</p>
      <button type="button" onClick={() => save(RUN_ID, result())}>
        Save the stand-in results
      </button>
      <button type="button" onClick={() => save(RUN_ID, result(1))}>
        Save the stand-in results after one question
      </button>
      <button type="button" onClick={props.onClosed}>
        Close the stand-in room
      </button>
    </div>
  );
}

const AT = "2026-11-30T15:00:00.000Z";
const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const ws = () => useWorkspaceStore.getState();
const banks = () => ws().quizBanks ?? [];
const runs = () => ws().quizRuns ?? [];

const q = (id: string, over: Partial<QuizItem> = {}): QuizItem => ({
  id,
  kind: "single",
  prompt: `Question ${id}?`,
  options: [`Right ${id}`, `Wrong ${id}`],
  answer: [0],
  source: "typed",
  ...over,
});
const quiz = (over: Partial<QuizBank> & Pick<QuizBank, "id">): QuizBank => ({
  toolId: "quiz",
  title: "Team quiz",
  questions: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const r1 = q("qq_r1", { tags: ["Roles"] });
const r2 = q("qq_r2", { tags: ["Events"] });
const r3 = q("qq_r3");
const draft = q("qq_draft", { checked: false, source: "ai" });
const poll = q("qq_poll", { kind: "poll", answer: [], prompt: "Which snack?" });
const READY = quiz({ id: "quiz_a", questions: [r1, r2, draft, poll, r3] });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <QuizClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
}
const panel = (name: string) => screen.getByRole("tabpanel", { name });
const live = () => panel("Live quiz");
const logged = (action: string) => logs.filter((l) => l.action === action);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The Undo of the newest toast with this label. */
function undo(label: string) {
  const call = [...toastSpy.mock.calls].reverse().find((c) => c[0] === label);
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${label}"`);
  act(() => opts.action!.onClick());
}

/** Open the Live quiz tab, with these quizzes, on this source. */
async function openLive(source?: string) {
  renderPage();
  tab("Live quiz");
  // The tab loads on first use.
  const picker = await within(live()).findByLabelText("Questions from", undefined, LOADED);
  if (source) fireEvent.change(picker, { target: { value: source } });
}

/** "Run a live quiz", the consent, then the stood-in open room. */
async function startRoom() {
  const start = await within(live()).findByRole("button", { name: "Run a live quiz" }, LOADED);
  fireEvent.click(start);
  const dialog = await screen.findByRole("dialog", { name: /Start a live Quiz room/ });
  fireEvent.change(within(dialog).getByLabelText(/Your name/), { target: { value: "Pat" } });
  fireEvent.click(within(dialog).getByRole("checkbox"));
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
  });
  await screen.findByRole("button", { name: "Close the stand-in room" }, LOADED);
}

/** Answer the question showing: right when `right(q)`. */
async function answer(questions: QuizItem[], right: (x: QuizItem) => boolean) {
  const shown = await waitFor(() => {
    const found = questions.find((x) => screen.queryByRole("heading", { name: x.prompt }));
    if (!found) throw new Error("no question showing");
    return found;
  }, LOADED);
  const target = right(shown)
    ? shown.options[shown.answer[0]]
    : shown.options.find((_, j) => j !== shown.answer[0])!;
  await click(screen.getByRole("radio", { name: new RegExp(`${escape(target)}$`) }));
  await click(screen.getByRole("button", { name: "Lock in" }));
  return shown;
}
const next = () => click(screen.getByRole("button", { name: /^(Next question|See your score)$/ }));
/** The built-in set a quiz's copies name has loaded (the page asked for it first). */
async function copiesLoaded() {
  await act(async () => {
    await builtInQuestionsFor(["scrum-guide-01"]);
  });
}

beforeAll(async () => {
  await Promise.all([
    import("@/app/(tools)/quiz/live-tab"),
    import("@/app/(tools)/quiz/screen-run"),
    import("@/app/(tools)/quiz/practice-run"),
    import("@/components/quiz/practice-runner"),
    import("@/components/collab/quiz-room/quiz-room-host"),
    import("@/components/collab/quiz-room/host-quiz-room"),
  ]);
});

beforeEach(() => {
  useWorkspaceStore.setState({ quizBanks: [READY], quizRuns: [] });
  logs.length = 0;
  dialogWords.length = 0;
  toastSpy.mockClear();
  host.mounts = 0;
  host.ends = 0;
  host.props = null;
  host.latest = null;
  setLoads.fail = 0;
  rooms.value = { available: true, reason: null };
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/quiz");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the live quiz", () => {
  it("names its two ways as the room kits do, and says what a live quiz shows", async () => {
    await openLive();
    expect(LIVE_WAY_NAMES).toEqual(RUN_MODES);
    expect(within(live()).getByRole("heading", { name: RUN_MODES.ownDevice })).toBeInTheDocument();
    expect(within(live()).getByRole("heading", { name: RUN_MODES.oneScreen })).toBeInTheDocument();
    expect(screen.getByText(QUIZ_SAVED_LINE.visitor)).toBeInTheDocument();
    expect(screen.getByText(QUIZ_LIVE_NAMES_LINE)).toBeInTheDocument();
  });

  it("builds the game from ready questions only, polls included, in the quiz's own order", async () => {
    await openLive("quiz_a");
    await startRoom();
    const game = host.props?.game as QuizGame;
    expect(game.questions.map((x) => x.id)).toEqual(["qq_r1", "qq_r2", "qq_poll", "qq_r3"]);
    expect(host.props?.tool).toBe("quiz");
    expect(typeof host.props?.onSave).toBe("function");
    expect(logged(QUIZ_ACTIONS.LIVE_STARTED).map((l) => l.payload)).toEqual([
      { quizId: "quiz_a", questions: 4 },
    ]);
  });

  it("keeps focus on the picker when a set that didn't load is loaded again", async () => {
    setLoads.fail = 1;
    await openLive();
    const again = await within(live()).findByRole("button", { name: "Load the set again" }, LOADED);
    expect(within(live()).getAllByText(SET_LOAD_FAILED).length).toBeGreaterThan(0);
    again.focus();
    await click(again);
    expect(within(live()).queryByRole("button", { name: "Load the set again" })).toBeNull();
    expect(within(live()).getByLabelText("Questions from")).toHaveFocus();
    expect(
      await within(live()).findByRole("button", { name: "Run a live quiz" }, LOADED)
    ).toBeInTheDocument();
  });

  it("needs at least 3 checked questions", async () => {
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_b", questions: [r1, r2, draft] })] });
    await openLive("quiz_b");
    expect(within(live()).getByText(LIVE_TOO_FEW)).toBeInTheDocument();
    expect(within(live()).queryByRole("button", { name: "Run a live quiz" })).toBeNull();
    expect(within(live()).getByText("2 of 3 questions are ready.")).toBeInTheDocument();
  });

  it("keeps the room across tabs, holds its game, and turns the picker and one screen off", async () => {
    await openLive("quiz_a");
    await startRoom();
    const held = host.props?.game as QuizGame;
    tab("Results");
    tab("Live quiz");
    expect(host.mounts).toBe(1);
    // An edit (here, or by Amr or a sync) waits for the next room.
    act(() => {
      ws().upsertQuizBank({ ...READY, questions: [...READY.questions, q("qq_new")] });
    });
    expect(host.latest?.game).toBe(held);
    const picker = within(live()).getByLabelText("Questions from") as HTMLSelectElement;
    expect(picker).toBeDisabled();
    expect(picker.value).toBe("quiz_a");
    expect(within(live()).getByText(LIVE_PICKER_REASON)).toBeInTheDocument();
    expect(within(live()).getByRole("button", { name: "Play on one screen" })).toBeDisabled();
    expect(within(live()).getByText(SCREEN_WHILE_LIVE)).toBeInTheDocument();
    // Ended (or refused), only the room's Close is left: the line still holds.
    expect(SCREEN_WHILE_LIVE).toBe("Play on one screen once the live quiz above is closed.");
    await act(async () => {
      await (host.latest?.endRoomRef as { current: () => Promise<void> }).current();
    });
    expect(screen.getByText("The stand-in room has ended.")).toBeInTheDocument();
    expect(within(live()).getByRole("button", { name: "Play on one screen" })).toBeDisabled();
    expect(within(live()).getByText(SCREEN_WHILE_LIVE)).toBeInTheDocument();
    // Closed, the picker and one screen come back.
    await click(screen.getByRole("button", { name: "Close the stand-in room" }));
    expect(within(live()).getByLabelText("Questions from")).not.toBeDisabled();
    expect(within(live()).getByRole("button", { name: "Play on one screen" })).not.toBeDisabled();
    expect(within(live()).queryByText(SCREEN_WHILE_LIVE)).toBeNull();
  });

  it("says only Close is left once the room has ended, never to end it again", async () => {
    await openLive("quiz_a");
    await startRoom();
    expect(within(live()).getByText(LIVE_PICKER_REASON)).toBeInTheDocument();
    await act(async () => {
      await (host.latest?.endRoomRef as { current: () => Promise<void> }).current();
    });
    expect(screen.getByText("The stand-in room has ended.")).toBeInTheDocument();
    // Its ended panel still saves the game it held, so the picker holds it until Close.
    const picker = within(live()).getByLabelText("Questions from") as HTMLSelectElement;
    expect(picker).toBeDisabled();
    expect(picker.value).toBe("quiz_a");
    expect(within(live()).getByText(LIVE_PICKER_CLOSE_REASON)).toBeInTheDocument();
    expect(within(live()).queryByText(LIVE_PICKER_REASON)).toBeNull();
    await click(screen.getByRole("button", { name: "Close the stand-in room" }));
    expect(within(live()).getByLabelText("Questions from")).not.toBeDisabled();
    expect(within(live()).queryByText(LIVE_PICKER_CLOSE_REASON)).toBeNull();
  });

  it("saves counts only, with Undo, then practises what most of the team missed", async () => {
    await openLive("quiz_a");
    await startRoom();
    await click(screen.getByRole("button", { name: "Save the stand-in results" }));
    expect(runs()).toHaveLength(1);
    const run = runs()[0] as QuizRun;
    expect(run).toMatchObject({ mode: "live", players: 4, source: { quizId: "quiz_a" } });
    expect(run.questions).toEqual([
      { prompt: r1.prompt, topic: "Roles", answered: 4, right: 1 },
      { prompt: r2.prompt, topic: "Events", answered: 4, right: 3 },
      { prompt: r3.prompt, answered: 4, right: 3 },
    ]);
    // No options, picks, poll or names.
    expect(JSON.stringify(run)).not.toMatch(/Right qq|Wrong qq|Which snack|Pat/);
    expect(logged(QUIZ_ACTIONS.RESULTS_SAVED).map((l) => l.payload)).toEqual([
      { runId: run.id, players: 4, questions: 3 },
    ]);
    undo("Saved the results");
    expect(runs()).toEqual([]);
    expect(within(live()).queryByRole("button", { name: "Practise the missed ones" })).toBeNull();

    await click(screen.getByRole("button", { name: "Save the stand-in results" }));
    expect(runs()).toHaveLength(1);
    expect(
      within(live()).getByText("Most of the team missed 1 question in the saved game.")
    ).toBeInTheDocument();
    await click(within(live()).getByRole("button", { name: "Practise the missed ones" }));
    expect(screen.getByRole("tab", { name: "Practise" })).toHaveAttribute("data-state", "active");
    expect(await screen.findByText("Question 1 of 1", undefined, LOADED)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: r1.prompt })).toBeInTheDocument();
    // The room is still there.
    expect(host.mounts).toBe(1);
  });

  it("keeps the Guide part of a built-in question's copy in a live run, as practice does", async () => {
    const copy = q("qq_copy", { ref: "scrum-guide-01", source: "bank" });
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_e", title: "Copies", questions: [copy, r1, r2] })],
    });
    await openLive("quiz_e");
    await copiesLoaded();
    await startRoom();
    await click(screen.getByRole("button", { name: "Save the stand-in results" }));
    expect(runs()[0].questions.map((x) => [x.prompt, x.guideRef])).toEqual([
      [copy.prompt, "definition"],
      [r1.prompt, undefined],
      [r2.prompt, undefined],
    ]);
  });

  it("offers no Save results for a game of polls only: never unsaved, and Amr can start it again", async () => {
    const polls = [1, 2, 3].map((n) =>
      q(`qq_poll${n}`, { kind: "poll", answer: [], prompt: `Poll ${n}?` })
    );
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_p", title: "Polls", questions: polls })],
    });
    await openLive("quiz_p");
    await startRoom();
    expect((host.props?.game as QuizGame).questions).toHaveLength(3);
    // Without onSave the room shows no Save results, and its results are never unsaved.
    expect(host.props?.onSave).toBeUndefined();
    expect(liveQuiz()!.status().unsaved).toBe(false);
    expect(liveQuiz()!.next()).toBeNull();
    // Deleting the quiz asks only about the room, not about results.
    tab("My quizzes");
    await click(screen.getByRole("button", { name: "Delete quiz" }));
    const dialog = screen.getByRole("dialog", { name: "End the live quiz?" });
    expect(dialog).not.toHaveTextContent("aren't saved yet");
  });

  it("saves a game ended after a poll, its graded questions marked skipped", async () => {
    const first = q("qq_poll0", { kind: "poll", answer: [], prompt: "Poll first?" });
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_m", title: "Mixed", questions: [first, r1, r2] })],
    });
    await openLive("quiz_m");
    await startRoom();
    expect(typeof host.props?.onSave).toBe("function");
    // A graded game ended unsaved: Amr's next waits for the save, as the room says.
    expect(liveQuiz()!.next()).toBe(NEXT_UNSAVED);
    await click(
      screen.getByRole("button", { name: "Save the stand-in results after one question" })
    );
    expect(screen.queryByText(ONLY_POLLS_PLAYED)).toBeNull();
    const run = runs()[0] as QuizRun;
    expect(run.questions).toEqual([
      { prompt: r1.prompt, topic: "Roles", answered: 0, right: 0, skipped: true },
      { prompt: r2.prompt, topic: "Events", answered: 0, right: 0, skipped: true },
    ]);
    expect(logged(QUIZ_ACTIONS.RESULTS_SAVED).map((l) => l.payload)).toEqual([
      { runId: run.id, players: 4, questions: 0 },
    ]);
    expect(liveQuiz()!.next()).toBeNull();
  });

  it("stops naming the saved game once its run has gone from Results", async () => {
    await openLive("quiz_a");
    await startRoom();
    await click(screen.getByRole("button", { name: "Save the stand-in results" }));
    const run = runs()[0] as QuizRun;
    const line = "Most of the team missed 1 question in the saved game.";
    expect(within(live()).getByText(line)).toBeInTheDocument();
    // Deleted in Results (or by Amr, or a sync): nothing left to point at.
    act(() => ws().removeQuizRun(run.id));
    expect(within(live()).queryByText(line)).toBeNull();
    expect(within(live()).queryByRole("button", { name: "Practise the missed ones" })).toBeNull();
    // Back again (Results' Undo), and so is the line.
    act(() => ws().upsertQuizRun(run));
    expect(within(live()).getByText(line)).toBeInTheDocument();
  });

  it("asks before deleting the quiz a room plays, then ends the room and deletes it", async () => {
    await openLive("quiz_a");
    await startRoom();
    tab("My quizzes");
    await click(screen.getByRole("button", { name: "Delete quiz" }));
    let dialog = screen.getByRole("dialog", { name: "End the live quiz?" });
    expect(dialog).toHaveTextContent(
      "The live quiz on “Team quiz” is still open. Deleting the quiz ends it for everyone in it. Its results aren't saved yet"
    );
    await click(within(dialog).getByRole("button", { name: "Keep the room" }));
    expect(banks()).toHaveLength(1);
    expect(host.ends).toBe(0);
    // Closing, it fades out with the words it had, never the example's.
    const ending = () => dialogWords.filter((w) => w.title === "End the live quiz?");
    const fading = ending().filter((w, i, all) => !w.open && all.slice(0, i).some((x) => x.open));
    expect(fading.length).toBeGreaterThan(0);
    for (const w of fading) {
      expect(w.confirmLabel).toBe("End it and delete");
      expect(w.description).toMatch(/Deleting the quiz ends it/);
    }

    await click(screen.getByRole("button", { name: "Delete quiz" }));
    dialog = screen.getByRole("dialog", { name: "End the live quiz?" });
    await click(within(dialog).getByRole("button", { name: "End it and delete" }));
    await waitFor(() => expect(banks()).toEqual([]));
    expect(host.ends).toBe(1);
    expect(ending().every((w) => w.open || w.confirmLabel !== "End it and clear")).toBe(true);
    expect(logged(QUIZ_ACTIONS.QUIZ_REMOVED)).toHaveLength(1);
    // The ended room keeps its results on the Live quiz tab.
    tab("Live quiz");
    expect(screen.getByText("The stand-in room has ended.")).toBeInTheDocument();
  });

  it("deletes a quiz no room plays without asking", async () => {
    useWorkspaceStore.setState({
      quizBanks: [READY, quiz({ id: "quiz_c", title: "Other", questions: [r1, r2, r3] })],
    });
    await openLive("quiz_a");
    await startRoom();
    tab("My quizzes");
    await click(screen.getByRole("button", { name: /Other/ }));
    await click(screen.getByRole("button", { name: "Delete quiz" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(banks().map((b) => b.id)).toEqual(["quiz_a"]);
  });

  it("plays an example quiz live, saving nothing, and asks before clearing the example", async () => {
    useWorkspaceStore.setState({ quizBanks: [] });
    renderPage();
    tab("My quizzes");
    await click(screen.getByRole("button", { name: "Load an example" }));
    tab("Live quiz");
    fireEvent.change(await within(live()).findByLabelText("Questions from", undefined, LOADED), {
      target: { value: EXAMPLE_QUIZ_ID },
    });
    expect(
      within(live()).getByText("Example quizzes aren't saved to Results.")
    ).toBeInTheDocument();
    await startRoom();
    expect(host.props?.onSave).toBeUndefined();
    expect(logged(QUIZ_ACTIONS.LIVE_STARTED)).toHaveLength(0);

    await click(screen.getByRole("button", { name: "Clear example" }));
    const dialog = screen.getByRole("dialog", { name: "End the live quiz?" });
    expect(dialog).toHaveTextContent("Clearing the example ends it for everyone in it.");
    expect(dialog).not.toHaveTextContent("aren't saved yet");
    await click(within(dialog).getByRole("button", { name: "End it and clear" }));
    await waitFor(() => expect(banks()).toEqual([]));
    expect(host.ends).toBe(1);
  });
});

describe("one screen", () => {
  const two = quiz({ id: "quiz_d", title: "Two", questions: [r1, r2] });

  it("says why when live rooms are off, and plays on one screen instead, saving the run", async () => {
    rooms.value = { available: false, reason: "flag-off" };
    await openLive("quiz_a");
    expect(
      await within(live()).findByText(
        "Live rooms are off on this site, so this can't run on people's phones.",
        undefined,
        LOADED
      )
    ).toBeInTheDocument();
    await click(within(live()).getByRole("button", { name: "Play on one screen" }));
    // Polls play only live, and drafts never.
    expect(await screen.findByText("Question 1 of 3", undefined, LOADED)).toBeInTheDocument();
    for (let i = 0; i < 3; i++) {
      await answer([r1, r2, r3], (x) => x.id === r1.id);
      await next();
    }
    expect(await screen.findByRole("heading", { name: "1 of 3 right" })).toHaveFocus();
    expect(screen.getByText("Saved to Results.")).toBeInTheDocument();
    const run = runs()[0];
    expect(run).toMatchObject({ mode: "screen", source: { quizId: "quiz_a" } });
    expect(run.players).toBeUndefined();
    expect(run.questions.map((x) => [x.prompt, x.topic, x.answered, x.right])).toEqual([
      [r1.prompt, "Roles", 1, 1],
      [r2.prompt, "Events", 1, 0],
      [r3.prompt, undefined, 1, 0],
    ]);
    expect(logged(QUIZ_ACTIONS.SCREEN_FINISHED).map((l) => l.payload)).toEqual([
      { runId: run.id, teams: 0, questions: 3 },
    ]);
    await click(screen.getByRole("button", { name: "Done" }));
    expect(within(live()).getByRole("button", { name: "Play on one screen" })).toHaveFocus();
  });

  it("keeps team scores, with the board between questions, and saves the team count, never the names", async () => {
    useWorkspaceStore.setState({ quizBanks: [two] });
    await openLive("quiz_d");
    fireEvent.click(within(live()).getByRole("switch", { name: "Keep team scores" }));
    expect(within(live()).getByText(QUIZ_SCREEN_TEAMS_LINE)).toBeInTheDocument();
    fireEvent.change(within(live()).getByLabelText("Name of team 1"), {
      target: { value: "Owls" },
    });
    fireEvent.change(within(live()).getByLabelText("Name of team 2"), {
      target: { value: "Foxes" },
    });
    await click(within(live()).getByRole("button", { name: "Add a team" }));
    expect(within(live()).getByLabelText("Name of team 3")).toHaveFocus();
    await click(within(live()).getByRole("button", { name: "Remove team 3" }));
    expect(within(live()).getByLabelText("Name of team 2")).toHaveFocus();
    expect(within(live()).queryByLabelText("Name of team 3")).toBeNull();

    await click(within(live()).getByRole("button", { name: "Play on one screen" }));
    await answer([r1, r2], () => true);
    const group = await screen.findByRole("group", { name: "Which teams got it right?" });
    const owls = within(group).getByRole("button", { name: "Owls" });
    expect(owls).toHaveAttribute("aria-pressed", "false");
    await click(owls);
    expect(within(group).getByRole("button", { name: "Owls" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // The board counts on the runner's scale: a right answer is 1,000 points in both.
    expect(screen.getByText("Right. Plus 1,000 points.")).toBeInTheDocument();
    expect(screen.getByText("1,000 points for each team marked.")).toBeInTheDocument();
    const board = screen.getByRole("table", { name: "Scores so far" });
    expect(within(board).getAllByRole("row")[1]).toHaveTextContent("Owls11,000");
    await next();
    await answer([r1, r2], () => true);
    const group2 = await screen.findByRole("group", { name: "Which teams got it right?" });
    await click(within(group2).getByRole("button", { name: "Owls" }));
    await click(within(group2).getByRole("button", { name: "Foxes" }));
    await next();
    expect(await screen.findByRole("heading", { name: "Final scores" })).toHaveFocus();
    expect(screen.getByText("Owls won with 2,000 points.")).toBeInTheDocument();
    const run = runs()[0];
    expect(run).toMatchObject({ mode: "screen", players: 2 });
    expect(run.questions.map((x) => [x.answered, x.right]).sort()).toEqual([
      [2, 1],
      [2, 2],
    ]);
    expect(JSON.stringify(runs())).not.toMatch(/Owls|Foxes/);
    expect(logged(QUIZ_ACTIONS.SCREEN_FINISHED)[0].payload).toEqual({
      runId: run.id,
      teams: 2,
      questions: 2,
    });
  });

  it("asks for a name of its own for each team", async () => {
    useWorkspaceStore.setState({ quizBanks: [two] });
    await openLive("quiz_d");
    fireEvent.click(within(live()).getByRole("switch", { name: "Keep team scores" }));
    fireEvent.change(within(live()).getByLabelText("Name of team 2"), {
      target: { value: " team 1 " },
    });
    await click(within(live()).getByRole("button", { name: "Play on one screen" }));
    expect(within(live()).getByRole("alert")).toHaveTextContent(TEAMS_SAME_NAME);
    expect(screen.queryByText(/Question 1 of/)).toBeNull();
  });

  it("links a copy of a built-in question to where to read more, and keeps its Guide part", async () => {
    const copy = q("qq_copy", { ref: "scrum-guide-01", source: "bank" });
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_e", title: "Copies", questions: [copy, r1] })],
    });
    await openLive("quiz_e");
    await copiesLoaded();
    await click(within(live()).getByRole("button", { name: "Play on one screen" }));
    const shown = await answer([copy, r1], () => true);
    const link = screen.queryByRole("link", { name: /^Read it in the Scrum Guide/ });
    if (shown.id === copy.id) {
      expect(link).toHaveTextContent("Read it in the Scrum Guide: Scrum Definition");
    } else expect(link).toBeNull();
    await next();
    const second = await answer([copy, r1], () => true);
    expect(second.id).not.toBe(shown.id);
    const link2 = screen.queryByRole("link", { name: /^Read it in the Scrum Guide/ });
    if (second.id === copy.id) expect(link2).toBeInTheDocument();
    else expect(link2).toBeNull();
    await next();
    await screen.findByRole("heading", { name: "2 of 2 right" }, LOADED);
    const saved = runs()[0].questions.find((x) => x.prompt === copy.prompt);
    expect(saved).toMatchObject({ guideRef: "definition", answered: 1, right: 1 });
  });

  it("gives a team added after a removal a name of its own, so the game starts", async () => {
    useWorkspaceStore.setState({ quizBanks: [two] });
    await openLive("quiz_d");
    fireEvent.click(within(live()).getByRole("switch", { name: "Keep team scores" }));
    await click(within(live()).getByRole("button", { name: "Add a team" }));
    expect(within(live()).getByLabelText("Name of team 3")).toHaveValue("Team 3");
    await click(within(live()).getByRole("button", { name: "Remove team 1" }));
    await click(within(live()).getByRole("button", { name: "Add a team" }));
    const names = [1, 2, 3].map(
      (n) => (within(live()).getByLabelText(`Name of team ${n}`) as HTMLInputElement).value
    );
    expect(names).toEqual(["Team 2", "Team 3", "Team 1"]);
    await click(within(live()).getByRole("button", { name: "Play on one screen" }));
    expect(within(live()).queryByRole("alert")).toBeNull();
    expect(await screen.findByText("Question 1 of 2", undefined, LOADED)).toBeInTheDocument();
  });

  it("keeps a game on one screen when you switch tabs, and saves nothing on an example quiz", async () => {
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: EXAMPLE_QUIZ_ID, questions: [r1] })] });
    await openLive(EXAMPLE_QUIZ_ID);
    await click(within(live()).getByRole("button", { name: "Play on one screen" }));
    expect(await screen.findByText("Question 1 of 1", undefined, LOADED)).toBeInTheDocument();
    tab("Results");
    tab("Live quiz");
    expect(screen.getByText("Question 1 of 1")).toBeInTheDocument();
    await answer([r1], () => true);
    await next();
    expect(await screen.findByText("Example quizzes aren't saved to Results.")).toBeInTheDocument();
    expect(runs()).toEqual([]);
    expect(logged(QUIZ_ACTIONS.SCREEN_FINISHED)).toHaveLength(0);
  });
});

describe("results of a team game", () => {
  it("practises the questions most of the team missed", async () => {
    const run: QuizRun = {
      id: "qrun_team0001",
      source: { quizId: "quiz_a" },
      title: "Team quiz",
      mode: "live",
      day: "2026-11-30",
      finishedAt: AT,
      players: 4,
      questions: [
        { prompt: r1.prompt, answered: 4, right: 1 },
        { prompt: r2.prompt, answered: 4, right: 4 },
      ],
      createdAt: AT,
      updatedAt: AT,
    };
    useWorkspaceStore.setState({ quizRuns: [run] });
    renderPage();
    tab("Results");
    fireEvent.click(screen.getByText("Team quiz", { selector: "summary span" }));
    await click(
      screen.getByRole("button", {
        name: "Practise the missed ones from result 1: Team quiz, 30 Nov 2026",
      })
    );
    expect(await screen.findByText("Question 1 of 1", undefined, LOADED)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: r1.prompt })).toBeInTheDocument();
  });

  it("says so when the questions missed have since been reworded", async () => {
    useWorkspaceStore.setState({
      quizRuns: [
        {
          id: "qrun_team0003",
          source: { quizId: "quiz_a" },
          title: "Team quiz",
          mode: "screen",
          day: "2026-11-30",
          finishedAt: AT,
          players: 3,
          questions: [{ prompt: "A question that was reworded?", answered: 3, right: 0 }],
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    });
    renderPage();
    tab("Results");
    fireEvent.click(screen.getByText("Team quiz", { selector: "summary span" }));
    await click(screen.getByRole("button", { name: /^Practise the missed ones from result 1/ }));
    expect(
      await screen.findByText("Those questions can't be played here any more.", undefined, LOADED)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start practice" })).toHaveFocus();
  });

  it("offers nothing to practise once the quiz has gone", () => {
    useWorkspaceStore.setState({
      quizBanks: [],
      quizRuns: [
        {
          id: "qrun_team0002",
          source: { quizId: "quiz_gone" },
          title: "Gone quiz",
          mode: "screen",
          day: "2026-11-30",
          finishedAt: AT,
          players: 3,
          questions: [{ prompt: "a", answered: 3, right: 0 }],
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    });
    renderPage();
    tab("Results");
    expect(screen.queryByRole("button", { name: /Practise the missed ones/ })).toBeNull();
  });
});
