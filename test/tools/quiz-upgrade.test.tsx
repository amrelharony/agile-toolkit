import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank, QuizItem, QuizRun } from "@/lib/stores/workspace-types";

/**
 * Quiz (P3.5a, chain a2): the empty state; Load and Clear example with
 * Undo; the quiz form and the question form for each kind, with the worded
 * errors; add, edit (a checked copy goes back to "Check this"), reorder and
 * delete with Undo; the status chips; "Mark as checked" with Undo, refused
 * for brackets and for wording too close to the Guide; copy from a
 * built-in set by Guide part, cut to the room left, arriving checked; the
 * draft panel through the fallback (nothing written until Add, drafts
 * arrive as "Check this", "This quiz is full."); practice (playable
 * questions only, the end table, missed questions with their Guide links,
 * "Practise the missed ones", the run saved, an example quiz's run not
 * saved); Results with weak topics and Undo; the deep links; the privacy
 * line for a visitor, the owner and nothing before settled.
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
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => [] as { markdown: string; filename: string }[]);
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.push({ markdown, filename });
    return null;
  },
}));
const auth = vi.hoisted(() => ({
  value: null as null | { status: string; user: { id: string } | null },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => auth.value }));
/**
 * With `late`, the query listener mounts a commit after the page, as on a
 * full load of a prerendered page (its Suspense boundary renders on the
 * client only), so the page's own effects run before it hears the query.
 */
const params = vi.hoisted(() => ({ late: false }));
vi.mock("@/components/shared/on-search-params", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/shared/on-search-params")>();
  const { useEffect, useState } = await import("react");
  function OnSearchParams(props: Parameters<typeof actual.OnSearchParams>[0]) {
    const [ready, setReady] = useState(!params.late);
    useEffect(() => {
      if (!ready) setReady(true);
    }, [ready]);
    return ready ? <actual.OnSearchParams {...props} /> : null;
  }
  return { ...actual, OnSearchParams };
});

import { QuizClient } from "@/app/(tools)/quiz/quiz-client";
import { EXAMPLE_QUIZ_ID } from "@/app/(tools)/quiz/example";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { GUIDE_2020 } from "@/lib/scrum-guide/guide-2020";
import { guidePlainText } from "@/lib/scrum-guide/ids";
import { QUIZ_SAVED_LINE } from "@/lib/site/learning-disclosure";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { exampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const banks = () => ws().quizBanks ?? [];
const bankOf = (id: string) => banks().find((b) => b.id === id)!;

const AT = "2026-11-28T10:00:00.000Z";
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
const result = (over: Partial<QuizRun> & Pick<QuizRun, "id">): QuizRun => ({
  source: { builtInId: "flow" },
  title: "Flow and forecasting",
  mode: "practice",
  day: "2026-11-28",
  finishedAt: AT,
  questions: [{ prompt: "Q", topic: "Measures", answered: 1, right: 1 }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

/** A run of the Guide's own words, long enough to be "too close". */
const GUIDE_LINE = guidePlainText(GUIDE_2020)
  .split("\n")
  .find((l) => l.split(/\s+/).length >= 12)!
  .split(/\s+/)
  .slice(0, 10)
  .join(" ");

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
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}
const logged = (action: string) => logs.filter((l) => l.action === action);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Open My quizzes with these quizzes. */
async function openQuizzes(...quizzes: QuizBank[]) {
  useWorkspaceStore.setState({ quizBanks: quizzes });
  renderPage();
  tab("My quizzes");
}

/** Answer each question as it shows: right when `right(q)`, then move on. */
async function playThrough(questions: QuizItem[], right: (q: QuizItem) => boolean) {
  for (let i = 0; i < questions.length; i++) {
    const shown = await waitFor(() => {
      const found = questions.find((x) => screen.queryByRole("heading", { name: x.prompt }));
      if (!found) throw new Error("no question showing");
      return found;
    });
    const target = right(shown)
      ? shown.options[shown.answer[0]]
      : shown.options.find((_, j) => j !== shown.answer[0])!;
    await click(screen.getByRole("radio", { name: new RegExp(`${escape(target)}$`) }));
    await click(button("Lock in"));
    await click(button(/Next question|See your score/));
  }
}

beforeEach(() => {
  useWorkspaceStore.setState({ quizBanks: [], quizRuns: [] });
  logs.length = 0;
  exported.length = 0;
  toastSpy.mockClear();
  auth.value = null;
  params.late = false;
  window.history.replaceState(null, "", "/quiz");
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
  vi.unstubAllGlobals();
});

describe("the empty page and the example", () => {
  it("opens on Practise with the built-in sets, and My quizzes offers a new quiz or the example", async () => {
    renderPage();
    expect(screen.getByRole("tab", { name: "Practise" })).toHaveAttribute("data-state", "active");
    const from = screen.getByLabelText("Questions from") as HTMLSelectElement;
    expect(Array.from(from.options).map((o) => o.textContent)).toEqual([
      "The Scrum Guide (20)",
      "Scrum in practice (12)",
      "Product ownership (10)",
      "Flow and forecasting (10)",
      "Scrum patterns (10)",
    ]);
    tab("My quizzes");
    expect(
      screen.getByText(
        "No quizzes yet. Write your own, copy from a built-in set, or load an example."
      )
    ).toBeInTheDocument();
    expect(button("New quiz")).toBeInTheDocument();
    tab("Results");
    expect(screen.getByText(/No results yet\./)).toBeInTheDocument();
  });

  it("loads the example, and clears it with Undo", async () => {
    renderPage();
    tab("My quizzes");
    await click(button("Load an example"));
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    expect(bankOf(EXAMPLE_QUIZ_ID).questions).toHaveLength(6);
    expect(
      within(screen.getByRole("navigation", { name: "My quizzes" })).getByText(
        "6 questions · 1 to check"
      )
    ).toBeInTheDocument();
    expect((ws().quizRuns ?? []).length).toBe(3);
    await click(button("Clear example"));
    expect(banks()).toEqual([]);
    expect(ws().quizRuns).toEqual([]);
    undo("Cleared the example");
    expect(banks()).toHaveLength(1);
    expect(ws().quizRuns).toHaveLength(3);
    expect(logged(QUIZ_ACTIONS.QUIZ_CREATED)).toHaveLength(0);
  });
});

describe("quizzes and questions", () => {
  it("checks the quiz form, then makes the quiz", async () => {
    renderPage();
    tab("My quizzes");
    await click(button("New quiz"));
    await click(button("Make the quiz"));
    expect(screen.getByText("Give the quiz a title.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "  Our  DoD " } });
    await click(button("Make the quiz"));
    expect(banks()).toHaveLength(1);
    expect(banks()[0]).toMatchObject({ toolId: "quiz", title: "Our DoD", questions: [] });
    expect(screen.getByRole("heading", { level: 2, name: "Our DoD" })).toBeInTheDocument();
    expect(logged(QUIZ_ACTIONS.QUIZ_CREATED)).toEqual([
      { action: "quiz_created", payload: { quizId: banks()[0].id } },
    ]);
  });

  it("words the question form's errors, then adds a question typed by hand, ready to play", async () => {
    await openQuizzes(quiz({ id: "quiz_a" }));
    await click(button("Add a question"));
    await click(button("Add question"));
    expect(screen.getByText("Write the question.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /^Question/ }), {
      target: { value: "Who reviews code?" },
    });
    fireEvent.change(screen.getByLabelText("Option A"), { target: { value: "Same" } });
    fireEvent.change(screen.getByLabelText("Option B"), { target: { value: "same" } });
    fireEvent.change(screen.getByLabelText("Option C"), { target: { value: "Nobody" } });
    await click(button("Add question"));
    expect(screen.getByText("Two options are the same.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Option B"), { target: { value: "Someone else" } });
    await click(button("Add question"));
    expect(screen.getByText("Pick the right answer.")).toBeInTheDocument();
    await click(screen.getByRole("radio", { name: /Right answer: option B/ }));
    fireEvent.change(screen.getByLabelText(/^Topics/), { target: { value: "Reviews, reviews" } });
    await click(button("Add question"));
    expect(bankOf("quiz_a").questions[0]).toMatchObject({
      prompt: "Who reviews code?",
      options: ["Same", "Someone else", "Nobody"],
      answer: [1],
      tags: ["Reviews"],
      source: "typed",
    });
    expect(bankOf("quiz_a").questions[0].checked).toBeUndefined();
    expect(logged(QUIZ_ACTIONS.QUESTION_ADDED)[0].payload).toEqual({
      quizId: "quiz_a",
      source: "typed",
    });
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });

  it("takes every kind: several answers, true or false, an order and a poll", async () => {
    await openQuizzes(quiz({ id: "quiz_a" }));
    await click(button("Add a question"));
    const kind = () => screen.getByLabelText("Kind of question");
    const ask = (text: string) =>
      fireEvent.change(screen.getByRole("textbox", { name: /^Question/ }), {
        target: { value: text },
      });
    const opts = (...texts: string[]) =>
      texts.forEach((t, i) =>
        fireEvent.change(screen.getByLabelText(`Option ${"ABC"[i]}`), { target: { value: t } })
      );

    fireEvent.change(kind(), { target: { value: "multi" } });
    ask("Which are events?");
    opts("Review", "Planning", "Lunch");
    await click(screen.getByRole("checkbox", { name: /option A/ }));
    await click(screen.getByRole("checkbox", { name: /option B/ }));
    await click(screen.getByRole("checkbox", { name: /option C/ }));
    await click(button("Add question"));
    expect(screen.getByText("Leave at least one option wrong.")).toBeInTheDocument();
    await click(screen.getByRole("checkbox", { name: /option C/ }));
    await click(button("Add question"));

    fireEvent.change(kind(), { target: { value: "truefalse" } });
    expect(screen.queryByLabelText("Option A")).toBeNull();
    ask("True or false: retros are optional.");
    await click(screen.getByRole("radio", { name: /option B, False/ }));
    await click(button("Add question"));

    fireEvent.change(kind(), { target: { value: "order" } });
    ask("Put these in order.");
    opts("Plan", "Do", "Review");
    await click(button("Add question"));

    fireEvent.change(kind(), { target: { value: "poll" } });
    ask("Pair or mob?");
    opts("Pair", "Mob", "Alone");
    await click(button("Add question"));

    const saved = bankOf("quiz_a").questions;
    expect(saved.map((x) => [x.kind, x.answer])).toEqual([
      ["multi", [0, 1]],
      ["truefalse", [1]],
      ["order", [0, 1, 2]],
      ["poll", []],
    ]);
    expect(saved[1].options).toEqual(["True", "False"]);
  });

  it("refuses a question with [brackets] left", async () => {
    await openQuizzes(quiz({ id: "quiz_a" }));
    await click(button("Add a question"));
    fireEvent.change(screen.getByRole("textbox", { name: /^Question/ }), {
      target: { value: "Who does [what]?" },
    });
    fireEvent.change(screen.getByLabelText("Option A"), { target: { value: "A" } });
    fireEvent.change(screen.getByLabelText("Option B"), { target: { value: "B" } });
    fireEvent.change(screen.getByLabelText("Option C"), { target: { value: "C" } });
    await click(screen.getByRole("radio", { name: /Right answer: option A/ }));
    await click(button("Add question"));
    expect(screen.getByText("Fill in [the brackets] first.")).toBeInTheDocument();
    expect(bankOf("quiz_a").questions).toEqual([]);
  });

  it("edits a question: a checked copy that changes goes back to Check this, a typed one stays ready", async () => {
    await openQuizzes(
      quiz({
        id: "quiz_a",
        questions: [
          q("qq_copy", { source: "bank", checked: true, ref: "scrum-guide-01" }),
          q("qq_mine"),
        ],
      })
    );
    await click(button("Edit: Question qq_copy?"));
    fireEvent.change(screen.getByRole("textbox", { name: /^Question/ }), {
      target: { value: "Reworded?" },
    });
    await click(button("Save question"));
    expect(bankOf("quiz_a").questions[0]).toMatchObject({
      prompt: "Reworded?",
      checked: false,
      source: "bank",
    });
    expect(screen.getByText("Check this")).toBeInTheDocument();
    await click(button("Edit: Question qq_mine?"));
    fireEvent.change(screen.getByRole("textbox", { name: /^Question/ }), {
      target: { value: "Mine, reworded?" },
    });
    await click(button("Save question"));
    expect(bankOf("quiz_a").questions[1].checked).toBeUndefined();
    expect(logged(QUIZ_ACTIONS.QUIZ_UPDATED)).toHaveLength(2);
  });

  it("moves questions with buttons named after them, and deletes one with Undo", async () => {
    await openQuizzes(quiz({ id: "quiz_a", questions: [q("qq_1"), q("qq_2"), q("qq_3")] }));
    expect(button("Move up: Question qq_1?")).toBeDisabled();
    await click(button("Move down: Question qq_1?"));
    expect(bankOf("quiz_a").questions.map((x) => x.id)).toEqual(["qq_2", "qq_1", "qq_3"]);
    expect(screen.getByText("Question qq_1?")).toHaveFocus();
    await click(button("Delete: Question qq_1?"));
    expect(bankOf("quiz_a").questions.map((x) => x.id)).toEqual(["qq_2", "qq_3"]);
    expect(screen.getByText("Question qq_3?")).toHaveFocus();
    expect(logged(QUIZ_ACTIONS.QUESTION_REMOVED)).toHaveLength(1);
    undo(/^Deleted “Question qq_1\?”/);
    expect(bankOf("quiz_a").questions.map((x) => x.id)).toEqual(["qq_2", "qq_1", "qq_3"]);
  });

  it("deletes the quiz with Undo", async () => {
    await openQuizzes(quiz({ id: "quiz_a", title: "Gone soon" }));
    await click(button("Delete quiz"));
    expect(banks()).toEqual([]);
    expect(logged(QUIZ_ACTIONS.QUIZ_REMOVED)[0].payload).toEqual({ quizId: "quiz_a" });
    undo("Deleted “Gone soon”");
    expect(banks()).toHaveLength(1);
  });
});

describe("what another tab saved meanwhile, and where focus goes", () => {
  /** What another tab saves: the store changes under the open form. */
  const elsewhere = (fn: (b: QuizBank) => QuizBank) =>
    act(() => useWorkspaceStore.setState({ quizBanks: banks().map(fn) }));

  it("saves only what the quiz form changed", async () => {
    await openQuizzes(quiz({ id: "quiz_a", title: "Old title", about: "Old words" }));
    await click(button("Edit quiz"));
    expect(screen.getByLabelText(/^Title/)).toHaveFocus();
    elsewhere((b) => ({ ...b, about: "From the other tab" }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "New title" } });
    await click(button("Save quiz"));
    expect(bankOf("quiz_a")).toMatchObject({ title: "New title", about: "From the other tab" });
    await click(button("Edit quiz"));
    fireEvent.change(screen.getByLabelText(/^About/), { target: { value: "" } });
    await click(button("Save quiz"));
    expect(bankOf("quiz_a").about).toBeUndefined();
  });

  it("saves a title set back, and an about text cleared, after another tab changed them", async () => {
    await openQuizzes(quiz({ id: "quiz_a", title: "Alpha" }));
    const open = async () => {
      await click(button("Edit quiz"));
      elsewhere((b) => ({ ...b, title: "Beta", about: "From the other tab" }));
      expect(screen.getByLabelText(/^Title/)).toHaveValue("Beta");
      expect(screen.getByLabelText(/^About/)).toHaveValue("From the other tab");
    };
    await open();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Alpha" } });
    fireEvent.change(screen.getByLabelText(/^About/), { target: { value: "" } });
    await click(button("Save quiz"));
    expect(bankOf("quiz_a").title).toBe("Alpha");
    expect(bankOf("quiz_a").about).toBeUndefined();
    // Left alone, the other tab's words stay.
    await open();
    await click(button("Save quiz"));
    expect(bankOf("quiz_a")).toMatchObject({ title: "Beta", about: "From the other tab" });
  });

  it("closes the quiz form when the quiz is deleted elsewhere, instead of renaming the next one", async () => {
    await openQuizzes(
      quiz({ id: "quiz_a", title: "Mine" }),
      quiz({ id: "quiz_b", title: "Other" })
    );
    await click(button("Edit quiz"));
    act(() => useWorkspaceStore.setState({ quizBanks: banks().filter((b) => b.id !== "quiz_a") }));
    expect(screen.queryByRole("button", { name: "Save quiz" })).toBeNull();
    expect(button("Edit quiz")).toBeInTheDocument();
  });

  it("saves only what the question form changed, its options and answer as one", async () => {
    await openQuizzes(
      quiz({ id: "quiz_a", questions: [q("qq_1", { tags: ["Old"], checked: true })] })
    );
    const change = (over: Partial<QuizItem>) =>
      elsewhere((b) => ({ ...b, questions: b.questions.map((x) => ({ ...x, ...over })) }));
    await click(button("Edit: Question qq_1?"));
    expect(screen.getByRole("textbox", { name: /^Question/ })).toHaveFocus();
    change({ tags: ["Other tab"], options: ["Wrong", "Right"], answer: [1] });
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: "Because" } });
    await click(button("Save question"));
    expect(bankOf("quiz_a").questions[0]).toMatchObject({
      explain: "Because",
      tags: ["Other tab"],
      options: ["Wrong", "Right"],
      answer: [1],
      checked: true,
    });
    await click(button("Edit: Question qq_1?"));
    change({ prompt: "Reworded elsewhere?" });
    await click(screen.getByRole("radio", { name: /Right answer: option A/ }));
    await click(button("Save question"));
    expect(bankOf("quiz_a").questions[0]).toMatchObject({
      prompt: "Reworded elsewhere?",
      options: ["Wrong", "Right"],
      answer: [0],
      checked: false,
    });
  });

  it("keeps the keyboard's place in the question form", async () => {
    await openQuizzes(quiz({ id: "quiz_a", questions: [q("qq_1", { checked: false })] }));
    await click(button(/^Check: /));
    expect(screen.getByText("Question qq_1?")).toHaveFocus();
    await click(button("Add a question"));
    await click(button("Remove option C"));
    await waitFor(() => expect(button("Add an option")).toHaveFocus());
    for (let i = 0; i < 3; i++) await click(button("Add an option"));
    expect(button("Add an option")).toBeInTheDocument();
    await click(button("Add an option"));
    expect(screen.queryByRole("button", { name: "Add an option" })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("Option F")).toHaveFocus());
    await click(button("Remove option D"));
    await waitFor(() => expect(button("Remove option D")).toHaveFocus());
    await click(button("Cancel"));
    expect(button("Add a question")).toHaveFocus();
  });
});

describe("checking drafts", () => {
  it("shows each question's status chip", async () => {
    await openQuizzes(
      quiz({
        id: "quiz_a",
        questions: [
          q("qq_ready"),
          q("qq_draft", { checked: false, source: "ai" }),
          q("qq_brackets", { checked: false, source: "ai", prompt: "Who [does] it?" }),
        ],
      })
    );
    await waitFor(() => expect(screen.getAllByText("Ready")).toHaveLength(1));
    expect(screen.getByText("Check this")).toBeInTheDocument();
    expect(screen.getByText("Has [brackets] to fill")).toBeInTheDocument();
    expect(
      screen.getByText(/3 questions · 2 to check · 1 of 3 questions is ready/)
    ).toBeInTheDocument();
  });

  it("marks a clean draft as checked with Undo, and refuses one with brackets, saying why", async () => {
    await openQuizzes(
      quiz({
        id: "quiz_a",
        questions: [
          q("qq_draft", { checked: false, source: "ai" }),
          q("qq_brackets", { checked: false, source: "ai", prompt: "Who [does] it?" }),
        ],
      })
    );
    await click(button("Check: Who [does] it?"));
    const refuse = button("Mark as checked");
    expect(refuse).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText("Fill in [the brackets] first: edit the question.")
    ).toBeInTheDocument();
    await click(refuse);
    expect(bankOf("quiz_a").questions[1].checked).toBe(false);
    await click(button("Close"));

    await click(button("Check: Question qq_draft?"));
    expect(screen.getByText("Right answer")).toBeInTheDocument();
    await waitFor(() => expect(button("Mark as checked")).not.toHaveAttribute("aria-disabled"));
    await click(button("Mark as checked"));
    expect(bankOf("quiz_a").questions[0].checked).toBe(true);
    expect(logged(QUIZ_ACTIONS.QUESTION_CHECKED)[0].payload).toEqual({
      quizId: "quiz_a",
      count: 1,
    });
    undo("Marked as checked");
    expect(bankOf("quiz_a").questions[0].checked).toBe(false);
  });

  it("shows an order question's right order from its answer, and edits it in that order", async () => {
    const shuffled = {
      kind: "order" as const,
      options: ["Review", "Plan", "Do"],
      answer: [1, 2, 0],
      source: "ai" as const,
    };
    await openQuizzes(
      quiz({
        id: "quiz_a",
        questions: [
          q("qq_draft", { ...shuffled, checked: false, prompt: "Put these in order?" }),
          q("qq_ready", { ...shuffled, checked: true, prompt: "Order these too?" }),
        ],
      })
    );
    await click(button("Check: Put these in order?"));
    const list = screen.getByRole("list", { name: "The right order, first to last:" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["1. Plan", "2. Do", "3. Review"]);
    expect(screen.queryByText("Right answer")).toBeNull();
    await click(button("Close"));

    await click(button("Edit: Order these too?"));
    expect(
      ["A", "B", "C"].map((l) => (screen.getByLabelText(`Option ${l}`) as HTMLInputElement).value)
    ).toEqual(["Plan", "Do", "Review"]);
    await click(button("Save question"));
    expect(bankOf("quiz_a").questions[1]).toMatchObject({
      options: ["Plan", "Do", "Review"],
      answer: [0, 1, 2],
      checked: true,
    });
  });

  it("refuses a draft that repeats the Guide's wording, and only notes it on a typed question", async () => {
    await openQuizzes(
      quiz({
        id: "quiz_a",
        questions: [
          q("qq_close", { checked: false, source: "ai", prompt: `${GUIDE_LINE}?` }),
          q("qq_typed", { prompt: `Typed: ${GUIDE_LINE}?` }),
        ],
      })
    );
    expect(await screen.findByText("Too close to the Guide's wording")).toBeInTheDocument();
    expect(
      screen.getByText("This repeats the Guide's wording. That's fine for your own use.")
    ).toBeInTheDocument();
    await click(button(new RegExp(`^Check: `)));
    expect(button("Mark as checked")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Reword it first/)).toBeInTheDocument();
  });

  it("checks copies too: a copy reworded into the Guide's words, by Amr or by hand, can't be marked as checked", async () => {
    await openQuizzes(
      quiz({
        id: "quiz_a",
        questions: [
          q("qq_copy", { source: "bank", checked: true, ref: "scrum-guide-01" }),
          q("qq_amr", {
            source: "bank",
            checked: false,
            ref: "scrum-guide-02",
            prompt: `Amr: ${GUIDE_LINE}?`,
          }),
        ],
      })
    );
    // Amr's reworded copy, unchecked by the CRUD.
    expect(await screen.findByText("Too close to the Guide's wording")).toBeInTheDocument();
    // A checked copy edited by hand into the Guide's words.
    await click(button("Edit: Question qq_copy?"));
    fireEvent.change(screen.getByRole("textbox", { name: /^Question/ }), {
      target: { value: `${GUIDE_LINE}?` },
    });
    await click(button("Save question"));
    expect(bankOf("quiz_a").questions[0]).toMatchObject({ checked: false, ref: "scrum-guide-01" });
    await waitFor(() =>
      expect(screen.getAllByText("Too close to the Guide's wording")).toHaveLength(2)
    );
    await click(screen.getAllByRole("button", { name: /^Check: / })[0]);
    expect(button("Mark as checked")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Reword it first/)).toBeInTheDocument();
  });
});

describe("copy from a built-in set", () => {
  it("copies picked questions by Scrum Guide part, arriving checked, with Undo", async () => {
    await openQuizzes(quiz({ id: "quiz_a" }));
    await click(button("Copy from a built-in set"));
    const part = (await screen.findByLabelText("Scrum Guide part")) as HTMLSelectElement;
    fireEvent.change(part, { target: { value: "values" } });
    const boxes = within(screen.getByRole("group", { name: "Questions to copy" })).getAllByRole(
      "checkbox"
    );
    expect(boxes.length).toBeGreaterThan(0);
    await click(boxes[0]);
    await click(button("Copy 1 question"));
    const copied = bankOf("quiz_a").questions;
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatchObject({ checked: true, source: "bank" });
    expect(copied[0].ref).toMatch(/^scrum-guide-\d{2}$/);
    expect(logged(QUIZ_ACTIONS.QUESTIONS_COPIED)[0].payload).toEqual({
      quizId: "quiz_a",
      builtInId: "scrum-guide",
      count: 1,
    });
    undo("Copied 1 question");
    expect(bankOf("quiz_a").questions).toEqual([]);
  });

  it("cuts the picks to the room left in the quiz", async () => {
    const filler = Array.from({ length: QUIZ_CAPS.bankItems - 1 }, (_, i) => q(`qq_${i}`));
    await openQuizzes(quiz({ id: "quiz_a", questions: filler }));
    await click(button("Copy from a built-in set"));
    expect(await screen.findByText(/Pick up to 1 at once\./)).toBeInTheDocument();
    const boxes = within(screen.getByRole("group", { name: "Questions to copy" })).getAllByRole(
      "checkbox"
    );
    await click(boxes[0]);
    expect(boxes[1]).toBeDisabled();
  });
});

describe("drafting questions", () => {
  it("drafts without AI: nothing written until Add, then each arrives as Check this, with Undo", async () => {
    await openQuizzes(quiz({ id: "quiz_a", questions: [q("qq_1")] }));
    await click(button("Draft questions"));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    fireEvent.change(await screen.findByLabelText(/^Topic/), {
      target: { value: "Product Backlog ordering by the Product Owner" },
    });
    await click(button("Draft without AI"));
    expect(await screen.findByText(/Suggested without AI/)).toBeInTheDocument();
    expect(
      screen.getByText("Drafts can't be played until you mark them as checked.")
    ).toBeInTheDocument();
    expect(bankOf("quiz_a").questions).toHaveLength(1);
    const adds = screen
      .getAllByRole("button", { name: /^Add\b/ })
      .filter((b) => b.textContent === "Add");
    await click(adds[0]);
    const added = bankOf("quiz_a").questions;
    expect(added).toHaveLength(2);
    expect(added[1]).toMatchObject({ checked: false, source: "ai" });
    expect(logged(QUIZ_ACTIONS.QUESTIONS_DRAFTED)[0].payload).toMatchObject({
      quizId: "quiz_a",
      source: "fallback",
      count: 1,
    });
    await click(button(/^Add all/));
    expect(bankOf("quiz_a").questions.length).toBeGreaterThan(2);
    undo(/^Added \d+ drafted questions?$/);
    expect(bankOf("quiz_a").questions).toHaveLength(2);
    expect(screen.getAllByText("Check this").length).toBeGreaterThan(0);
  });

  // A full quiz draws all 80 question rows, and each query and click goes
  // over them: on a loaded CI runner it took half of vitest's 5 s default.
  it("says a full quiz is full", async () => {
    const full = Array.from({ length: QUIZ_CAPS.bankItems }, (_, i) => q(`qq_${i}`));
    await openQuizzes(quiz({ id: "quiz_a", questions: full }));
    await click(button("Draft questions"));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    fireEvent.change(await screen.findByLabelText(/^Topic/), { target: { value: "Reviews" } });
    expect(button("Draft without AI")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getAllByText("This quiz is full.").length).toBeGreaterThan(0);
  }, 15_000);
});

describe("practice", () => {
  const right = q("qq_right", { tags: ["Reviews"] });
  const second = q("qq_second", { tags: ["Reviews"] });
  const draft = q("qq_draft", { checked: false, source: "ai" });
  const poll = q("qq_poll", { kind: "poll", answer: [] });

  async function startOn(id: string) {
    fireEvent.change(screen.getByLabelText("Questions from"), { target: { value: id } });
    await click(button("Start practice"));
  }

  it("scores a multi-tag question under the selected topic and keeps the active reading link separate", async () => {
    const copy = q("qq_multi", {
      tags: ["Reviews", "Quality"],
      ref: "scrum-guide-02",
      source: "bank",
      checked: true,
    });
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_a", questions: [copy] })] });
    renderPage();
    fireEvent.change(screen.getByLabelText("Questions from"), { target: { value: "quiz_a" } });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Quality" } });
    await click(button("Start practice"));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    await screen.findByText("Question 1 of 1");
    const wrong = copy.options.find((_, i) => i !== copy.answer[0])!;
    await click(screen.getByRole("radio", { name: new RegExp(`${escape(wrong)}$`) }));
    await click(button("Lock in"));
    expect(screen.getByRole("link", { name: /Read it in the Scrum Guide/ })).toHaveAttribute(
      "target",
      "_blank"
    );
    await click(button("See your score"));
    expect(await screen.findByRole("rowheader", { name: "Quality" })).toBeVisible();
    expect(ws().quizRuns?.[0].questions[0]).toMatchObject({ topic: "Quality", right: 0 });
  });

  it("announces the cap and omitted count before starting a large bank", () => {
    const questions = Array.from({ length: 53 }, (_, i) => q(`qq_${i}`));
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_a", questions })] });
    renderPage();
    fireEvent.change(screen.getByLabelText("Questions from"), { target: { value: "quiz_a" } });
    fireEvent.change(screen.getByLabelText("How many"), { target: { value: "0" } });
    expect(button("Start practice")).toHaveAccessibleDescription(
      "Practice picks 50 of 53 ready questions at random. This round leaves out 3."
    );
  });

  it("plays only playable questions, then shows the score and topics, and saves the run", async () => {
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_a", questions: [right, second, draft, poll] })],
    });
    renderPage();
    expect(screen.getByText("Team quiz").closest("select")).toBeTruthy();
    await startOn("quiz_a");
    expect(await screen.findByText("Question 1 of 2")).toBeInTheDocument();
    await playThrough([right, second], (x) => x.id === right.id);
    expect(await screen.findByRole("heading", { name: "1 of 2 right" })).toHaveFocus();
    expect(screen.getByRole("rowheader", { name: "Reviews" })).toBeInTheDocument();
    expect(screen.getByText("Saved to Results.")).toBeInTheDocument();
    const runs = ws().quizRuns ?? [];
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ mode: "practice", source: { quizId: "quiz_a" } });
    expect(runs[0].questions.map((x) => [x.topic, x.answered])).toEqual([
      ["Reviews", 1],
      ["Reviews", 1],
    ]);
    expect(logged(QUIZ_ACTIONS.PRACTICE_FINISHED)[0].payload).toEqual({
      runId: runs[0].id,
      questions: 2,
      right: 1,
    });
  });

  it("lists missed questions with their Guide link, and practises just the missed ones", async () => {
    const copy = q("qq_copy", { ref: "scrum-guide-02", source: "bank", checked: true });
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_a", questions: [copy, right] })] });
    renderPage();
    await startOn("quiz_a");
    await screen.findByText("Question 1 of 2");
    await playThrough([copy, right], (x) => x.id === right.id);
    await screen.findByRole("heading", { name: "1 of 2 right" });
    const link = screen.getByRole("link", {
      name: /Read it in the Scrum Guide: Question qq_copy\?/,
    });
    expect(link.getAttribute("href")).toMatch(/^\/scrum-guide#sg-/);
    expect(link).toHaveAttribute("target", "_blank");
    await click(button("Practise the missed ones"));
    expect(await screen.findByText("Question 1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: copy.prompt })).toBeInTheDocument();
  });

  it("doesn't save a run on the example quiz", async () => {
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: exampleId("quiz-x"), questions: [right] })],
    });
    renderPage();
    await startOn(exampleId("quiz-x"));
    await screen.findByText("Question 1 of 1");
    await playThrough([right], () => true);
    expect(await screen.findByText("Example quizzes aren't saved to Results.")).toBeInTheDocument();
    expect(ws().quizRuns).toEqual([]);
  });

  it("says when nothing in a quiz can be played yet", async () => {
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_a", questions: [draft, poll] })] });
    renderPage();
    await startOn("quiz_a");
    expect(
      await screen.findByText(
        "Nothing here can be played yet: check the drafts in My quizzes first."
      )
    ).toBeInTheDocument();
  });

  it("practises a built-in set, keeping the game when you switch tabs", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("How many"), { target: { value: "5" } });
    await click(button("Start practice"));
    expect(await screen.findByText("Question 1 of 5")).toBeInTheDocument();
    tab("Results");
    tab("Practise");
    expect(screen.getByText("Question 1 of 5")).toBeInTheDocument();
  });
});

describe("results", () => {
  it("lists runs with weak topics, practises one again, and deletes a run with Undo", async () => {
    const weak = Array.from({ length: 4 }, (_, i) => ({
      prompt: `Measure ${i}`,
      topic: "Measures",
      answered: 1,
      right: i === 0 ? 1 : 0,
    }));
    useWorkspaceStore.setState({
      quizRuns: [
        result({ id: "qrun_weak", questions: weak }),
        result({
          id: "qrun_live",
          mode: "live",
          players: 8,
          title: "Team round",
          finishedAt: "2026-11-27T10:00:00.000Z",
          day: "2026-11-27",
          questions: [{ prompt: "Who orders?", answered: 8, right: 2 }],
        }),
      ],
    });
    renderPage();
    tab("Results");
    expect(screen.getByText("Measures")).toBeInTheDocument();
    expect(screen.getByText(/8 players, 25% right/)).toBeInTheDocument();
    expect(exported.some((e) => e.filename === "quiz-results")).toBe(true);
    await click(button("Practise Measures again"));
    expect(screen.getByRole("tab", { name: "Practise" })).toHaveAttribute("data-state", "active");
    expect((screen.getByLabelText("Questions from") as HTMLSelectElement).value).toBe("flow");
    expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("Measures");

    tab("Results");
    await click(button("Delete result 2: Team round, 27 Nov 2026, 8 players, 25% right"));
    expect((ws().quizRuns ?? []).map((r) => r.id)).toEqual(["qrun_weak"]);
    expect(logged(QUIZ_ACTIONS.RUN_REMOVED)[0].payload).toEqual({ runId: "qrun_live" });
    undo(/^Deleted the result of “Team round”/);
    expect(ws().quizRuns).toHaveLength(2);
  });

  it("moves focus to the empty state when the last result is deleted", async () => {
    useWorkspaceStore.setState({ quizRuns: [result({ id: "qrun_only", title: "Only run" })] });
    renderPage();
    tab("Results");
    await click(button(/^Delete result 1: Only run/));
    expect(ws().quizRuns).toEqual([]);
    const empty = screen.getByText(/No results yet\./).closest<HTMLElement>("[tabindex='-1']");
    expect(empty).not.toBeNull();
    expect(empty).toHaveFocus();
  });

  it("names each Delete uniquely, even for the same set practised twice in a day with the same score", () => {
    useWorkspaceStore.setState({
      quizRuns: [
        result({ id: "qrun_a", finishedAt: "2026-11-28T11:00:00.000Z" }),
        result({ id: "qrun_b" }),
      ],
    });
    renderPage();
    tab("Results");
    const names = screen
      .getAllByRole("button", { name: /^Delete result/ })
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([
      "Delete result 1: Flow and forecasting, 28 Nov 2026, 1 of 1 right",
      "Delete result 2: Flow and forecasting, 28 Nov 2026, 1 of 1 right",
    ]);
  });
});

describe("links and the saving line", () => {
  it("opens a quiz from ?quiz=", async () => {
    window.history.replaceState(null, "", "/quiz?quiz=quiz_b");
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_a", title: "First" }), quiz({ id: "quiz_b", title: "Second" })],
    });
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: "Second" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("opens a result from ?run=", async () => {
    window.history.replaceState(null, "", "/quiz?run=qrun_x");
    useWorkspaceStore.setState({ quizRuns: [result({ id: "qrun_x", title: "Opened run" })] });
    renderPage();
    await waitFor(() =>
      expect(screen.getByText("Opened run").closest("details")).toHaveAttribute("open")
    );
  });

  it("opens a ?run= result once: leaving Results and coming back doesn't open it again", async () => {
    window.history.replaceState(null, "", "/quiz?run=qrun_x");
    useWorkspaceStore.setState({ quizRuns: [result({ id: "qrun_x", title: "Opened run" })] });
    renderPage();
    const details = () => screen.getByText("Opened run").closest("details")!;
    await waitFor(() => expect(details()).toHaveAttribute("open"));
    expect(details().querySelector("summary")).toHaveFocus();
    act(() => {
      details().open = false;
    });
    tab("Practise");
    tab("Results");
    expect(details()).not.toHaveAttribute("open");
    expect(details().querySelector("summary")).not.toHaveFocus();
  });

  it("applies a practice request once: leaving Practise and coming back doesn't apply it again", async () => {
    const weak = Array.from({ length: 4 }, (_, i) => ({
      prompt: `Measure ${i}`,
      topic: "Measures",
      answered: 1,
      right: 0,
    }));
    useWorkspaceStore.setState({ quizRuns: [result({ id: "qrun_weak", questions: weak })] });
    renderPage();
    tab("Results");
    await click(button("Practise Measures again"));
    expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("Measures");
    expect(button("Start practice")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "" } });
    tab("Results");
    tab("Practise");
    expect((screen.getByLabelText("Questions from") as HTMLSelectElement).value).not.toBe("flow");
    expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("");
    expect(button("Start practice")).not.toHaveFocus();
  });

  it("opens the practice picker from ?practice= with the topic after the #, then clears both", async () => {
    window.history.replaceState(null, "", "/quiz?practice=flow#topic=Work%20in%20progress");
    renderPage();
    await waitFor(() =>
      expect((screen.getByLabelText("Questions from") as HTMLSelectElement).value).toBe("flow")
    );
    expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("Work in progress");
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("");
  });

  it("keeps the topic after the # on a full load, where the query listener mounts after the page", async () => {
    params.late = true;
    window.history.replaceState(null, "", "/quiz?practice=flow#topic=Work%20in%20progress");
    renderPage();
    await waitFor(() =>
      expect((screen.getByLabelText("Questions from") as HTMLSelectElement).value).toBe("flow")
    );
    expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("Work in progress");
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("");
  });

  it("still reads a topic after the # alone, on load and when the hash changes", async () => {
    window.history.replaceState(null, "", "/quiz#topic=Work%20in%20progress");
    renderPage();
    fireEvent.change(screen.getByLabelText("Questions from"), { target: { value: "flow" } });
    expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("");
    act(() => {
      window.history.replaceState(null, "", "/quiz#topic=Forecasting");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() =>
      expect((screen.getByLabelText("Topic") as HTMLSelectElement).value).toBe("Forecasting")
    );
    expect((screen.getByLabelText("Questions from") as HTMLSelectElement).value).toBe("flow");
    expect(window.location.hash).toBe("");
  });

  it("says where things are saved: for a visitor, for the owner, and nothing before auth settles", () => {
    const { unmount } = renderPage();
    expect(screen.getByText(QUIZ_SAVED_LINE.visitor)).toBeInTheDocument();
    unmount();
    auth.value = { status: "authenticated", user: { id: "owner" } };
    const owner = renderPage();
    expect(screen.getByText(QUIZ_SAVED_LINE.owner)).toBeInTheDocument();
    owner.unmount();
    auth.value = { status: "loading", user: null };
    renderPage();
    expect(screen.queryByText(QUIZ_SAVED_LINE.visitor)).toBeNull();
    expect(screen.queryByText(QUIZ_SAVED_LINE.owner)).toBeNull();
  });

  it("exports the shown quiz with its answers", async () => {
    await openQuizzes(quiz({ id: "quiz_a", title: "Our DoD!", questions: [q("qq_1")] }));
    const last = exported.filter((e) => e.filename === "quiz-our-dod").pop();
    expect(last?.markdown).toContain("# Our DoD!");
    expect(last?.markdown).toContain("(answer)");
  });
});
