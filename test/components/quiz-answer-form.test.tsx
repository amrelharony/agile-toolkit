/**
 * <QuizAnswerForm> and <QuizQuestionView>: each kind answers on the vote
 * kit's forms with lettered options and "Lock in", picks come back as
 * display indexes, targets are 44 px, and repeated controls have unique
 * names. The view marks the right answer and the person's own.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import {
  QUIZ_SEND_CLOSED,
  QUIZ_SUBMIT_LABEL,
  QuizAnswerForm,
  pickFromChoice,
  pickFromRank,
  quizChoiceSheet,
  quizRankSheet,
  quizSubmitError,
} from "@/components/quiz/quiz-answer-form";
import { QuizQuestionView } from "@/components/quiz/quiz-question-view";
import type { QuizShownQuestion } from "@/lib/quiz/game";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";

afterEach(() => cleanup());

const shown = (over: Partial<QuizShownQuestion> = {}): QuizShownQuestion => ({
  id: "qq_single01",
  n: 2,
  of: 5,
  kind: "single",
  prompt: "Who orders the Product Backlog?",
  options: ["The Scrum Master", "The Product Owner", "The stakeholders"],
  ...over,
});

type Submit = (pick: number[]) => Promise<VoteSubmitResult>;

function wrap(ui: React.ReactNode) {
  return render(<LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>);
}

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
}

describe("the sheets", () => {
  it("letters each option and asks for one pick on single, true or false and a poll", () => {
    for (const kind of ["single", "truefalse", "poll"] as const) {
      const sheet = quizChoiceSheet(shown({ kind }));
      expect(sheet).toMatchObject({
        mode: "single",
        limit: 1,
        title: "Who orders the Product Backlog?",
      });
      expect(sheet.options.map((o) => o.text)).toEqual([
        "A. The Scrum Master",
        "B. The Product Owner",
        "C. The stakeholders",
      ]);
    }
  });

  it("lets a multi pick up to pickMax, all but one by default", () => {
    const four = ["a", "b", "c", "d"];
    expect(quizChoiceSheet(shown({ kind: "multi", options: four, pickMax: 2 }))).toMatchObject({
      mode: "multi",
      limit: 2,
    });
    expect(quizChoiceSheet(shown({ kind: "multi", options: four })).limit).toBe(3);
  });

  it("turns drafts back into display indexes", () => {
    expect(pickFromChoice({ o0: 0, o1: 1, o2: null, o3: 1 }, 4)).toEqual([1, 3]);
    expect(pickFromRank({ o0: 2, o1: 0, o2: 1 }, 3)).toEqual([1, 2, 0]);
    expect(quizRankSheet(shown({ kind: "order" })).options[0].text).toBe("A. The Scrum Master");
  });
});

describe("QuizAnswerForm", () => {
  it("single: one radio per lettered option, 44 px rows, and Lock in sends the display index", async () => {
    const onSubmit = vi.fn<Submit>(async () => "sent");
    wrap(<QuizAnswerForm question={shown()} onSubmit={onSubmit} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    for (const r of radios) {
      expect(r).not.toBeChecked();
      expect(r.closest("label")?.className).toMatch(/min-h-11/);
    }
    const names = radios.map((r) => r.closest("label")?.textContent);
    expect(new Set(names).size).toBe(names.length);
    await click(screen.getByRole("radio", { name: /B\. The Product Owner/ }));
    await click(screen.getByRole("button", { name: QUIZ_SUBMIT_LABEL }));
    expect(onSubmit).toHaveBeenCalledWith([1]);
  });

  it("names the group with the prompt", () => {
    wrap(<QuizAnswerForm question={shown()} onSubmit={async () => "sent"} />);
    expect(
      screen.getByRole("group", { name: "Who orders the Product Backlog?" })
    ).toBeInTheDocument();
  });

  it("true or false: two radios", async () => {
    const onSubmit = vi.fn<Submit>(async () => "sent");
    wrap(
      <QuizAnswerForm
        question={shown({
          kind: "truefalse",
          prompt: "True or false?",
          options: ["True", "False"],
        })}
        onSubmit={onSubmit}
      />
    );
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    await click(screen.getByRole("radio", { name: /B\. False/ }));
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(onSubmit).toHaveBeenCalledWith([1]);
  });

  it("multi: checkboxes up to the limit, sent lowest first", async () => {
    const onSubmit = vi.fn<Submit>(async () => "sent");
    wrap(
      <QuizAnswerForm
        question={shown({ kind: "multi", options: ["a", "b", "c", "d"], pickMax: 3 })}
        onSubmit={onSubmit}
      />
    );
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(4);
    await click(boxes[3]);
    await click(boxes[0]);
    await click(boxes[2]);
    expect(boxes[1]).toBeDisabled();
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(onSubmit).toHaveBeenCalledWith([0, 2, 3]);
  });

  it("poll: answers like a single", async () => {
    const onSubmit = vi.fn<Submit>(async () => "sent");
    wrap(
      <QuizAnswerForm
        question={shown({ kind: "poll", options: ["Pair", "Mob"] })}
        onSubmit={onSubmit}
      />
    );
    await click(screen.getByRole("radio", { name: /A\. Pair/ }));
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(onSubmit).toHaveBeenCalledWith([0]);
  });

  it("order: tap in order, with unique move names, and the order is sent", async () => {
    const onSubmit = vi.fn<Submit>(async () => "sent");
    wrap(
      <QuizAnswerForm
        question={shown({ kind: "order", prompt: "Order these", options: ["Plan", "Do", "Check"] })}
        onSubmit={onSubmit}
      />
    );
    const group = screen.getByRole("group", { name: "Order these" });
    await click(within(group).getByRole("button", { name: /C\. Check/ }));
    await click(within(group).getByRole("button", { name: /A\. Plan/ }));
    await click(within(group).getByRole("button", { name: /B\. Do/ }));
    const ups = screen
      .getAllByRole("button", { name: /^Move .* up$/ })
      .map((b) => b.getAttribute("aria-label"));
    expect(new Set(ups).size).toBe(3);
    for (const b of screen.getAllByRole("button", { name: /^Move / }))
      expect(b.className).toMatch(/min-h-\[44px\]/);
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(onSubmit).toHaveBeenCalledWith([2, 0, 1]);
  });

  it("shows why answering is off, with Lock in disabled", () => {
    wrap(
      <QuizAnswerForm question={shown()} onSubmit={async () => "sent"} disabledReason="Time's up" />
    );
    expect(screen.getByText("Time's up")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });

  it("says why a send was refused", async () => {
    wrap(<QuizAnswerForm question={shown()} onSubmit={async () => "already-answered"} />);
    await click(screen.getAllByRole("radio")[0]);
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(screen.getByRole("alert")).toHaveTextContent("You've already answered");
  });

  it("says a refused send in a quiz's words: a question, never a round", async () => {
    expect(quizSubmitError("closed")).toBe(QUIZ_SEND_CLOSED);
    expect(QUIZ_SEND_CLOSED).toBe("Time's up: this question has closed.");
    expect(quizSubmitError("already-answered")).toBe("You've already answered this question.");
    expect(quizSubmitError("failed")).toBe("Couldn't send your answer. Try again.");
    expect(quizSubmitError("sent")).toBeNull();
    expect(quizSubmitError("kept")).toBeNull();

    wrap(<QuizAnswerForm question={shown()} onSubmit={async () => "closed"} />);
    await click(screen.getAllByRole("radio")[0]);
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(screen.getByRole("alert")).toHaveTextContent(QUIZ_SEND_CLOSED);
    expect(screen.queryByText(/round/)).toBeNull();
    cleanup();

    // An order question answers on the rank form: the same words.
    wrap(
      <QuizAnswerForm
        question={shown({ kind: "order", prompt: "Order these", options: ["Plan", "Do"] })}
        onSubmit={async () => "closed"}
      />
    );
    const group = screen.getByRole("group", { name: "Order these" });
    await click(within(group).getByRole("button", { name: /A\. Plan/ }));
    await click(within(group).getByRole("button", { name: /B\. Do/ }));
    await click(screen.getByRole("button", { name: "Lock in" }));
    expect(screen.getByRole("alert")).toHaveTextContent(QUIZ_SEND_CLOSED);
  });
});

describe("QuizQuestionView", () => {
  it("shows the count, the prompt and lettered options, with no controls", () => {
    render(<QuizQuestionView question={shown()} />);
    expect(screen.getByText("Question 2 of 5")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Who orders the Product Backlog?" })
    ).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["AThe Scrum Master", "BThe Product Owner", "CThe stakeholders"]);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("Right answer")).toBeNull();
  });

  it("marks the right answer and the person's own", () => {
    render(<QuizQuestionView question={shown()} correct={[1]} picked={[0]} />);
    const items = screen.getAllByRole("listitem");
    expect(within(items[1]).getByText("Right answer")).toBeInTheDocument();
    expect(within(items[0]).getByText("Your answer")).toBeInTheDocument();
    expect(within(items[2]).queryByText(/answer/)).toBeNull();
  });

  it("lists an order question's right order and the person's", () => {
    render(
      <QuizQuestionView
        question={shown({ kind: "order", options: ["Plan", "Do", "Check"] })}
        correct={[0, 1, 2]}
        picked={[2, 0, 1]}
      />
    );
    expect(screen.getByText("The right order")).toBeInTheDocument();
    expect(screen.getByText("Your order")).toBeInTheDocument();
    // Third in the right order, first in the person's.
    expect(screen.getAllByText("C. Check")).toHaveLength(2);
  });

  it("shows text as text", () => {
    const { container } = render(
      <QuizQuestionView question={shown({ prompt: '<img src=x onerror="alert(1)">' })} />
    );
    expect(container.querySelector("img")).toBeNull();
  });
});
