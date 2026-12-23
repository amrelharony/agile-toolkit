/**
 * tool.quiz.* room verbs: they reach the live quiz on the page through its
 * controller (lib/quiz/live), hand out counts only, are closed to visitors,
 * answer `{ ok: false, reason }` with no quiz open (and over MCP, where
 * there is no page), and pass on the room's own reason when it refuses.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/quiz";
import { QUIZ_BROWSER_ONLY } from "@/lib/actions/tools/quiz";
import {
  NO_LIVE_QUIZ,
  liveQuizStatus,
  registerLiveQuiz,
  type LiveQuizControl,
} from "@/lib/quiz/live";

const VERBS = ["room_status", "next", "reveal", "open_board", "close_question", "add_time"];

const ctx = (source: "agent" | "mcp" = "agent") => ({
  userId: "user-1",
  source,
  squadProfileIds: [] as string[],
});

const run = (name: string, params: unknown = {}, source: "agent" | "mcp" = "agent") => {
  const action = registry.get(`tool.quiz.${name}`)!;
  const handler = source === "mcp" && action.mcpHandler ? action.mcpHandler : action.handler;
  return handler(action.paramsSchema.parse(params), ctx(source)) as Promise<
    Record<string, unknown>
  >;
};

function fakeQuiz(over: Partial<LiveQuizControl> = {}): LiveQuizControl {
  return {
    kind: "icebreaker",
    status: () =>
      liveQuizStatus({
        title: "Two truths and a lie",
        phase: "question",
        question: 2,
        of: 5,
        answered: 3,
        people: 6,
        secondsLeft: 12,
        board: "end",
        unsaved: false,
        // Planted: the status copies none of these.
        players: [{ name: "Alex Ng", pick: [1] }],
        prompt: "Which is the lie?",
      } as Parameters<typeof liveQuizStatus>[0]),
    next: vi.fn(() => null),
    reveal: vi.fn(() => null),
    openBoard: vi.fn(() => "This quiz shows its leaderboard only at the end."),
    closeQuestion: vi.fn(() => null),
    addSeconds: vi.fn(() => null),
    ...over,
  };
}

let unregister: (() => void) | null = null;
afterEach(() => {
  unregister?.();
  unregister = null;
});

describe("tool.quiz room verbs", () => {
  it("are registered, closed to visitors, and read or change as their names say", () => {
    for (const v of VERBS) {
      const a = registry.get(`tool.quiz.${v}`);
      expect(a, v).toBeDefined();
      expect(a!.visitor, v).toBe(false);
      expect(a!.category, v).toBe(v === "room_status" ? "read" : "write");
      expect(a!.mcpHandler, v).toBeDefined();
    }
  });

  it("say no live quiz is open when there is none", async () => {
    for (const v of VERBS) {
      expect(await run(v)).toEqual({ ok: false, reason: NO_LIVE_QUIZ });
    }
  });

  it("answer over MCP that the quiz runs in the host's tab", async () => {
    unregister = registerLiveQuiz(fakeQuiz());
    for (const v of VERBS) {
      expect(await run(v, {}, "mcp")).toEqual({ ok: false, reason: QUIZ_BROWSER_ONLY });
    }
  });

  it("hand out counts only: never a name, a question or a pick", async () => {
    unregister = registerLiveQuiz(fakeQuiz());
    const status = await run("room_status");
    expect(status).toEqual({
      ok: true,
      tool: "icebreaker",
      title: "Two truths and a lie",
      phase: "question",
      question: 2,
      of: 5,
      answered: 3,
      people: 6,
      secondsLeft: 12,
      board: "end",
      unsaved: false,
    });
    expect(JSON.stringify(status)).not.toMatch(/Alex|lie\?|pick/);
  });

  it("move the quiz on, and pass on the room's reason when it won't", async () => {
    const quiz = fakeQuiz();
    unregister = registerLiveQuiz(quiz);
    expect(await run("next")).toMatchObject({ ok: true, phase: "question" });
    expect(quiz.next).toHaveBeenCalledTimes(1);
    expect(await run("reveal")).toMatchObject({ ok: true });
    expect(await run("close_question")).toMatchObject({ ok: true });
    expect(await run("open_board")).toEqual({
      ok: false,
      reason: "This quiz shows its leaderboard only at the end.",
    });
  });

  it("add 10 seconds unless told otherwise, and refuse more than two minutes", async () => {
    const quiz = fakeQuiz();
    unregister = registerLiveQuiz(quiz);
    await run("add_time");
    expect(quiz.addSeconds).toHaveBeenLastCalledWith(10);
    await run("add_time", { seconds: 30 });
    expect(quiz.addSeconds).toHaveBeenLastCalledWith(30);
    expect(() =>
      registry.get("tool.quiz.add_time")!.paramsSchema.parse({ seconds: 121 })
    ).toThrow();
    const label = registry.get("tool.quiz.add_time")!.confirmLabel;
    expect(typeof label === "function" ? label({ seconds: 30 }) : label).toBe("Add 30 seconds");
  });

  it("say that added time gives no more speed points", () => {
    expect(registry.get("tool.quiz.add_time")!.description).toContain(
      "Speed points still count down over the question's own time limit: the added seconds give more time to answer, not more speed points."
    );
  });

  it("say on next's button whether it moves the quiz on or starts a finished one again", () => {
    const label = registry.get("tool.quiz.next")!.confirmLabel;
    const words = () => (typeof label === "function" ? label({}) : label);
    const withPhase = (phase: "done" | "board") =>
      fakeQuiz({
        status: () =>
          liveQuizStatus({
            title: "Scrum basics",
            phase,
            question: 5,
            of: 5,
            answered: 0,
            people: 4,
            secondsLeft: null,
            board: "end",
            unsaved: false,
          }),
      });
    unregister = registerLiveQuiz(withPhase("done"));
    expect(words()).toBe("Start the live quiz again");
    unregister();
    unregister = registerLiveQuiz(withPhase("board"));
    expect(words()).toBe("Move the live quiz on");
    expect(registry.get("tool.quiz.next")!.description).toContain(
      "start the same quiz again from its first question"
    );
  });

  it("stop reaching a quiz once its room unregisters", async () => {
    const off = registerLiveQuiz(fakeQuiz());
    off();
    expect(await run("room_status")).toEqual({ ok: false, reason: NO_LIVE_QUIZ });
  });
});
