/**
 * <PracticeRunner>: a game on one screen. It starts on the first question,
 * gives feedback after each answer (focused, with the right answer marked),
 * renders the page's afterAnswer slot once per answer, moves focus to the
 * first option on the next question, counts down only when timed, and calls
 * onFinish once at the end.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { PracticeRunner, practiceScoreLines } from "@/components/quiz/practice-runner";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import type { QuizItem } from "@/lib/stores/workspace-types";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const single: QuizItem = {
  id: "qq_single01",
  kind: "single",
  prompt: "Who orders the Product Backlog?",
  options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
  answer: [0],
  explain: "Ordering the backlog is the Product Owner's call.",
};
const truefalse: QuizItem = {
  id: "qq_tf000001",
  kind: "truefalse",
  prompt: "True or false: a Sprint can be longer than a month.",
  options: ["True", "False"],
  answer: [1],
};
const poll: QuizItem = {
  id: "qq_poll0001",
  kind: "poll",
  prompt: "Pair or mob?",
  options: ["Pair", "Mob"],
  answer: [],
};

function game(questions: QuizItem[] = [single, truefalse], over: Partial<QuizGame> = {}): QuizGame {
  return { ...gameFromQuestions(questions, { id: "g1", title: "Basics", seed: 1 })!, ...over };
}

function wrap(ui: React.ReactNode) {
  return render(<LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>);
}

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
}

async function answer(name: RegExp) {
  await click(screen.getByRole("radio", { name }));
  await click(screen.getByRole("button", { name: "Lock in" }));
}

describe("PracticeRunner", () => {
  it("starts on the first question, with its prompt focused", () => {
    wrap(<PracticeRunner game={game()} />);
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();
    const prompt = screen.getByRole("heading", { name: single.prompt });
    expect(prompt).toHaveFocus();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.queryByText(/s left/)).toBeNull();
  });

  it("gives focused feedback with the explanation and the right answer marked", async () => {
    wrap(<PracticeRunner game={game()} />);
    await answer(/A\. The Product Owner/);
    const feedback = screen.getByRole("heading", { name: "Right. Plus 1,000 points." });
    expect(feedback).toHaveFocus();
    expect(screen.getByText(single.explain!)).toBeInTheDocument();
    expect(screen.getByText("Right answer")).toBeInTheDocument();
    expect(screen.getByText("Your answer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lock in" })).toBeNull();
  });

  it("says the right answer when the pick was wrong", async () => {
    wrap(<PracticeRunner game={game()} />);
    await answer(/C\. The stakeholders/);
    expect(
      screen.getByRole("heading", { name: "Not quite. The answer was A, The Product Owner." })
    ).toBeInTheDocument();
  });

  it("renders afterAnswer once per answer, with the outcome", async () => {
    const afterAnswer = vi.fn((q: { id: string }, o: { right: boolean; fraction: number }) => (
      <p>{`Read more about ${q.id}: ${o.right ? "right" : "wrong"}`}</p>
    ));
    wrap(<PracticeRunner game={game()} afterAnswer={afterAnswer} />);
    expect(afterAnswer).not.toHaveBeenCalled();
    await answer(/A\. The Product Owner/);
    expect(screen.getAllByText(`Read more about ${single.id}: right`)).toHaveLength(1);
    expect(afterAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ id: single.id }), {
      right: true,
      fraction: 1,
    });
    await click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.queryByText(/Read more about/)).toBeNull();
    await answer(/A\. True/);
    expect(screen.getAllByText(`Read more about ${truefalse.id}: wrong`)).toHaveLength(1);
  });

  it("moves focus to the first option on the next question", async () => {
    wrap(<PracticeRunner game={game()} />);
    await answer(/A\. The Product Owner/);
    await click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.getByText("Question 2 of 2")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")[0]).toHaveFocus();
  });

  it("ends with the score, calls onFinish once, and says See your score on the last question", async () => {
    const onFinish = vi.fn();
    wrap(<PracticeRunner game={game()} onFinish={onFinish} />);
    await answer(/A\. The Product Owner/);
    await click(screen.getByRole("button", { name: "Next question" }));
    await answer(/A\. True/);
    expect(screen.queryByRole("button", { name: "Finish now" })).toBeNull();
    await click(screen.getByRole("button", { name: "See your score" }));
    const end = screen.getByRole("heading", { name: "Practice finished" });
    expect(end).toHaveFocus();
    expect(screen.getByText("You got 1 of 2 right.")).toBeInTheDocument();
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0][0]).toEqual({
      right: 1,
      of: 2,
      points: 1000,
      missed: [truefalse.id],
      left: 0,
    });
  });

  it("can finish early", async () => {
    const onFinish = vi.fn();
    wrap(<PracticeRunner game={game()} onFinish={onFinish} />);
    await click(screen.getByRole("button", { name: "Finish now" }));
    expect(screen.getByText("You finished with 2 questions to go.")).toBeInTheDocument();
    expect(onFinish.mock.calls[0][0]).toMatchObject({ of: 0, left: 2 });
  });

  it("thanks a poll answer without a score", async () => {
    wrap(<PracticeRunner game={game([poll])} />);
    await answer(/A\. Pair/);
    expect(
      screen.getByRole("heading", { name: "Thanks. A poll has no right answer." })
    ).toBeInTheDocument();
  });

  it("starts over on a new game", async () => {
    const { rerender } = wrap(<PracticeRunner game={game()} />);
    await answer(/A\. The Product Owner/);
    rerender(
      <LiveAnnouncerProvider>
        <PracticeRunner game={game([truefalse], { id: "g2" })} />
      </LiveAnnouncerProvider>
    );
    expect(screen.getByText("Question 1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: truefalse.prompt })).toBeInTheDocument();
  });

  describe("timed", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    });

    it("counts down, says 10 seconds left once, then closes as time's up", async () => {
      const g = game([{ ...single, seconds: 20 }]);
      wrap(<PracticeRunner game={g} timed />);
      expect(screen.getByText("20 s left")).toBeInTheDocument();
      await act(async () => {
        vi.advanceTimersByTime(10_500);
      });
      expect(screen.getByText("10 s left")).toBeInTheDocument();
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
      expect(screen.getByTestId("live-polite")).toHaveTextContent("10 seconds left.");
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(
        screen.getByRole("heading", { name: "Time's up. The answer was A, The Product Owner." })
      ).toBeInTheDocument();
      expect(screen.queryByText("Your answer")).toBeNull();
    });

    it("shows no countdown for a question with no time limit", () => {
      wrap(<PracticeRunner game={game([{ ...single, seconds: 0 }])} timed />);
      expect(screen.queryByText(/s left/)).toBeNull();
    });
  });
});

describe("practiceScoreLines", () => {
  it("says the score, the points and what was left", () => {
    expect(practiceScoreLines({ right: 7, of: 10, points: 7000, missed: [], left: 0 })).toEqual([
      "You got 7 of 10 right.",
      "7,000 points.",
    ]);
    expect(practiceScoreLines({ right: 0, of: 0, points: 0, missed: [], left: 1 })).toEqual([
      "Nothing was scored this time.",
      "You finished with 1 question to go.",
    ]);
  });
});
