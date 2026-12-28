import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { QuizRoom, QuizScreen } from "@/lib/realtime/quiz-room/use-quiz-room";
import type { QuizBoardRow, QuizQuestionWire } from "@/lib/realtime/quiz-room/protocol";
import type { QuizRoundResult } from "@/lib/quiz/result";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import { single, truefalse } from "../quiz/fixtures";

/**
 * The host's quiz-room views with the room hook stood in for, so every
 * phase can be drawn as it is: the choices before Start (the speed switch
 * off without a time limit), the controls of each phase with unique names,
 * who answered ticked on the host's screen only, the board as its mode
 * allows, Save results once, the announcements once, the big screen, and
 * no room-extras timer controls anywhere.
 */

const announce = vi.hoisted(() => vi.fn());
vi.mock("@/components/a11y/live-announcer", () => ({
  useAnnounce: () => announce,
  LiveAnnouncerProvider: ({ children }: { children: ReactNode }) => children,
}));
const extrasCalls = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/realtime/use-room-extras", () => ({
  useRoomExtras: (...args: unknown[]) => {
    extrasCalls.push(args);
    return {
      timer: null,
      setTimer: () => {},
      canSetTimer: true,
      reactions: [],
      react: () => true,
      live: true,
      role: "host",
    };
  },
}));
const roomMock = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/realtime/quiz-room/use-quiz-room", () => ({
  useQuizRoom: () => roomMock.current,
}));
const cheer = vi.hoisted(() => vi.fn());
vi.mock("@/lib/celebrate/cheer", () => ({ cheer }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import {
  HostQuizRoom,
  QUIZ_HOST_SEEN_LINE,
  QUIZ_IDLE_NOTE,
  gameWithSettings,
} from "@/components/collab/quiz-room/host-quiz-room";
import { QuizBigScreenView } from "@/components/collab/quiz-room/quiz-big-screen-view";
import { QuizBoard } from "@/components/collab/quiz-room/quiz-board";
import { QuizRevealBars, revealAnswerSentence } from "@/components/collab/quiz-room/quiz-reveal";
import { liveQuiz } from "@/lib/quiz/live";
import { toast } from "@/lib/utils/toast";
import { QUIZ_SAVED_TOAST } from "@/components/collab/quiz-room/save-quiz-result";

const HOST = "host_00000000000";
const A = "alice_0000000000";
const B = "bobby_0000000000";
const FP = "F".repeat(22);
const member = (id: string, name: string) => ({
  id,
  name,
  color: "x",
  joinedAt: "2026-11-30T09:00:00Z",
});

const QUESTION: QuizQuestionWire = {
  id: "q_0000000001",
  n: 1,
  of: 2,
  kind: "single",
  prompt: "Who orders the Product Backlog?",
  options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
};

function game(seconds = 30): QuizGame {
  return gameFromQuestions([single, truefalse], {
    id: "tool-game",
    title: "Scrum basics",
    defaultSeconds: seconds,
  })!;
}

function screenOf(over: Partial<QuizScreen> = {}): QuizScreen {
  return {
    game: { id: "game_0000001", title: "Scrum basics", of: 2, speed: false, board: "end" },
    phase: "question",
    question: QUESTION,
    timer: null,
    here: 2,
    answered: 1,
    reveal: null,
    board: null,
    ...over,
  };
}

function room(over: Partial<QuizRoom> = {}): QuizRoom {
  return {
    status: "live",
    endReason: null,
    role: "host",
    selfId: HOST,
    hostId: HOST,
    hostName: "Hana",
    members: [member(HOST, "Hana"), member(A, "Alex"), member(B, "Bo")],
    removedIds: new Set(),
    joinPath: `/join/quiz/ABCDEFGHJKMN#k=${FP}`,
    endsAt: Date.now() + 3_600_000,
    idlePrompt: false,
    keepOpen: vi.fn(),
    end: vi.fn(),
    leave: vi.fn(),
    extras: {} as QuizRoom["extras"],
    kick: vi.fn(),
    screen: screenOf({ game: null, phase: "lobby", question: null, answered: 0 }),
    mine: null,
    myResult: null,
    lastRefusal: null,
    unconfirmed: false,
    impersonated: false,
    send: vi.fn(async () => "sent" as const),
    start: vi.fn(() => true),
    next: vi.fn(() => true),
    close: vi.fn(() => true),
    reveal: vi.fn(() => true),
    skip: vi.fn(() => true),
    openBoard: vi.fn(() => true),
    finish: vi.fn(() => true),
    addSeconds: vi.fn(() => true),
    hasNext: true,
    answeredIds: new Set([A]),
    result: vi.fn(() => null),
    runId: "game_0000001",
    ...over,
  };
}

const session = {
  code: "ABCDEFGHJKMN",
  identity: { id: HOST, name: "Hana" },
  startedAt: Date.now(),
};

function draw(r: QuizRoom, props: Partial<Parameters<typeof HostQuizRoom>[0]> = {}) {
  roomMock.current = r;
  const onUnsavedChange = vi.fn();
  const view = render(
    <HostQuizRoom
      tool="quiz"
      toolName="Quiz"
      game={game()}
      session={session}
      onUnsavedChange={onUnsavedChange}
      onClosed={vi.fn()}
      {...props}
    />
  );
  return {
    ...view,
    onUnsavedChange,
    redraw: (next: QuizRoom) => {
      roomMock.current = next;
      view.rerender(
        <HostQuizRoom
          tool="quiz"
          toolName="Quiz"
          game={game()}
          session={session}
          onUnsavedChange={onUnsavedChange}
          onClosed={vi.fn()}
          {...props}
        />
      );
    },
  };
}

beforeEach(() => {
  announce.mockClear();
  cheer.mockClear();
  extrasCalls.length = 0;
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
  vi.unstubAllGlobals();
});

describe("before the game", () => {
  it("offers the board mode, the time and the speed switch, which needs a time limit", () => {
    const r = room();
    draw(r);
    expect(screen.getByRole("heading", { name: "Get ready: Scrum basics" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /At the end/ })).toBeChecked();
    const speed = screen.getByRole("switch", { name: "Faster answers score more" });
    expect(speed).toBeEnabled();
    fireEvent.click(screen.getByRole("radio", { name: "No time limit" }));
    expect(speed).toBeDisabled();
    expect(screen.getByText("Needs a time limit")).toBeInTheDocument();
    expect(speed).toHaveAccessibleDescription("Needs a time limit");
    fireEvent.click(screen.getByRole("radio", { name: "30 seconds" }));
    expect(speed).toBeEnabled();
  });

  it("keeps speed off for a quiz whose questions have no time limit", () => {
    draw(room(), { game: game(0) });
    expect(screen.getByRole("radio", { name: "No time limit" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Faster answers score more" })).toBeDisabled();
  });

  it("starts the game with the host's choices", () => {
    const r = room();
    draw(r);
    fireEvent.click(screen.getByRole("radio", { name: /Never/ }));
    fireEvent.click(screen.getByRole("radio", { name: "1 minute" }));
    fireEvent.click(screen.getByRole("switch", { name: "Faster answers score more" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    const started = vi.mocked(r.start).mock.calls[0][0];
    expect(started).toMatchObject({ board: "never", speed: true });
    expect(started.questions.every((q) => q.seconds === 60)).toBe(true);
    expect(announce).toHaveBeenCalledWith("The quiz has started.");
  });

  it("says added time gives more time to answer, not more speed points", () => {
    draw(room());
    const speed = screen.getByRole("switch", { name: "Faster answers score more" });
    const rule =
      "Speed points count down over each question's own time limit: seconds added during it give more time to answer, not more speed points.";
    // Off by default: the rule shows with the switch on.
    expect(screen.queryByText(rule)).toBeNull();
    fireEvent.click(speed);
    expect(speed).toHaveAccessibleDescription(rule);
    expect(screen.getByText(rule)).toBeInTheDocument();
  });

  it("turns speed off when no question has a time limit", () => {
    const g = gameWithSettings(game(), { board: "end", speed: true, seconds: 0 });
    expect(g.speed).toBe(false);
    expect(gameWithSettings(game(), { board: "end", speed: true, seconds: "own" }).speed).toBe(
      true
    );
  });

  it("tells the host what everyone sees, the counts after each question included", () => {
    draw(room());
    expect(screen.getByText(/Share it with Copy link/)).toHaveTextContent(QUIZ_HOST_SEEN_LINE);
    expect(QUIZ_HOST_SEEN_LINE).toBe(
      "Everyone sees names and whether each person answered; after each question, how many picked each answer."
    );
    expect(document.body.textContent).not.toMatch(/never what they picked/);
  });

  it("says why Start is off while the tool holds the quiz back", () => {
    draw(room(), { blockedReason: "Check every question first." });
    expect(screen.getByText("Check every question first.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
  });
});

describe("during the game", () => {
  function started(over: Partial<QuizScreen> = {}, r: Partial<QuizRoom> = {}) {
    const base = room({ ...r, screen: screenOf(over) });
    const view = draw(base);
    // Leave the choices for the game, as Start does.
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    return { ...view, room: base };
  }

  it("shows the question, who answered (here only), and the open question's controls", () => {
    const { room: r } = started({
      timer: {
        endsAt: Date.now() + 20_000,
        pausedSeconds: 20,
        totalSeconds: 20,
        label: "",
        autoReveal: true,
      },
    });
    expect(screen.getByRole("heading", { name: QUESTION.prompt })).toBeInTheDocument();
    expect(screen.getByText("1 of 2 answered.")).toBeInTheDocument();
    const who = screen.getByRole("region", { name: "Who has answered" });
    expect(within(who).getByText(", answered")).toBeInTheDocument();
    expect(within(who).getByText(", not yet")).toBeInTheDocument();
    for (const name of ["Reveal", "Close now", "10 s more", "Skip", "End game"]) {
      expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    }
    fireEvent.click(screen.getByRole("button", { name: "10 s more" }));
    expect(r.addSeconds).toHaveBeenCalledWith(10);
    fireEvent.click(screen.getByRole("button", { name: "Close now" }));
    expect(r.close).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    expect(r.reveal).toHaveBeenCalled();
    // The room's timer lives in the quiz: no room-extras timer controls.
    expect(screen.queryByLabelText("Start a timer for everyone")).toBeNull();
    expect(extrasCalls.every((c) => (c[1] as { timer?: boolean })?.timer === false)).toBe(true);
  });

  it("offers no extra time without a time limit, and asks before ending the game early", () => {
    const { room: r } = started();
    expect(screen.queryByRole("button", { name: "10 s more" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "End game" }));
    expect(r.finish).toHaveBeenCalled();
  });

  it("says once when everyone has answered", () => {
    const { redraw, room: r } = started({ answered: 2 });
    redraw({ ...r, screen: screenOf({ answered: 2, here: 2 }) });
    expect(announce.mock.calls.filter(([m]) => m === "Everyone has answered.")).toHaveLength(1);
  });

  it("shows the answer with its bars, then Next question or Leaderboard as the mode allows", () => {
    const reveal = {
      correct: [0],
      counts: [3, 1, 0],
      answered: 4,
      right: 3,
      explain: "The PO orders it.",
    };
    const { redraw, room: r } = started({ phase: "reveal", reveal });
    expect(screen.getByRole("heading", { name: "Answer to question 1 of 2" })).toBeInTheDocument();
    expect(screen.getAllByText("Right answer")).toHaveLength(1);
    expect(
      screen.getByText(/The answer was A, The Product Owner\. 4 answered, 3 fully right\./)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leaderboard" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    expect(r.next).toHaveBeenCalled();

    const each = screenOf({
      phase: "reveal",
      reveal,
      game: { id: "game_0000001", title: "Scrum basics", of: 2, speed: false, board: "each" },
    });
    redraw({ ...r, screen: each });
    fireEvent.click(screen.getByRole("button", { name: "Leaderboard" }));
    expect(r.openBoard).toHaveBeenCalled();

    redraw({ ...r, hasNext: false, screen: each });
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(r.finish).toHaveBeenCalled();
  });

  it("ends with the top 3, one cheer, and Save results once", () => {
    const result: QuizRoundResult = {
      gameId: "tool-game",
      tool: "quiz",
      title: "Scrum basics",
      closedAt: "2026-11-30T10:00:00.000Z",
      players: 2,
      questions: [],
    };
    const board: QuizBoardRow[] = [
      { id: A, name: "Alex", points: 2000, gain: 0, rank: 1 },
      { id: B, name: "Bo", points: 1000, gain: 0, rank: 2 },
    ];
    const onSave = vi.fn(() => undefined);
    roomMock.current = room({
      screen: screenOf({ phase: "done", question: null, board }),
      result: () => result,
    });
    const view = render(
      <HostQuizRoom
        tool="quiz"
        toolName="Quiz"
        game={game()}
        session={session}
        onSave={onSave}
        onUnsavedChange={vi.fn()}
        onClosed={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(
      screen.getByRole("heading", { name: "Scrum basics: the quiz is over" })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Top 3" })).toBeInTheDocument();
    expect(cheer).toHaveBeenCalledTimes(1);
    expect(cheer).toHaveBeenCalledWith("quiz", "done");
    fireEvent.click(screen.getByRole("button", { name: "Save results" }));
    fireEvent.click(screen.getByRole("button", { name: "Results saved" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(result);
    view.unmount();
  });

  it("names the saved results in its Undo toast, with an id of its own, and saves again after Undo", async () => {
    const result: QuizRoundResult = {
      gameId: "tool-game",
      tool: "quiz",
      title: "Scrum basics",
      closedAt: "2026-11-30T10:00:00.000Z",
      players: 2,
      questions: [],
    };
    const undo = vi.fn();
    const onSave = vi.fn(() => undo);
    vi.mocked(toast).mockClear();
    draw(room({ screen: screenOf({ phase: "done", question: null }), result: () => result }), {
      onSave,
    });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Save results" }));
    expect(onSave).toHaveBeenCalledWith(result);
    expect(QUIZ_SAVED_TOAST).toBe("Saved the results");
    const call = vi.mocked(toast).mock.calls.find(([label]) => label === QUIZ_SAVED_TOAST)!;
    expect(call).toBeDefined();
    expect(vi.mocked(toast).mock.calls.some(([label]) => label === "Saved the round")).toBe(false);
    const opts = call[1] as unknown as { id: string; action: { onClick: () => void } };
    expect(opts.id).toBe("quiz-save-game_0000001");
    expect(screen.getByRole("button", { name: "Results saved" })).toBeDisabled();
    // Greyed out, it hands the keyboard's place to the button beside it.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Start another game" })).toHaveFocus()
    );
    act(() => opts.action.onClick());
    expect(undo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Save results" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("keeps Save results when the tool stores nothing", () => {
    const result: QuizRoundResult = {
      gameId: "tool-game",
      tool: "quiz",
      title: "Scrum basics",
      closedAt: "2026-11-30T10:00:00.000Z",
      players: 1,
      questions: [],
    };
    const onSave = vi.fn(() => false as const);
    vi.mocked(toast).mockClear();
    draw(room({ screen: screenOf({ phase: "done", question: null }), result: () => result }), {
      onSave,
    });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Save results" }));
    expect(screen.getByRole("button", { name: "Save results" })).toBeEnabled();
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
  });

  it("reports unsaved results, and offers no Save results without onSave", () => {
    const result = {
      gameId: "g",
      tool: "know-each-other" as const,
      title: "Guess",
      closedAt: "2026-11-30T10:00:00.000Z",
      players: 1,
      questions: [],
    };
    const { onUnsavedChange } = draw(
      room({ screen: screenOf({ phase: "done", question: null }), result: () => result }),
      { tool: "know-each-other" }
    );
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.queryByRole("button", { name: /Save results/ })).toBeNull();
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);
  });

  it("registers Amr's controls while live, with counts only and reasons for what it won't do", () => {
    started({ phase: "closed" });
    const control = liveQuiz()!;
    expect(control.kind).toBe("quiz");
    expect(control.status()).toMatchObject({
      phase: "closed",
      question: 1,
      of: 2,
      answered: 1,
      people: 3,
    });
    expect(JSON.stringify(control.status())).not.toMatch(/Alex|Bo|Product Owner/);
    expect(control.next()).toBe("Reveal this question's answer first, or skip it.");
    expect(control.closeQuestion()).toBe("No question is taking answers.");
    expect(control.openBoard()).toBe("This quiz shows its leaderboard only at the end.");
    expect(control.addSeconds(10)).toBe("No question is taking answers.");
    expect(control.reveal()).toBeNull();
  });

  it("warns the host when someone answered under another person's name", () => {
    started({}, { impersonated: true });
    expect(screen.getByRole("alert")).toHaveTextContent(/under another person's name/);
  });
});

describe("the idle prompt", () => {
  it("says unsaved results stay after the end, and says nothing of results when none are saved", () => {
    const { unmount } = draw(room({ idlePrompt: true }), { onSave: vi.fn(() => undefined) });
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(QUIZ_IDLE_NOTE);
    expect(dialog).not.toHaveTextContent(/lost when it ends/);
    unmount();
    draw(room({ idlePrompt: true }), { tool: "know-each-other" });
    expect(screen.getByRole("dialog")).not.toHaveTextContent(/Results/);
  });
});

describe("while the room opens", () => {
  it("offers End room before the room is ready, so one that never opens can't hold the host", () => {
    for (const status of ["preparing", "connecting"] as const) {
      const end = vi.fn();
      const { unmount } = draw(room({ status, joinPath: null, end }));
      expect(
        screen.getByText(status === "preparing" ? "Preparing the quiz…" : "Connecting to the room…")
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "End room" }));
      expect(end).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it("says live rooms aren't available when the room is refused, with Close", () => {
    const onClosed = vi.fn();
    draw(room({ status: "unavailable" }), { onClosed });
    expect(
      screen.getByRole("heading", { name: "Live rooms aren't available right now" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClosed).toHaveBeenCalled();
  });
});

describe("the closed room", () => {
  it("keeps unsaved results to save, and asks before closing without them", () => {
    const result = {
      gameId: "g",
      tool: "quiz" as const,
      title: "Q",
      closedAt: "2026-11-30T10:00:00.000Z",
      players: 1,
      questions: [],
    };
    const onSave = vi.fn(() => undefined);
    const onClosed = vi.fn();
    roomMock.current = room({ status: "ended", endReason: "host", result: () => result });
    render(
      <HostQuizRoom
        tool="quiz"
        toolName="Quiz"
        game={game()}
        session={session}
        onSave={onSave}
        onUnsavedChange={vi.fn()}
        onClosed={onClosed}
      />
    );
    expect(screen.getByRole("heading", { name: "You ended the live quiz" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Close without saving?");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Close without saving" }));
    });
    expect(onClosed).toHaveBeenCalled();
  });
});

describe("the big screen and the pieces", () => {
  it("draws the question, the answered count, the reveal, the board and the end", () => {
    const { rerender } = render(
      <QuizBigScreenView screen={screenOf({ answered: 12, here: 18 })} />
    );
    expect(screen.getByText("12 of 18 answered")).toBeInTheDocument();
    expect(screen.getByText("A")).toBeInTheDocument();
    rerender(
      <QuizBigScreenView
        screen={screenOf({
          phase: "reveal",
          reveal: { correct: [1], counts: [1, 5, 0], answered: 6, right: 5 },
        })}
      />
    );
    expect(screen.getByText("Right answer")).toBeInTheDocument();
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: `p${String(i).padStart(15, "0")}`,
      name: `Player ${i + 1}`,
      points: 1000 - i,
      gain: 0,
      rank: i + 1,
    }));
    rerender(
      <QuizBigScreenView screen={screenOf({ phase: "board", question: null, board: rows })} />
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    rerender(
      <QuizBigScreenView screen={screenOf({ phase: "done", question: null, board: rows })} />
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    rerender(
      <QuizBigScreenView screen={screenOf({ phase: "done", question: null, board: null })} />
    );
    expect(screen.getByText("Thanks for playing.")).toBeInTheDocument();
  });

  it("writes ranks out, so tied players share one", () => {
    render(
      <QuizBoard
        rows={[
          { id: A, name: "Alex", points: 1000, gain: 1000, rank: 1 },
          { id: B, name: "Bo", points: 1000, gain: 1000, rank: 1 },
        ]}
        selfId={B}
      />
    );
    expect(screen.getAllByText("1.")).toHaveLength(2);
    expect(screen.getByText("(you)")).toBeInTheDocument();
    expect(screen.getAllByText("1,000 points")).toHaveLength(2);
  });

  it("puts everyone who shares a place on the podium, and counts only the rest as below", () => {
    const row = (name: string, points: number, rank: number): QuizBoardRow => ({
      id: name,
      name,
      points,
      gain: 0,
      rank,
    });
    const level = [
      row("Ana", 3000, 1),
      row("Ben", 3000, 1),
      row("Cy", 3000, 1),
      row("Omar", 3000, 1),
      row("Zed", 1000, 5),
    ];
    const { rerender } = render(<QuizBoard rows={level} top={3} title="Top 3" selfId="Omar" />);
    expect(screen.getAllByText("1.")).toHaveLength(4);
    expect(screen.getByText("Omar")).toBeInTheDocument();
    expect(screen.getByText("(you)")).toBeInTheDocument();
    expect(screen.getByText("1 more player below.")).toBeInTheDocument();
    // Level on third place too; without a tie it is three rows, as before.
    const third = [row("A", 5, 1), row("B", 4, 2), row("C", 3, 3), row("D", 3, 3), row("E", 1, 5)];
    rerender(<QuizBoard rows={third} top={3} title="Top 3" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    const clear = [row("A", 5, 1), row("B", 4, 2), row("C", 3, 3), row("D", 2, 4)];
    rerender(<QuizBoard rows={clear} top={3} title="Top 3" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("1 more player below.")).toBeInTheDocument();
  });

  it("marks an order's right places and withholds a small poll's picks", () => {
    const order: QuizQuestionWire = {
      ...QUESTION,
      kind: "order",
      options: ["Plan", "Daily", "Review"],
    };
    const { rerender } = render(
      <QuizRevealBars
        question={order}
        reveal={{ correct: [2, 0, 1], counts: [1, 2, 0], answered: 2, right: 0 }}
      />
    );
    expect(screen.getByText("Right place: 1")).toBeInTheDocument();
    expect(screen.getByText("1 put it in place 2")).toBeInTheDocument();
    expect(revealAnswerSentence(order, [2, 0, 1])).toBe("The right order is C, A and B.");
    rerender(
      <QuizRevealBars
        question={{ ...QUESTION, kind: "poll" }}
        reveal={{ correct: [], counts: null, answered: 2, right: 0 }}
      />
    );
    expect(
      screen.getByText(/Fewer than 3 answered, so the picks stay hidden\./)
    ).toBeInTheDocument();
    expect(screen.queryByText("Right answer")).toBeNull();
  });
});
