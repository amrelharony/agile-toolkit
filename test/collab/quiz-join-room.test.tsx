import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { QuizRoom, QuizScreen } from "@/lib/realtime/quiz-room/use-quiz-room";
import type { QuizQuestionWire } from "@/lib/realtime/quiz-room/protocol";

/**
 * A participant's live quiz (QuizJoinRoom) with the room hook stood in for:
 * the link's key checked first, the question with lettered options of at
 * least 44 px and unique names, "Lock in" mapped from the room's answers,
 * the locked note taking focus, "Time's up" once a question closes, how
 * they did said once at the reveal (no points when the board never shows),
 * the leaderboard and the end, the id-grab notice, and the end states.
 */

const announce = vi.hoisted(() => vi.fn());
vi.mock("@/components/a11y/live-announcer", () => ({
  useAnnounce: () => announce,
  LiveAnnouncerProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/realtime/use-room-extras", () => ({
  useRoomExtras: () => ({
    timer: null,
    setTimer: () => {},
    canSetTimer: false,
    reactions: [],
    react: () => true,
    live: true,
    role: "participant",
  }),
}));
const roomMock = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/realtime/quiz-room/use-quiz-room", () => ({
  useQuizRoom: () => roomMock.current,
}));
vi.mock("@/lib/celebrate/chime", () => ({ timesUp: vi.fn(), overtimeText: () => "" }));

import {
  QUIZ_ANSWERS_CLOSED,
  QUIZ_IMPERSONATED_TEXT,
  QUIZ_NOTHING_KEPT,
  QUIZ_SEEN_LINE,
  QuizJoinRoom,
  myRevealLine,
  ordinal,
  quizRefusalText,
  quizSubmitResult,
} from "@/components/collab/quiz-room/quiz-join-room";

const HOST = "host_00000000000";
const ME = "alice_0000000000";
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
  of: 3,
  kind: "single",
  prompt: "Who orders the Product Backlog?",
  options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
};

function screenOf(over: Partial<QuizScreen> = {}): QuizScreen {
  return {
    game: { id: "game_0000001", title: "Scrum basics", of: 3, speed: false, board: "end" },
    phase: "question",
    question: QUESTION,
    timer: null,
    here: 3,
    answered: 0,
    reveal: null,
    board: null,
    ...over,
  };
}

function room(over: Partial<QuizRoom> = {}): QuizRoom {
  return {
    status: "live",
    endReason: null,
    role: "participant",
    selfId: ME,
    hostId: HOST,
    hostName: "Hana",
    members: [member(HOST, "Hana"), member(ME, "Alex")],
    removedIds: new Set(),
    joinPath: `/join/quiz/ABCDEFGHJKMN#k=${FP}`,
    endsAt: Date.now() + 3_600_000,
    idlePrompt: false,
    keepOpen: vi.fn(),
    end: vi.fn(),
    leave: vi.fn(),
    extras: {} as QuizRoom["extras"],
    kick: vi.fn(),
    screen: screenOf(),
    mine: null,
    myResult: null,
    lastRefusal: null,
    unconfirmed: false,
    impersonated: false,
    send: vi.fn(async () => "sent" as const),
    start: vi.fn(() => false),
    next: vi.fn(() => false),
    close: vi.fn(() => false),
    reveal: vi.fn(() => false),
    skip: vi.fn(() => false),
    openBoard: vi.fn(() => false),
    finish: vi.fn(() => false),
    addSeconds: vi.fn(() => false),
    hasNext: false,
    answeredIds: new Set(),
    result: vi.fn(() => null),
    runId: null,
    ...over,
  };
}

const props = {
  tool: "quiz" as const,
  toolName: "Quiz",
  code: "ABCDEFGHJKMN",
  identity: { id: ME, name: "Alex" },
  onLeave: vi.fn(),
};

async function show(r: QuizRoom) {
  roomMock.current = r;
  const view = render(<QuizJoinRoom {...props} />);
  await act(async () => {
    await Promise.resolve();
  });
  return {
    ...view,
    redraw: async (next: QuizRoom) => {
      roomMock.current = next;
      view.rerender(<QuizJoinRoom {...props} />);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 5));
      });
    },
  };
}

beforeEach(() => {
  announce.mockClear();
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  window.location.hash = `#k=${FP}`;
});

afterEach(() => {
  vi.unstubAllEnvs();
  window.location.hash = "";
});

describe("before the room", () => {
  it("needs the host's key in the link, and says when live rooms are off", async () => {
    window.location.hash = "";
    const { unmount } = await show(room());
    expect(screen.getByRole("heading", { name: "This link is incomplete" })).toBeInTheDocument();
    unmount();
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "0");
    await show(room());
    expect(screen.getByRole("heading", { name: "Live rooms are off" })).toBeInTheDocument();
  });

  it("waits for the host to start, saying how many are here", async () => {
    await show(room({ screen: screenOf({ game: null, phase: "lobby", question: null, here: 1 }) }));
    expect(
      screen.getByText(/Waiting for the host to start the quiz\. 1 player here\./)
    ).toBeInTheDocument();
    expect(screen.getByText(/You are Alex\./)).toHaveTextContent(QUIZ_SEEN_LINE);
    // The counts can give a small room's picks away, as the consent says: no promise they stay hidden.
    expect(QUIZ_SEEN_LINE).toBe(
      "Others see your name and whether you've answered. After each question everyone sees how many picked each answer, which in a small room can show who picked what."
    );
    expect(document.body.textContent).not.toMatch(/not what you picked/);
  });
});

describe("said once", () => {
  it("keeps the waiting line's player count out of any live region", async () => {
    const lobby = (here: number) =>
      room({ screen: screenOf({ game: null, phase: "lobby", question: null, here }) });
    const { redraw } = await show(lobby(1));
    const line = screen.getByText(/Waiting for the host to start the quiz\./);
    expect(line.closest("[role=status], [aria-live]")).toBeNull();
    announce.mockClear();
    await redraw(lobby(2));
    expect(screen.getByText(/Waiting for the host to start the quiz\. 2 players here\./)).toBe(
      line
    );
    expect(announce).not.toHaveBeenCalled();
  });

  it("moves focus to the end's heading without saying the same words again", async () => {
    const { redraw } = await show(room());
    announce.mockClear();
    await redraw(room({ screen: screenOf({ phase: "done", question: null, board: null }) }));
    expect(screen.getByRole("heading", { name: "The quiz is over" })).toHaveFocus();
    expect(announce.mock.calls.filter(([m]) => /quiz is over/i.test(m))).toHaveLength(0);
  });
});

describe("a question", () => {
  it("letters the options, gives each a 44 px row and its own name, and locks the pick in", async () => {
    const r = room();
    await show(r);
    expect(screen.getByRole("heading", { name: QUESTION.prompt })).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    expect(radios.map((x) => x.closest("label")!.textContent)).toEqual([
      "A. The Product Owner",
      "B. The Scrum Master",
      "C. The stakeholders",
    ]);
    for (const x of radios) expect(x.closest("label")!.className).toMatch(/min-h-11/);
    expect(new Set(radios.map((x) => x.closest("label")!.textContent)).size).toBe(3);
    fireEvent.click(radios[1]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    });
    expect(r.send).toHaveBeenCalledWith([1]);
  });

  it("shows the locked answer in place of the form, with focus on it", async () => {
    await show(room({ mine: { pick: [1], status: "locked" }, screen: screenOf({ answered: 1 }) }));
    const heading = screen.getByRole("heading", { name: "Locked in" });
    expect(heading).toHaveFocus();
    expect(screen.getByText("Your answer: B. The Scrum Master")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lock in" })).toBeNull();
    expect(announce.mock.calls.filter(([m]) => m === "Locked in.")).toHaveLength(1);
  });

  it("turns answering off with Time's up once the question closes", async () => {
    await show(room({ screen: screenOf({ phase: "closed" }) }));
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
    expect(screen.getByText("Time's up")).toBeInTheDocument();
  });

  it("says once when the host closes a question with no time limit, and moves focus to it", async () => {
    const { redraw } = await show(room());
    expect(screen.getAllByRole("radio")[0]).toHaveFocus();
    announce.mockClear();
    const closed = room({ screen: screenOf({ phase: "closed" }) });
    await redraw(closed);
    expect(screen.getByRole("heading", { name: QUESTION.prompt })).toHaveFocus();
    await redraw({ ...closed });
    expect(announce.mock.calls.filter(([m]) => m === QUIZ_ANSWERS_CLOSED)).toHaveLength(1);
    expect(QUIZ_ANSWERS_CLOSED).toBe("Answers are closed.");
  });

  it("leaves time's up to the countdown when the question's time ran out", async () => {
    const ranOut = {
      endsAt: Date.now() - 2_000,
      pausedSeconds: 30,
      totalSeconds: 30,
      label: "",
      autoReveal: false,
    };
    const { redraw } = await show(room({ screen: screenOf({ timer: ranOut }) }));
    announce.mockClear();
    await redraw(room({ screen: screenOf({ phase: "closed" }) }));
    expect(announce.mock.calls.filter(([m]) => m === QUIZ_ANSWERS_CLOSED)).toHaveLength(0);
    expect(screen.getByRole("heading", { name: QUESTION.prompt })).toHaveFocus();
  });

  it("says nothing of the close once the answer is locked in", async () => {
    const { redraw } = await show(room({ mine: { pick: [1], status: "locked" } }));
    announce.mockClear();
    await redraw(
      room({ mine: { pick: [1], status: "locked" }, screen: screenOf({ phase: "closed" }) })
    );
    expect(announce.mock.calls.filter(([m]) => m === QUIZ_ANSWERS_CLOSED)).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Locked in" })).toBeInTheDocument();
  });

  it("maps the room's answers onto the form's words", () => {
    expect(quizSubmitResult("sent")).toBe("sent");
    expect(quizSubmitResult("already")).toBe("already-answered");
    expect(quizSubmitResult("late")).toBe("closed");
    expect(quizSubmitResult("closed")).toBe("closed");
    expect(quizSubmitResult("bad-answer")).toBe("incomplete");
    expect(quizSubmitResult("failed")).toBe("failed");
  });

  it("says why the host refused an answer", async () => {
    await show(room({ lastRefusal: "late" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Time's up: your answer arrived after the question closed/
    );
    expect(quizRefusalText("full")).toMatch(/leaderboard is full/);
    expect(quizRefusalText("not-admitted")).toMatch(/join again from the link/);
  });

  it("tells the id-grab victim what happened and how to join again", async () => {
    await show(room({ impersonated: true, lastRefusal: "not-yours" }));
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(QUIZ_IMPERSONATED_TEXT);
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });
});

describe("the answer, the board and the end", () => {
  const reveal = { correct: [0], counts: [2, 1, 0], answered: 3, right: 2 };

  it("says once how they did, with points, and puts focus on it", async () => {
    const { redraw } = await show(room({ mine: { pick: [0], status: "locked" } }));
    announce.mockClear();
    const revealed = room({
      mine: { pick: [0], status: "locked" },
      myResult: { right: true, fraction: 1, points: 1000 },
      screen: screenOf({ phase: "reveal", reveal, answered: 3 }),
    });
    await redraw(revealed);
    expect(screen.getByRole("heading", { name: "Right. Plus 1,000 points." })).toHaveFocus();
    await redraw({ ...revealed });
    expect(announce.mock.calls.filter(([m]) => m === "Right. Plus 1,000 points.")).toHaveLength(1);
    expect(screen.getByText("Your answer")).toBeInTheDocument();
  });

  it("names the right answer when they missed, and never points when the board never shows", () => {
    const s = screenOf({ phase: "reveal", reveal });
    expect(myRevealLine(s, { right: false, fraction: 0, points: 0 }, true)).toBe(
      "Not this time. The answer was A, The Product Owner."
    );
    expect(myRevealLine(s, null, false)).toBe(
      "You didn't answer this one. The answer was A, The Product Owner."
    );
    const never = screenOf({
      phase: "reveal",
      reveal,
      game: { id: "game_0000001", title: "Q", of: 3, speed: false, board: "never" },
    });
    expect(myRevealLine(never, { right: true, fraction: 1, points: 1000 }, true)).toBe("Right.");
    expect(
      myRevealLine(
        screenOf({ phase: "reveal", reveal: { ...reveal, correct: [0, 2] } }),
        { right: false, fraction: 0.5, points: 500 },
        true
      )
    ).toBe("Partly right. Plus 500 points. The right answers were A and C.");
    const poll = screenOf({
      phase: "reveal",
      question: { ...QUESTION, kind: "poll" },
      reveal: { correct: [], counts: null, answered: 2, right: 0 },
    });
    expect(myRevealLine(poll, null, true)).toBe("Thanks: the picks are in.");
  });

  it("shows the leaderboard with their own row, and their place at the end", async () => {
    const rows = [
      { id: "bobby_0000000000", name: "Bo", points: 2000, gain: 1000, rank: 1 },
      { id: ME, name: "Alex", points: 1000, gain: 0, rank: 2 },
    ];
    const { redraw } = await show(
      room({
        screen: screenOf({
          phase: "board",
          question: null,
          board: rows,
          game: { id: "game_0000001", title: "Q", of: 3, speed: false, board: "each" },
        }),
      })
    );
    expect(screen.getByRole("heading", { name: "Leaderboard" })).toBeInTheDocument();
    expect(screen.getByText("(you)")).toBeInTheDocument();
    await redraw(room({ screen: screenOf({ phase: "done", question: null, board: rows }) }));
    expect(screen.getByRole("heading", { name: "The quiz is over" })).toHaveFocus();
    expect(screen.getByText("You came 2nd, with 1,000 points.")).toBeInTheDocument();
    expect(ordinal(11)).toBe("11th");
    expect(ordinal(22)).toBe("22nd");
  });

  it("shows its own notice when the room ends", async () => {
    await show(room({ status: "ended", endReason: "host" }));
    expect(screen.getByRole("heading", { name: "The host ended the room" })).toHaveFocus();
    expect(screen.getByText(QUIZ_NOTHING_KEPT)).toBeInTheDocument();
    expect(QUIZ_NOTHING_KEPT).toBe("Nothing you answered was kept in this browser.");
  });
});
