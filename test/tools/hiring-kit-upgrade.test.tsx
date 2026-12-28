import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  HiringPlan,
  HiringStage,
  SkillsMatrix,
  TeamMember,
} from "@/lib/stores/workspace-types";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import { exampleId } from "@/lib/utils/example-id";
import { HIRING_LOCKED_TEXT } from "@/lib/hiring/lock";
import { bankFor } from "@/lib/hiring/bank";
import { SKILLS_MATRIX_ID } from "@/lib/skills/coverage";
import * as hiringLite from "@/lib/ai/tasks/hiring-kit.lite";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";
import {
  HIRING_CHECK_LIMITS_LINE,
  HIRING_FAIRNESS_NOTE,
  HIRING_PRACTICE_LINE,
  HIRING_QUESTIONS_AI_LINE,
  HIRING_REVIEW_AI_LINE,
} from "@/lib/site/hiring-disclosure";

/**
 * The Hiring Kit's plan side on workspace.hiringPlans: the empty state and
 * the example (Clear example with Undo, never logged); starting a plan from
 * each template or blank; competencies (weights, anchors, Add a
 * competency, a name taken, Remove with Undo, the Skills Matrix chips with
 * their two texts); questions (Add from the bank, Write a question with
 * its checks and validation, Ask Amr for questions through its answer
 * without AI with an unfair suggestion dropped, one and all with Undo);
 * Check the questions without AI (a rewrite used with Undo, off on a
 * locked plan); stages and their warnings, interviewers never added to
 * the team; a locked plan (read-only fields, the lock line, Save a copy);
 * the status with closedAt; Remove plan with Undo; Practice (each drawn
 * once, the timer claim, the reveal, nothing saved or logged); the export
 * with no candidate data; `?plan=` and `?practice`; the AI lines only while
 * the buttons will send.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const auth = vi.hoisted(() => ({ value: null as unknown }));
const exported = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/hiring-kit",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => auth.value }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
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
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (props: { markdown?: string }) => {
    exported.props = props as Record<string, unknown>;
    return <pre data-testid="export-markdown">{props.markdown}</pre>;
  },
}));

import { HiringKitClient } from "@/app/(tools)/hiring-kit/hiring-kit-client";
import { LOCKED_REASON } from "@/app/(tools)/hiring-kit/review-panel";

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-30T09:00:00.000Z";
const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const plan = (over: Partial<HiringPlan> = {}): HiringPlan => ({
  id: "hire_a",
  role: "Product Owner",
  template: "product-owner",
  status: "open",
  competencies: [
    {
      id: "c1",
      name: "Ordering the backlog",
      weight: 2,
      bankId: "po-ordering",
      low: "Orders by who asked last.",
      high: "Orders by value and can explain it.",
    },
    { id: "c2", name: "Working with stakeholders", weight: 3 },
  ],
  questions: [
    {
      id: "q1",
      competencyId: "c1",
      text: "Do you like ordering a backlog for a busy team?",
      kind: "past",
      lookFor: ["Value"],
    },
  ],
  stages: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const stored = () => ws().hiringPlans ?? [];
const storedPlan = (id = "hire_a") => stored().find((p) => p.id === id)!;
const logged = (action: string) => logs.filter((l) => l.action === action);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
/** What the polite live region says once the announcer's delay has passed. */
const announced = async () => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 80)));
  return screen.getByTestId("live-polite").textContent;
};

const renderPage = async () => {
  const view = render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <HiringKitClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await screen.findByRole("tab", { name: "Plan" }, LOADED);
  return view;
};

beforeAll(async () => {
  await Promise.all([
    import("@/app/(tools)/hiring-kit/practice-tab"),
    import("@/app/(tools)/hiring-kit/bank-dialog"),
    import("@/lib/skills/coverage"),
  ]);
});

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  auth.value = null;
  exported.props = null;
  localStorage.clear();
  window.history.replaceState(null, "", "/hiring-kit");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ hiringPlans: [], teamMembers: [], skillsMatrices: [] });
  useDockTimer.setState({ timer: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the empty page and the example", () => {
  it("says where to start, loads the locked example, and clears it with Undo, unlogged", async () => {
    await renderPage();
    expect(
      screen.getByText("No hiring plan yet. Start one for a role, or load an example.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    // The example loads on click.
    expect(
      await screen.findByRole("heading", { name: "Scrum Master, payments team" })
    ).toBeInTheDocument();
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    expect(screen.getByText(HIRING_LOCKED_TEXT)).toBeInTheDocument();
    expect(stored()[0].competencies).toHaveLength(5);
    expect(stored()[0].questions).toHaveLength(10);
    expect(stored()[0].stages.flatMap((s) => s.interviewers)).toEqual(["Sam", "Priya", "Sam"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(stored()).toEqual([]);
    undoLast();
    expect(stored()).toHaveLength(1);
    expect(logs).toEqual([]);
  });

  it("reads a malformed stored row without crashing", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [{ id: "hire_bad", role: 5, competencies: "x" } as unknown as HiringPlan],
    });
    await renderPage();
    expect(screen.getByRole("heading", { name: "Untitled role" })).toBeInTheDocument();
  });
});

describe("starting a plan", () => {
  it("needs a role, then starts from a template's competencies at weight 2", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    expect(await screen.findByText("Name the role.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Role/), { target: { value: "Scrum Master" } });
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    const p = stored()[0];
    expect(p).toMatchObject({ role: "Scrum Master", template: "scrum-master", status: "draft" });
    expect(p.competencies).toHaveLength(8);
    expect(p.competencies.every((c) => c.weight === 2)).toBe(true);
    expect(logged(HIRING_KIT_ACTIONS.PLAN_CREATED)[0].payload).toEqual({
      planId: p.id,
      template: "scrum-master",
    });
    expect(screen.getByRole("heading", { name: "Scrum Master" })).toBeInTheDocument();
  });

  it.each([
    ["product-owner", 8],
    ["agile-coach", 6],
    ["team-member", 5],
    ["other", 0],
  ] as const)("starts from %s with %i competencies", async (template, count) => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New plan" }));
    fireEvent.change(screen.getByLabelText(/^Role/), { target: { value: "A role" } });
    fireEvent.change(screen.getByLabelText("Template"), { target: { value: template } });
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    expect(stored()[0].competencies).toHaveLength(count);
    expect(stored()[0].template).toBe(template);
  });
});

describe("competencies", () => {
  it("shows anchors, changes a weight, and edits why it matters", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    expect(screen.getByText("Orders by who asked last.")).toBeInTheDocument();
    expect(screen.getByText("Orders by value and can explain it.")).toBeInTheDocument();
    const weight = screen.getByRole("radiogroup", { name: "Weight for Ordering the backlog" });
    fireEvent.click(within(weight).getByRole("radio", { name: "3" }));
    expect(storedPlan().competencies[0].weight).toBe(3);
    expect(logged(HIRING_KIT_ACTIONS.PLAN_UPDATED)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Edit Working with stakeholders" }));
    fireEvent.change(screen.getByLabelText("Why it matters"), {
      target: { value: "Every release needs their support." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(storedPlan().competencies[1].why).toBe("Every release needs their support.");
  });

  it("keeps a refused competency edit open, with the warning and no Saved", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Working with stakeholders" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Competency/ }), {
      target: { value: "Stakeholder trust" },
    });
    fireEvent.change(screen.getByLabelText("Why it matters"), {
      target: { value: "Every release needs their support." },
    });
    // Scored elsewhere meanwhile: the plan locks, and the rename can't be saved.
    act(() => useWorkspaceStore.setState({ hiringPlans: [plan({ lockedAt: AT })] }));
    const before = storedPlan();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(storedPlan()).toBe(before);
    const card = screen
      .getByRole("heading", { name: "Working with stakeholders" })
      .closest("li") as HTMLElement;
    expect(within(card).getByText(HIRING_LOCKED_TEXT)).toBeInTheDocument();
    expect(within(card).getByLabelText("Why it matters")).toHaveValue(
      "Every release needs their support."
    );
    expect(logged(HIRING_KIT_ACTIONS.PLAN_UPDATED)).toEqual([]);
    expect(await announced()).toBe("");
  });

  it("puts focus in a new competency's or stage's form, and back after Cancel", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    const button = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(button("Add a competency"));
    await waitFor(() => expect(screen.getByRole("textbox", { name: /^Competency/ })).toHaveFocus());
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(button("Add a competency")).toHaveFocus());
    fireEvent.click(button("Add a stage"));
    await waitFor(() => expect(screen.getByRole("textbox", { name: /^Stage/ })).toHaveFocus());
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(button("Add a stage")).toHaveFocus());
    fireEvent.click(button("Write a question"));
    fireEvent.click(button("Cancel"));
    expect(button("Write a question")).toHaveFocus();
  });

  it("adds a competency, refuses a name taken, and removes one with its questions, with Undo", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add a competency" }));
    const name = () => screen.getByRole("textbox", { name: /^Competency/ });
    fireEvent.change(name(), { target: { value: "ordering the backlog" } });
    fireEvent.click(screen.getByRole("button", { name: "Add competency" }));
    expect(
      await screen.findByText("ordering the backlog is already in this plan.")
    ).toBeInTheDocument();
    fireEvent.change(name(), { target: { value: "Outcomes" } });
    fireEvent.click(screen.getByRole("button", { name: "Add competency" }));
    expect(storedPlan().competencies.map((c) => c.name)).toContain("Outcomes");

    fireEvent.click(screen.getByRole("button", { name: "Remove Ordering the backlog" }));
    expect(storedPlan().competencies.map((c) => c.id)).not.toContain("c1");
    expect(storedPlan().questions).toEqual([]);
    undoLast();
    expect(storedPlan().competencies[0].id).toBe("c1");
    expect(storedPlan().questions.map((q) => q.id)).toEqual(["q1"]);
  });

  it("offers the Skills Matrix's gaps and one-person skills as competencies", async () => {
    const matrix = {
      id: SKILLS_MATRIX_ID,
      version: 2,
      members: [],
      skills: [
        { id: "s1", name: "Kubernetes" },
        { id: "s2", name: "Pairing" },
        { id: "s3", name: "Testing" },
        { id: exampleId("s4"), name: "Example skill" },
      ],
      grid: {
        s1: { m1: 1, m2: 0 },
        s2: { m1: 3, m2: 1 },
        s3: { m1: 3, m2: 3 },
        [exampleId("s4")]: { m1: 0, m2: 0 },
      },
      training: [],
    } as unknown as SkillsMatrix;
    useWorkspaceStore.setState({
      hiringPlans: [plan()],
      skillsMatrices: [matrix],
      teamMembers: [
        { id: "m1", name: "Ana" } as TeamMember,
        { id: "m2", name: "Ben" } as TeamMember,
      ],
    });
    await renderPage();
    const gap = await screen.findByRole("button", {
      name: "Kubernetes: nobody on the team can do this yet",
    });
    expect(
      screen.getByRole("button", { name: "Pairing: only one person can do this" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Testing:/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Example skill/ })).toBeNull();
    gap.focus();
    fireEvent.click(gap);
    expect(storedPlan().competencies.at(-1)).toMatchObject({
      name: "Kubernetes",
      why: "Nobody on the team can do this yet.",
      weight: 2,
    });
    // The pressed chip goes: focus moves to the competency it became.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Kubernetes" })).toHaveFocus());
    // The last chip takes the whole list with it: focus still lands on the new competency.
    const last = screen.getByRole("button", { name: "Pairing: only one person can do this" });
    last.focus();
    fireEvent.click(last);
    expect(screen.queryByRole("group", { name: "Hire for a gap" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pairing" })).toHaveFocus());
  });
});

describe("questions", () => {
  it("adds from the bank: the competency's questions not in the plan, with Undo", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add from the bank" }));
    const dialog = await screen.findByRole("dialog", {}, LOADED);
    const bank = bankFor("po-ordering");
    const boxes = within(dialog).getAllByRole("checkbox");
    expect(boxes).toHaveLength(bank.length);
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[1]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 2 questions" }));
    expect(storedPlan().questions.map((q) => q.bankId)).toEqual([
      undefined,
      bank[0].id,
      bank[1].id,
    ]);
    expect(logged(HIRING_KIT_ACTIONS.QUESTIONS_ADDED).at(-1)?.payload).toEqual({
      source: "bank",
      count: 2,
    });
    undoLast();
    expect(storedPlan().questions).toHaveLength(1);
  });

  it("never offers another competency's bank questions once its own are in the plan", async () => {
    const bank = bankFor("po-ordering");
    useWorkspaceStore.setState({
      hiringPlans: [
        plan({
          questions: bank.map((q, i) => ({
            id: `qb${i}`,
            competencyId: "c1",
            text: q.text,
            kind: q.kind,
            lookFor: [...q.lookFor],
            bankId: q.id,
          })),
        }),
      ],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add from the bank" }));
    const dialog = await screen.findByRole("dialog", {}, LOADED);
    expect(
      within(dialog).getByText(
        "The bank has no more questions for this competency. Write your own instead."
      )
    ).toBeInTheDocument();
    expect(within(dialog).queryAllByRole("checkbox")).toEqual([]);
  });

  it("writes a question: checks it, shows its flags, and keeps the plan's caps", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    const panel = screen.getByRole("region", { name: "Add questions" });
    fireEvent.change(within(panel).getByLabelText("Competency"), { target: { value: "c2" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Write a question" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Add question" }));
    expect(await within(panel).findByText("Write the question.")).toBeInTheDocument();
    expect(within(panel).getByText("Add at least one thing to listen for.")).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText(/^Question/), {
      target: { value: "Can you work with stakeholders?" },
    });
    expect(within(panel).getByText(/This can be answered with yes or no/)).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText(/^What to listen for/), {
      target: { value: "Gives an example" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Add question" }));
    expect(storedPlan().questions.at(-1)).toMatchObject({
      competencyId: "c2",
      text: "Can you work with stakeholders?",
      lookFor: ["Gives an example"],
    });
    expect(logged(HIRING_KIT_ACTIONS.QUESTIONS_ADDED).at(-1)?.payload).toEqual({
      source: "typed",
      count: 1,
    });
    // Added: the form empties for the next one.
    expect(within(panel).getByLabelText(/^Question/)).toHaveValue("");
  });

  it("says what to ask instead of past pay as it's typed, still lets it be added, and says the check isn't complete", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    expect(screen.getByText(HIRING_CHECK_LIMITS_LINE)).toBeInTheDocument();
    const panel = screen.getByRole("region", { name: "Add questions" });
    fireEvent.click(within(panel).getByRole("button", { name: "Write a question" }));
    const type = (value: string) =>
      fireEvent.change(within(panel).getByLabelText(/^Question/), { target: { value } });
    type("Tell me about a product you shipped for children and what you learned.");
    expect(within(panel).queryByText(/^Not about the work/)).toBeNull();
    type("What is your current salary?");
    const flag = within(panel).getByText("Not about the work:").closest("li");
    expect(flag).toHaveTextContent(
      "Not about the work: This asks what they earn or earned. In many places you may not ask this. Ask what pay they expect instead."
    );
    fireEvent.change(within(panel).getByLabelText(/^What to listen for/), {
      target: { value: "A number" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Add question" }));
    // A warning, never a block: it's in the plan, with the warning beside it.
    expect(storedPlan().questions.at(-1)?.text).toBe("What is your current salary?");
    expect(screen.getByText(/This asks what they earn or earned\./)).toBeInTheDocument();
  });

  it("keeps what was typed when Add question is refused", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    const panel = screen.getByRole("region", { name: "Add questions" });
    fireEvent.click(within(panel).getByRole("button", { name: "Write a question" }));
    const repeat = "  do you like ordering a backlog for a BUSY team?";
    fireEvent.change(within(panel).getByLabelText(/^Question/), { target: { value: repeat } });
    fireEvent.change(within(panel).getByLabelText(/^What to listen for/), {
      target: { value: "Gives an example" },
    });
    fireEvent.change(within(panel).getByLabelText(/^Follow-ups/), {
      target: { value: "What happened next?" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Add question" }));
    expect(within(panel).getByText("That question is already in the plan.")).toBeInTheDocument();
    expect(within(panel).getByLabelText(/^Question/)).toHaveValue(repeat);
    expect(within(panel).getByLabelText(/^What to listen for/)).toHaveValue("Gives an example");
    expect(within(panel).getByLabelText(/^Follow-ups/)).toHaveValue("What happened next?");
    expect(storedPlan().questions).toHaveLength(1);
    expect(logged(HIRING_KIT_ACTIONS.QUESTIONS_ADDED)).toEqual([]);
  });

  it("drafts questions without AI, drops an unfair one, and adds one or all with Undo", async () => {
    vi.spyOn(hiringLite.hiringDraftQuestionsTask, "fallback").mockReturnValue({
      questions: [
        {
          text: "Tell me about your family and the hours you can work.",
          kind: "past",
          lookFor: ["x"],
        },
        {
          text: "Tell me about a stakeholder who changed your plans.",
          kind: "past",
          lookFor: ["Listens"],
        },
        {
          text: "How would you answer a stakeholder who wants a date?",
          kind: "situation",
          lookFor: ["Range"],
        },
        {
          text: "Tell me about a review stakeholders stopped coming to.",
          kind: "past",
          lookFor: ["Asks why"],
        },
      ],
    });
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    // A visitor with AI off: the answer without AI, and no AI line.
    expect(screen.queryByText(HIRING_QUESTIONS_AI_LINE)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Questions from the bank" }));
    expect(
      await screen.findByText(
        "1 suggestion asked about something that isn't the work, so it was left out."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText("Tell me about your family and the hours you can work.")).toBeNull();
    expect(storedPlan().questions).toHaveLength(1);
    const adds = screen.getAllByRole("button", { name: /^Add: / });
    expect(adds).toHaveLength(3);
    fireEvent.click(adds[0]);
    expect(storedPlan().questions).toHaveLength(2);
    undoLast();
    expect(storedPlan().questions).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Add all 2" }));
    expect(storedPlan().questions).toHaveLength(3);
    expect(storedPlan().questions.every((q) => q.competencyId === "c1")).toBe(true);
    expect(logged(HIRING_KIT_ACTIONS.QUESTIONS_ADDED).map((l) => l.payload)).toEqual([
      { source: "bank", count: 1 },
      { source: "bank", count: 2 },
    ]);
  });

  it("shows a suggestion's follow-ups, and leaves out one whose follow-up isn't about the work", async () => {
    vi.spyOn(hiringLite.hiringDraftQuestionsTask, "fallback").mockReturnValue({
      questions: [
        {
          text: "Tell me about a time you changed how a team planned its work.",
          kind: "past",
          lookFor: ["Names what changed"],
          followUps: ["Will childcare affect the hours you can work?"],
        },
        {
          text: "Tell me about a stakeholder who changed your plans.",
          kind: "past",
          lookFor: ["Listens"],
          followUps: ["What did you tell the team?"],
        },
      ],
    });
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Questions from the bank" }));
    expect(
      await screen.findByText(
        "1 suggestion asked about something that isn't the work, so it was left out."
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Tell me about a time you changed how a team planned its work.")
    ).toBeNull();
    expect(screen.queryByText(/childcare/)).toBeNull();
    expect(
      screen.getByText("Past work · Listen for: Listens · Follow-ups: What did you tell the team?")
    ).toBeInTheDocument();
  });

  it("removes a question with Undo, and numbers its controls", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove question 1" }));
    expect(storedPlan().questions).toEqual([]);
    undoLast();
    expect(storedPlan().questions).toHaveLength(1);
  });

  it("never carries one plan's suggestions over to another with the same competency ids", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [plan(), plan({ id: "hire_b", role: "Product Owner (copy)" })],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Questions from the bank" }));
    expect(
      await screen.findByRole("region", { name: "Questions for Ordering the backlog" })
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Plan" }), {
      target: { value: "hire_b" },
    });
    expect(
      await screen.findByRole("heading", { name: "Product Owner (copy)" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Questions for Ordering the backlog" })).toBeNull();
  });
});

describe("checking the questions", () => {
  it("lists the flagged ones without AI and uses a rewrite with Undo", async () => {
    vi.spyOn(hiringLite.hiringReviewQuestionsTask, "fallback").mockReturnValue({
      reviews: [
        {
          id: "q1",
          issues: ["closed"],
          rewrite: "Tell me about the last time you reordered a backlog.",
        },
      ],
    });
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    expect(screen.queryByText(HIRING_REVIEW_AI_LINE)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check the questions" }));
    expect(
      await screen.findByText("1 question flagged by the question checks.")
    ).toBeInTheDocument();
    expect(logged(HIRING_KIT_ACTIONS.QUESTIONS_REVIEWED)[0].payload).toEqual({
      source: "rules",
      flagged: 1,
    });
    fireEvent.click(screen.getByRole("button", { name: /^Use: / }));
    expect(storedPlan().questions[0].text).toBe(
      "Tell me about the last time you reordered a backlog."
    );
    undoLast();
    expect(storedPlan().questions[0].text).toBe("Do you like ordering a backlog for a busy team?");
  });

  it("Undo of a rewrite puts back the words only: a look-for written since stays", async () => {
    vi.spyOn(hiringLite.hiringReviewQuestionsTask, "fallback").mockReturnValue({
      reviews: [{ id: "q1", issues: ["closed"], rewrite: "Tell me how you order a backlog." }],
    });
    const before = plan().questions[0];
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Check the questions" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Use: / }));
    const p = storedPlan();
    act(() =>
      useWorkspaceStore.getState().upsertHiringPlan({
        ...p,
        questions: p.questions.map((q) => ({ ...q, lookFor: ["Names the trade-off"] })),
      })
    );
    undoLast();
    expect(storedPlan().questions[0]).toEqual({ ...before, lookFor: ["Names the trade-off"] });
  });

  it("keeps each question's issues when the suggested rewrites are dismissed", async () => {
    vi.spyOn(hiringLite.hiringReviewQuestionsTask, "fallback").mockReturnValue({
      reviews: [
        {
          id: "q1",
          issues: ["closed"],
          rewrite: "Tell me about the last time you reordered a backlog.",
        },
        { id: "q2", issues: ["vague"] },
      ],
    });
    useWorkspaceStore.setState({
      hiringPlans: [
        plan({
          questions: [
            ...plan().questions,
            {
              id: "q2",
              competencyId: "c2",
              text: "Stakeholders?",
              kind: "past",
              lookFor: ["Names one"],
            },
          ],
        }),
      ],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Check the questions" }));
    expect(
      await screen.findByText("2 questions flagged by the question checks.")
    ).toBeInTheDocument();
    const rewrites = screen.getByRole("region", { name: "Suggested rewrites" });
    fireEvent.click(within(rewrites).getByRole("button", { name: /^Dismiss/ }));
    expect(screen.queryByRole("region", { name: "Suggested rewrites" })).toBeNull();
    expect(screen.getByText("2 questions flagged by the question checks.")).toBeInTheDocument();
    const flagged = screen.getByRole("list", { name: "Flagged questions" });
    expect(
      within(flagged)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["Question 1: Yes or no", "Question 2: Vague"]);
    expect(storedPlan().questions[0].text).toBe("Do you like ordering a backlog for a busy team?");
    // A used rewrite gave its question new words: dismissing drops what was said about the old.
    fireEvent.click(screen.getByRole("button", { name: "Check the questions" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Use: / }));
    expect(storedPlan().questions[0].text).toBe(
      "Tell me about the last time you reordered a backlog."
    );
    const again = screen.getByRole("region", { name: "Suggested rewrites" });
    fireEvent.click(within(again).getByRole("button", { name: /^Dismiss/ }));
    expect(screen.getByText("1 question flagged by the question checks.")).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Flagged questions" })).getByRole("listitem")
    ).toHaveTextContent("Question 2: Vague");
  });

  it("lists the question checks' flags when there is no rewrite", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Check the questions" }));
    const list = await screen.findByRole("list", { name: "Flagged questions" });
    expect(within(list).getByText("Yes or no")).toBeInTheDocument();
  });

  it("is off on a locked plan, saying why", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan({ lockedAt: AT })] });
    await renderPage();
    const button = screen.getByRole("button", { name: "Check the questions" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    // The lock line says why and what to do, once; the button only points to it.
    expect(screen.getAllByText(HIRING_LOCKED_TEXT)).toHaveLength(1);
    expect(screen.getByText(LOCKED_REASON)).toBeInTheDocument();
    fireEvent.click(button);
    expect(logged(HIRING_KIT_ACTIONS.QUESTIONS_REVIEWED)).toEqual([]);
  });
});

describe("stages", () => {
  it("adds a stage with interviewers and questions, never adding anyone to the team", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    expect(
      screen.getByText(
        "No stage yet. Add one for each interview, with its interviewers and questions."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add a stage" }));
    fireEvent.change(screen.getByLabelText(/^Stage/), { target: { value: "Panel" } });
    fireEvent.change(screen.getByLabelText(/^Minutes/), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Interviewers"), { target: { value: "Priya" } });
    expect(screen.queryByRole("button", { name: "Add to the team" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add to Interviewers" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Question 1:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add stage" }));
    expect(storedPlan().stages).toEqual([
      {
        id: expect.any(String),
        name: "Panel",
        minutes: 45,
        questionIds: ["q1"],
        interviewers: ["Priya"],
      },
    ]);
    expect(ws().teamMembers).toEqual([]);
    // Working with stakeholders has no question, so no stage asks about it.
    expect(
      screen.getByText("Working with stakeholders isn't asked in any stage.")
    ).toBeInTheDocument();
  });

  it("warns about too little time a question and a stage with nobody", async () => {
    const q = (id: string, text: string) => ({
      id,
      competencyId: "c2",
      text,
      kind: "past" as const,
      lookFor: ["x"],
    });
    useWorkspaceStore.setState({
      hiringPlans: [
        plan({
          questions: [
            ...plan().questions,
            q("q2", "Tell me about a stakeholder you won over."),
            q("q3", "Tell me about a review nobody came to."),
            q("q4", "Tell me about saying no to a sponsor."),
          ],
          stages: [
            {
              id: "s1",
              name: "Quick chat",
              minutes: 10,
              questionIds: ["q1", "q2", "q3", "q4"],
              interviewers: [],
            },
          ],
        }),
      ],
    });
    await renderPage();
    expect(
      screen.getByText(
        "Quick chat gives under 3 minutes for each question. Give it more time or fewer questions."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("Quick chat has no interviewer yet.")).toBeInTheDocument();
  });
});

describe("a locked plan", () => {
  it("keeps its scored fields read-only, says why, and saves an unlocked copy", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [
        plan({
          lockedAt: AT,
          stages: [
            { id: "s1", name: "Panel", minutes: 60, questionIds: ["q1"], interviewers: ["Ana"] },
          ],
        }),
      ],
    });
    await renderPage();
    expect(screen.getByText(HIRING_LOCKED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: /^Weight for/ })).toBeNull();
    expect(screen.getByText("Weight 2 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Ordering the backlog" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove question 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a competency" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Add questions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a stage" })).toBeNull();
    // Follow-ups still change.
    fireEvent.click(screen.getByRole("button", { name: "Edit question 1" }));
    expect(screen.queryByRole("textbox", { name: /^Question/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Follow-ups/), { target: { value: "What changed?" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(storedPlan().questions[0].followUps).toEqual(["What changed?"]);

    fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));
    const copy = stored().find((p) => p.id !== "hire_a")!;
    expect(copy).toMatchObject({
      role: "Product Owner (copy)",
      status: "draft",
      copiedFrom: "hire_a",
    });
    expect(copy.lockedAt).toBeUndefined();
    expect(logged(HIRING_KIT_ACTIONS.PLAN_COPIED)[0].payload).toEqual({
      planId: copy.id,
      from: "hire_a",
    });
    expect(screen.getByRole("heading", { name: "Product Owner (copy)" })).toBeInTheDocument();
    expect(
      screen.getByRole("radiogroup", { name: "Weight for Ordering the backlog" })
    ).toBeInTheDocument();
  });
});

describe("the plan", () => {
  it("closes the role with closedAt and a milestone, and reopens it", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    const status = screen.getByRole("radiogroup", { name: "Status" });
    fireEvent.click(within(status).getByRole("radio", { name: "Closed" }));
    expect(storedPlan()).toMatchObject({ status: "closed" });
    expect(storedPlan().closedAt).toBeTruthy();
    expect(logged(HIRING_KIT_ACTIONS.ROLE_CLOSED)[0].payload).toEqual({
      planId: "hire_a",
      candidates: 0,
    });
    fireEvent.click(within(status).getByRole("radio", { name: "Open" }));
    expect(storedPlan().closedAt).toBeUndefined();
  });

  it("writes, logs and announces nothing when the status or weight already chosen is pressed", async () => {
    const closed = plan({ status: "closed", closedAt: AT });
    useWorkspaceStore.setState({ hiringPlans: [closed] });
    await renderPage();
    const status = screen.getByRole("radiogroup", { name: "Status" });
    fireEvent.click(within(status).getByRole("radio", { name: "Closed" }));
    const weight = screen.getByRole("radiogroup", { name: "Weight for Ordering the backlog" });
    fireEvent.click(within(weight).getByRole("radio", { name: "2" }));
    expect(storedPlan()).toEqual(closed);
    expect(logs).toEqual([]);
    expect(await announced()).toBe("");
  });

  it("saves over another tab's change only what an edit form changed", async () => {
    const stage: HiringStage = {
      id: "s1",
      name: "Panel",
      minutes: 60,
      interviewers: ["Sam"],
      questionIds: ["q1"],
    };
    useWorkspaceStore.setState({ hiringPlans: [plan({ stages: [stage] })] });
    await renderPage();
    const change = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const elsewhere = (fn: (p: HiringPlan) => HiringPlan) =>
      act(() => useWorkspaceStore.setState({ hiringPlans: [fn(storedPlan())] }));

    fireEvent.click(screen.getByRole("button", { name: "Edit role and summary" }));
    elsewhere((p) => ({ ...p, summary: "A team of six" }));
    change(/^Role/, "Lead Product Owner");
    save();
    expect(storedPlan()).toMatchObject({ role: "Lead Product Owner", summary: "A team of six" });

    fireEvent.click(screen.getByRole("button", { name: "Edit Working with stakeholders" }));
    elsewhere((p) => ({
      ...p,
      competencies: p.competencies.map((c) => (c.id === "c2" ? { ...c, why: "Sales waits." } : c)),
    }));
    change(/^Competency/, "Working with sales");
    save();
    expect(storedPlan().competencies[1]).toMatchObject({
      name: "Working with sales",
      why: "Sales waits.",
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit question 1" }));
    elsewhere((p) => ({
      ...p,
      questions: p.questions.map((q) => ({ ...q, followUps: ["What happened next?"] })),
    }));
    change(/^Question/, "Tell me about a backlog you put in order.");
    save();
    expect(storedPlan().questions[0]).toMatchObject({
      text: "Tell me about a backlog you put in order.",
      followUps: ["What happened next?"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit Panel" }));
    elsewhere((p) => ({ ...p, stages: [{ ...stage, minutes: 45, interviewers: ["Sam", "Ana"] }] }));
    change(/^Stage/, "Final panel");
    save();
    expect(storedPlan().stages[0]).toEqual({
      ...stage,
      name: "Final panel",
      minutes: 45,
      interviewers: ["Sam", "Ana"],
    });
  });

  it.each([
    ["Edit role and summary", "textbox", /^Summary/, "A team of six", ""],
    ["Edit Working with stakeholders", "textbox", /^Why it matters/, "Sales", ""],
    ["Edit question 1", "textbox", /^Follow-ups/, "What happened next?", ""],
    ["Edit Panel", "spinbutton", /^Minutes/, "25", "60"],
  ])(
    "saves a field set back to what it was before another tab changed it: %s",
    async (open, role, label, now, old) => {
      const stage: HiringStage = {
        id: "s1",
        name: "Panel",
        minutes: 60,
        interviewers: ["Sam"],
        questionIds: ["q1"],
      };
      const before = plan({ stages: [stage] });
      const after: HiringPlan = {
        ...before,
        summary: "A team of six",
        competencies: before.competencies.map((c) => (c.id === "c2" ? { ...c, why: "Sales" } : c)),
        questions: before.questions.map((q) => ({ ...q, followUps: ["What happened next?"] })),
        stages: [{ ...stage, minutes: 25 }],
      };
      const put = (p: HiringPlan) => act(() => useWorkspaceStore.setState({ hiringPlans: [p] }));
      const box = () => screen.getByRole<HTMLInputElement>(role, { name: label });
      const edit = () => fireEvent.click(screen.getByRole("button", { name: open }));
      const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
      put(before);
      await renderPage();
      edit();
      put(after);
      expect(box().value).toBe(now);
      fireEvent.change(box(), { target: { value: old } });
      save();
      edit();
      expect(box().value).toBe(old);
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      // Saved with nothing typed, the other tab's change stays.
      put(before);
      edit();
      put(after);
      save();
      expect(storedPlan()).toEqual({ ...after, updatedAt: storedPlan().updatedAt });
    }
  );

  it("removes the plan with Undo", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove plan" }));
    expect(stored()).toEqual([]);
    expect(logged(HIRING_KIT_ACTIONS.PLAN_REMOVED)[0].payload).toEqual({ planId: "hire_a" });
    undoLast();
    expect(stored()).toHaveLength(1);
  });

  it("exports the interview guide with no candidate data, and shows the fairness note", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [
        plan({
          stages: [
            { id: "s1", name: "Panel", minutes: 60, questionIds: ["q1"], interviewers: ["Ana"] },
          ],
        }),
      ],
    });
    await renderPage();
    expect(exported.props?.filename).toBe("interview-guide-product-owner");
    const md = String(exported.props?.markdown);
    expect(md).toContain("# Interview guide: Product Owner");
    expect(md).toContain("- **1**: No evidence of this");
    expect(md).toContain("### Ordering the backlog (weight 2 of 3)");
    expect(md).toContain("### Panel · 60 minutes");
    expect(md).toContain("Interviewers: Ana");
    expect(md).toContain("1. Do you like ordering a backlog for a busy team?");
    expect(md).toContain("Start with the competency where you're furthest apart.");
    expect(md).not.toMatch(/candidate'?s? (code|note|score|decision)|scorecard/i);
    expect(screen.getByText(HIRING_FAIRNESS_NOTE)).toBeInTheDocument();
  });

  it("opens a ?plan= link, and says when the plan is gone", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [plan(), plan({ id: "hire_b", role: "Agile coach" })],
    });
    window.history.replaceState(null, "", "/hiring-kit?plan=hire_b");
    const view = await renderPage();
    expect(await screen.findByRole("heading", { name: "Agile coach" })).toBeInTheDocument();
    view.unmount();
    window.history.replaceState(null, "", "/hiring-kit?plan=gone");
    await renderPage();
    expect(
      await screen.findByText("That plan isn't here any more. It may have been deleted.")
    ).toBeInTheDocument();
  });
});

describe("practice", () => {
  it("draws each question once a round, times on the dock, reveals ticks, and saves and logs nothing", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    window.history.replaceState(null, "", "/hiring-kit?practice");
    await renderPage();
    expect(await screen.findByText(HIRING_PRACTICE_LINE, {}, LOADED)).toBeInTheDocument();
    const before = JSON.stringify(stored());
    fireEvent.change(screen.getByLabelText("Questions from"), { target: { value: "agile-coach" } });
    const seen = new Set<string>();
    const deck = 13;
    for (let i = 0; i < deck; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Next question" }));
      const text = screen.getByText(/^Question \d+ of 13/).nextElementSibling?.textContent ?? "";
      seen.add(text);
    }
    expect(seen.size).toBe(deck);
    fireEvent.click(screen.getByRole("button", { name: "Time your answer: 2 minutes" }));
    expect(useDockTimer.getState().timer).toMatchObject({ href: "/hiring-kit", totalSeconds: 120 });
    expect(screen.getByRole("timer")).toBeInTheDocument();
    // The chips went: focus is on the clock's own buttons.
    await waitFor(() => expect(screen.getByRole("button", { name: "Pause" })).toHaveFocus());
    // Paused from the pill on another page: this one says so and runs it on.
    act(() => useDockTimer.getState().pause());
    expect(screen.getByText("Paused")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(useDockTimer.getState().timer?.endsAt).not.toBeNull();
    expect(screen.queryByText("Paused")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show what a strong answer covers" }));
    const covers = screen.getByRole("group", { name: "What a strong answer covers" });
    const ticks = within(covers).getAllByRole("checkbox");
    await waitFor(() => expect(ticks[0]).toHaveFocus());
    fireEvent.click(ticks[0]);
    expect(ticks[0]).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Stop the timer" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Time your answer: 2 minutes" })).toHaveFocus()
    );
    expect(JSON.stringify(stored())).toBe(before);
    expect(logs).toEqual([]);
  });

  it("never replaces another page's timer", async () => {
    useDockTimer.setState({
      timer: {
        label: "Standup",
        href: "/standup",
        totalSeconds: 900,
        endsAt: null,
        pausedRemaining: 900,
      },
    });
    await renderPage();
    tab("Practice");
    fireEvent.click(await screen.findByRole("button", { name: "Next question" }, LOADED));
    fireEvent.click(screen.getByRole("button", { name: "Time your answer: 3 minutes" }));
    expect(
      screen.getByText("The “Standup” timer is running. Stop it first to time this answer.")
    ).toBeInTheDocument();
    expect(useDockTimer.getState().timer?.href).toBe("/standup");
  });
});

describe("Ask Amr", () => {
  it("asks for a visitor with AI on, with both AI lines", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    await renderPage();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Ask Amr for questions" })).toBeInTheDocument()
    );
    expect(screen.getByText(HIRING_QUESTIONS_AI_LINE)).toBeInTheDocument();
    expect(screen.getByText(HIRING_REVIEW_AI_LINE)).toBeInTheDocument();
  });

  it("says nothing about sending while the buttons can't send: a locked plan", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    useWorkspaceStore.setState({ hiringPlans: [plan({ lockedAt: AT })] });
    await renderPage();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Check the questions" })).toBeInTheDocument()
    );
    expect(screen.queryByRole("button", { name: "Ask Amr for questions" })).toBeNull();
    expect(screen.queryByText(HIRING_QUESTIONS_AI_LINE)).toBeNull();
    expect(screen.queryByText(HIRING_REVIEW_AI_LINE)).toBeNull();
  });

  it("pins the Practice line for owner approval", () => {
    expect(HIRING_PRACTICE_LINE).toBe(
      "Practise answering, one question at a time, with a timer. Nothing you do here is saved."
    );
  });
});
