import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HiringPlan, TeamMember } from "@/lib/stores/workspace-types";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import {
  CANDIDATES_TOO_BIG,
  SCORECARDS_FULL,
  SUBMITTED_SCORECARD_KEPT,
  type HiringCandidate,
  type HiringScorecard,
} from "@/lib/hiring/candidates/model";
import { useHiringCandidates } from "@/lib/hiring/candidates/store";
import { EVIDENCE_FLAG_TEXT } from "@/lib/hiring/flags";
import {
  HIRING_CANDIDATES_NOTICE,
  HIRING_CLOSE_OFFER_LINE,
  HIRING_REMOVED_ROLE_LINE,
  HIRING_REMOVE_PLAN_LINE,
} from "@/lib/site/hiring-disclosure";

/**
 * The Hiring Kit's candidate side (chain C2): the notice; a candidate's code
 * in a plain input that offers nobody from the team; scorecards filled in
 * alone (evidence for every score, Not asked without, the evidence check's
 * flags, the others hidden); the first Submit locking the plan; Unlock
 * only with no submitted scorecard; the debrief's gate, "Open the debrief
 * anyway", the spread, the weighted evidence and the decision; Compare;
 * closing a role and deleting a plan with their candidate offers and one
 * Undo; "Candidates of a removed role"; the byte guard; the example's two
 * candidates; and the 90 days on load (time moved with a Date subclass).
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/hiring-kit",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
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
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { HiringKitClient } from "@/app/(tools)/hiring-kit/hiring-kit-client";
import { COMPARE_THIN_LINE, COMPARE_HINT } from "@/app/(tools)/hiring-kit/candidates/compare-table";

const ws = () => useWorkspaceStore.getState();
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const AT = ago(1);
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
      weight: 3,
      low: "Orders by who asked last.",
      high: "Orders by value and can explain it.",
    },
    { id: "c2", name: "Working with stakeholders", weight: 1 },
  ],
  questions: [
    {
      id: "q1",
      competencyId: "c1",
      text: "Tell me about a backlog you had to order for a busy team.",
      kind: "past",
      lookFor: ["Orders by value"],
    },
    {
      id: "q2",
      competencyId: "c2",
      text: "Tell me about a stakeholder who disagreed with your order.",
      kind: "past",
      lookFor: ["Listens first"],
    },
  ],
  stages: [
    {
      id: "s1",
      name: "Panel",
      minutes: 60,
      questionIds: ["q1", "q2"],
      interviewers: ["Ana", "Ben"],
    },
  ],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const card = (over: Partial<HiringScorecard> = {}): HiringScorecard => ({
  id: "hsc_ana",
  stageId: "s1",
  interviewer: "Ana",
  scores: { q1: 4, q2: 3 },
  evidence: {
    q1: "Ordered by value, and said what would change it.",
    q2: "Listened, then explained.",
  },
  submittedAt: AT,
  updatedAt: AT,
  ...over,
});

const candidate = (over: Partial<HiringCandidate> = {}): HiringCandidate => ({
  id: "hcand_1",
  planId: "hire_a",
  label: "C-01",
  status: "interviewing",
  scorecards: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const stored = () => useHiringCandidates.getState().candidates;
const storedPlan = (id = "hire_a") => (ws().hiringPlans ?? []).find((p) => p.id === id)!;
const logged = (action: string) => logs.filter((l) => l.action === action);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
// `hidden`: an open dialog hides the page from the accessibility tree.
const planSelect = () => screen.getByRole("combobox", { name: "Plan", hidden: true });
const seed = (plans: HiringPlan[], candidates: HiringCandidate[]) => {
  useWorkspaceStore.setState({ hiringPlans: plans });
  useHiringCandidates.setState({ candidates });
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
const openCandidatesTab = async () => {
  await renderPage();
  tab("Candidates");
  await screen.findByText(HIRING_CANDIDATES_NOTICE, undefined, LOADED);
};
const openCandidate = async (label: string) => {
  await openCandidatesTab();
  fireEvent.click(screen.getByRole("button", { name: `Open ${label}` }));
  await screen.findByRole("heading", { name: label, level: 3 });
};
const score = (n: number, name: string) =>
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: `Score for question ${n}` })).getByRole("radio", {
      name,
    })
  );
const evidence = (n: number, text: string) =>
  fireEvent.change(screen.getByLabelText(`Evidence for question ${n}`), {
    target: { value: text },
  });
const newCard = (interviewer: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Add a scorecard" }));
  fireEvent.change(screen.getByLabelText(/^Interviewer(?!s)/), { target: { value: interviewer } });
};

beforeAll(async () => {
  await Promise.all([
    import("@/app/(tools)/hiring-kit/candidates/candidates-tab"),
    import("@/app/(tools)/hiring-kit/candidates/remove-plan-dialog"),
    import("@/components/shared/confirm-dialog"),
    import("@/app/(tools)/hiring-kit/practice-tab"),
  ]);
});

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  localStorage.clear();
  window.history.replaceState(null, "", "/hiring-kit");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  vi.spyOn(useHiringCandidates.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ hiringPlans: [], teamMembers: [], skillsMatrices: [] });
  useHiringCandidates.setState({ candidates: [] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("adding candidates", () => {
  it("shows the notice and takes a code in a plain input, never offering the team", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [plan()],
      teamMembers: [{ id: "tm_1", name: "Carla Mendes" } as TeamMember],
    });
    await openCandidatesTab();
    expect(screen.getByText(HIRING_CANDIDATES_NOTICE)).toBeInTheDocument();
    const input = screen.getByLabelText(/^Candidate's code/);
    expect(input.tagName).toBe("INPUT");
    expect(input).not.toHaveAttribute("role", "combobox");
    expect(screen.getByText("Use initials or a code, not a full name.")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "Ca" } });
    expect(screen.queryByText("Carla Mendes")).toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("needs a code, adds the candidate with a log of the plan only, and refuses a code used twice", async () => {
    seed([plan()], []);
    await openCandidatesTab();
    fireEvent.click(screen.getByRole("button", { name: "Add candidate" }));
    expect(await screen.findByText("Give the candidate a code.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Candidate's code/), { target: { value: "C-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Add candidate" }));
    expect(stored()).toEqual([
      expect.objectContaining({ planId: "hire_a", label: "C-01", status: "interviewing" }),
    ]);
    expect(logged(HIRING_KIT_ACTIONS.CANDIDATE_ADDED).map((l) => l.payload)).toEqual([
      { planId: "hire_a" },
    ]);
    expect(screen.getByRole("button", { name: "Open C-01" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Candidate's code/), { target: { value: "c-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Add candidate" }));
    expect(
      await screen.findByText("c-01 is already a candidate for this role. Use another code.")
    ).toBeInTheDocument();
    expect(stored()).toHaveLength(1);
  });

  it("refuses an add that would make the store too big to save, keeping what was typed", async () => {
    const heavy = (i: number) =>
      candidate({
        id: `hcand_${i}`,
        planId: "hire_old",
        label: `H-${i}`,
        scorecards: [
          card({
            id: `hsc_${i}`,
            evidence: Object.fromEntries(
              Array.from({ length: 40 }, (_, j) => [`q${j}`, "語".repeat(250)])
            ),
          }),
        ],
      });
    seed(
      [plan()],
      Array.from({ length: 18 }, (_, i) => heavy(i))
    );
    await openCandidatesTab();
    fireEvent.change(screen.getByLabelText(/^Candidate's code/), { target: { value: "C-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Add candidate" }));
    expect(await screen.findByText(CANDIDATES_TOO_BIG)).toBeInTheDocument();
    expect(stored()).toHaveLength(18);
    expect(screen.getByLabelText(/^Candidate's code/)).toHaveValue("C-02");
  });
});

describe("scorecards", () => {
  it("needs a score or Not asked for each question and evidence for every score, and flags words about the person", async () => {
    seed([plan()], [candidate()]);
    await openCandidate("C-01");
    newCard("Ana");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findAllByText("Pick a score, or Not asked.")).toHaveLength(2);
    score(1, "3, Clear evidence");
    score(2, "Not asked");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(
      await screen.findByText("Write down the evidence for this score: what they said or did.")
    ).toBeInTheDocument();
    expect(stored()[0].scorecards).toEqual([]);
    evidence(1, "Seemed a culture fit, gut feeling says yes");
    expect(screen.getByText(new RegExp(EVIDENCE_FLAG_TEXT.slice(0, 40)))).toBeInTheDocument();
    expect(screen.getByText(/culture fit, gut feeling/, { selector: "span" })).toBeInTheDocument();
    // Advisory: the flag never blocks Submit.
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(stored()[0].scorecards[0]).toMatchObject({
      stageId: "s1",
      interviewer: "Ana",
      scores: { q1: 3, q2: null },
      submittedAt: expect.any(String),
    });
  });

  it("moves focus to the refusal when Submit is refused with nothing scored", async () => {
    seed([plan()], [candidate()]);
    await openCandidate("C-01");
    newCard("Ana");
    // The form takes focus once it opens; the person then scores.
    await waitFor(() => expect(screen.getByLabelText(/^Stage/)).toHaveFocus());
    score(1, "Not asked");
    score(2, "Not asked");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    const refusal = await screen.findByText("Score at least one question before you submit.");
    await waitFor(() => expect(refusal).toHaveFocus());
    expect(stored()[0].scorecards).toEqual([]);
  });

  it("says once that a stage asks no question, with Submit off and pointing to it", async () => {
    const empty = plan({
      stages: [
        ...plan().stages,
        { id: "s2", name: "Team chat", minutes: 30, questionIds: [], interviewers: [] },
      ],
    });
    seed([empty], [candidate()]);
    await openCandidate("C-01");
    newCard("Cy");
    fireEvent.change(screen.getByLabelText(/^Stage/), { target: { value: "s2" } });
    const line = "This stage asks no question yet. Add its questions on the Plan tab.";
    expect(screen.getAllByText(line)).toHaveLength(1);
    const submit = screen.getByRole("button", { name: "Submit" });
    expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(submit).toHaveAccessibleDescription(line);
    fireEvent.click(submit);
    expect(screen.getAllByText(line)).toHaveLength(1);
    expect(stored()[0].scorecards).toEqual([]);
  });

  it("asks before another tab or plan throws away a scorecard's unsaved work", async () => {
    seed([plan(), plan({ id: "hire_b", role: "Scrum Master" })], [candidate()]);
    await openCandidate("C-01");
    // Nothing typed yet: nothing to lose, so no question.
    fireEvent.click(screen.getByRole("button", { name: "Add a scorecard" }));
    tab("Plan");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");

    tab("Candidates");
    fireEvent.click(await screen.findByRole("button", { name: "Open C-01" }, LOADED));
    newCard("Ana");
    score(1, "3, Clear evidence");
    tab("Plan");
    const dialog = await screen.findByRole("dialog", { name: "Leave this scorecard?" }, LOADED);
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep scoring" }));
    expect(screen.getByRole("tab", { name: "Candidates" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByLabelText(/^Interviewer(?!s)/)).toHaveValue("Ana");

    fireEvent.change(planSelect(), { target: { value: "hire_b" } });
    const again = await screen.findByRole("dialog", { name: "Leave this scorecard?" });
    expect(planSelect()).toHaveValue("hire_a");
    fireEvent.click(within(again).getByRole("button", { name: "Leave without saving" }));
    expect(planSelect()).toHaveValue("hire_b");
    expect(screen.queryByLabelText(/^Interviewer(?!s)/)).toBeNull();
    // The form closed, so leaving asks no more.
    tab("Practice");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored()[0].scorecards).toEqual([]);
  });

  it("hides the other scorecards while one is open", async () => {
    seed([plan()], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    expect(screen.getByText("Panel · Ana")).toBeInTheDocument();
    newCard("Ben");
    expect(screen.queryByText("Panel · Ana")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ana's scorecard/ })).toBeNull();
    expect(screen.getByText(/C-01's other scorecards stay hidden/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Panel · Ana")).toBeInTheDocument();
  });

  it("locks the plan on the first Submit for a real candidate, with plan_locked and scorecard_submitted", async () => {
    seed([plan()], [candidate()]);
    await openCandidate("C-01");
    newCard("Ana");
    score(1, "4, Strong evidence, beyond what the role needs");
    evidence(1, "Ordered by value and explained the trade-off.");
    score(2, "Not asked");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(storedPlan().lockedAt).toBeTruthy();
    expect(logged(HIRING_KIT_ACTIONS.PLAN_LOCKED).map((l) => l.payload)).toEqual([
      { planId: "hire_a" },
    ]);
    expect(logged(HIRING_KIT_ACTIONS.SCORECARD_SUBMITTED).map((l) => l.payload)).toEqual([
      { planId: "hire_a", stageId: "s1", scored: 1 },
    ]);
    expect(screen.getAllByText(/The plan is now locked for scoring\./).length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toMatch(/C-01|Ordered by value|Ana/);
  });

  it("saves a draft, dropping scores for questions the stage no longer asks, and marks an edit after Submit", async () => {
    seed(
      [plan()],
      [
        candidate({
          scorecards: [
            card({
              id: "hsc_draft",
              interviewer: "Ben",
              submittedAt: undefined,
              scores: { q1: 2, gone: 3 },
            }),
            card(),
          ],
        }),
      ]
    );
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Continue Ben's scorecard for Panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      screen.getAllByText(/Dropped 1 score for a question this stage no longer asks\./).length
    ).toBeGreaterThan(0);
    const draft = stored()[0].scorecards.find((s) => s.id === "hsc_draft")!;
    expect(draft.scores).toEqual({ q1: 2 });
    expect(draft.submittedAt).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Edit Ana's scorecard for Panel" }));
    score(2, "2, Some evidence, with gaps");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const edited = stored()[0].scorecards.find((s) => s.id === "hsc_ana")!;
    expect(edited).toMatchObject({ editedAfterSubmit: true, scores: { q1: 4, q2: 2 } });
    expect(screen.getByText(/changed after/)).toBeInTheDocument();
    expect(logged(HIRING_KIT_ACTIONS.SCORECARD_SUBMITTED)).toEqual([]);
  });

  it("keeps the score given on another device while this card was open here", async () => {
    const ben = { id: "hsc_ben", interviewer: "Ben", submittedAt: undefined };
    seed([plan()], [candidate({ scorecards: [card({ ...ben, scores: {}, evidence: {} })] })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Continue Ben's scorecard for Panel" }));
    act(() =>
      useHiringCandidates.setState({
        candidates: [
          candidate({ scorecards: [card({ ...ben, scores: { q1: 3 }, evidence: {} })] }),
        ],
      })
    );
    score(2, "2, Some evidence, with gaps");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(stored()[0].scorecards[0].scores).toEqual({ q1: 3, q2: 2 });
  });

  it("leaves a submitted scorecard unmarked when Save changes changes nothing", async () => {
    seed([plan()], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Edit Ana's scorecard for Panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(stored()[0].scorecards[0].editedAfterSubmit).toBeUndefined();
    expect(screen.queryByText(/changed after/)).toBeNull();
  });

  it("writes nothing when a save changes nothing, so the candidate's 90 days don't start again", async () => {
    seed(
      [plan()],
      [
        candidate({
          scorecards: [
            card(),
            card({
              id: "hsc_draft",
              interviewer: "Ben",
              submittedAt: undefined,
              scores: { q1: 2 },
            }),
          ],
        }),
      ]
    );
    const before = stored();
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Edit Ana's scorecard for Panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(stored()).toBe(before);
    expect(stored()[0].updatedAt).toBe(AT);
    expect(screen.getAllByText("Nothing changed in Ana's scorecard for Panel.").length).toBe(1);
    // The form closed.
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue Ben's scorecard for Panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(stored()).toBe(before);
    expect(logs).toEqual([]);
  });

  it("removes a scorecard with Undo", async () => {
    seed([plan()], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Remove Ana's scorecard for Panel" }));
    expect(stored()[0].scorecards).toEqual([]);
    undoLast();
    expect(stored()[0].scorecards.map((s) => s.id)).toEqual(["hsc_ana"]);
  });

  it("offers no Remove on a submitted scorecard once the debrief has opened, saying why once", async () => {
    seed(
      [plan()],
      [
        candidate({
          debriefOpenedAt: AT,
          scorecards: [
            card(),
            card({ id: "hsc_ben", interviewer: "Ben", submittedAt: AT }),
            card({ id: "hsc_cy", interviewer: "Cy", submittedAt: undefined }),
          ],
        }),
      ]
    );
    await openCandidate("C-01");
    expect(screen.queryByRole("button", { name: "Remove Ana's scorecard for Panel" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Ben's scorecard for Panel" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Edit Ana's scorecard for Panel" })
    ).toBeInTheDocument();
    expect(screen.getAllByText(SUBMITTED_SCORECARD_KEPT)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove Cy's scorecard for Panel" }));
    expect(stored()[0].scorecards.map((s) => s.id)).toEqual(["hsc_ana", "hsc_ben"]);
  });

  it("refuses an Undo that would give a candidate a seventh scorecard, and says so", async () => {
    const six = Array.from({ length: 6 }, (_, i) =>
      card({ id: `hsc_${i}`, interviewer: `I${i}`, submittedAt: undefined })
    );
    seed([plan()], [candidate({ scorecards: six })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Remove I2's scorecard for Panel" }));
    const undo = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    newCard("Zed");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(stored()[0].scorecards).toHaveLength(6);
    act(() => undo.action.onClick());
    expect(toastSpy.error).toHaveBeenLastCalledWith("Couldn't put back I2's scorecard for Panel", {
      description: SCORECARDS_FULL,
    });
    const interviewers = stored()[0].scorecards.map((s) => s.interviewer);
    expect(interviewers).toHaveLength(6);
    expect(interviewers).toContain("Zed");
    expect(interviewers).not.toContain("I2");
  });
});

describe("unlocking", () => {
  it("offers Unlock only while no candidate of the locked plan has a submitted scorecard", async () => {
    seed([plan({ lockedAt: AT })], [candidate({ scorecards: [card()] })]);
    const view = await renderPage();
    tab("Candidates");
    await screen.findByText(HIRING_CANDIDATES_NOTICE, undefined, LOADED);
    expect(screen.queryByRole("button", { name: "Unlock the plan" })).toBeNull();
    view.unmount();
    seed([plan({ lockedAt: AT })], [candidate({ scorecards: [card({ submittedAt: undefined })] })]);
    await openCandidatesTab();
    fireEvent.click(screen.getByRole("button", { name: "Unlock the plan" }));
    expect(storedPlan().lockedAt).toBeUndefined();
    expect(logged(HIRING_KIT_ACTIONS.PLAN_UPDATED).map((l) => l.payload)).toEqual([
      { planId: "hire_a" },
    ]);
    undoLast();
    expect(storedPlan().lockedAt).toBe(AT);
  });

  const undoNamed = (label: string) => {
    const call = toastSpy.mock.calls.find((c) => c[0] === label);
    expect(call).toBeTruthy();
    act(() => (call?.[1] as { action: { onClick: () => void } }).action.onClick());
  };

  it("locks the plan again when Undo brings back a removed candidate's submitted scorecard after Unlock", async () => {
    seed([plan({ lockedAt: AT })], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Remove candidate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Unlock the plan" }));
    expect(storedPlan().lockedAt).toBeUndefined();
    logs.length = 0;
    undoNamed("Removed C-01");
    expect(stored().map((c) => c.id)).toEqual(["hcand_1"]);
    expect(storedPlan().lockedAt).toBeTruthy();
    expect(logged(HIRING_KIT_ACTIONS.PLAN_LOCKED).map((l) => l.payload)).toEqual([
      { planId: "hire_a" },
    ]);
    expect(screen.queryByRole("button", { name: "Unlock the plan" })).toBeNull();
  });

  it("locks the plan again when Undo brings back a removed submitted scorecard after Unlock", async () => {
    seed([plan({ lockedAt: AT })], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("button", { name: "Remove Ana's scorecard for Panel" }));
    fireEvent.click(screen.getByRole("button", { name: "All candidates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Unlock the plan" }));
    expect(storedPlan().lockedAt).toBeUndefined();
    undoNamed("Removed Ana's scorecard for Panel");
    expect(stored()[0].scorecards.map((s) => s.id)).toEqual(["hsc_ana"]);
    expect(storedPlan().lockedAt).toBeTruthy();
  });

  it("locks the plan again when Undo brings back a closed role's candidates after Unlock", async () => {
    seed([plan({ lockedAt: AT })], [candidate({ scorecards: [card()] })]);
    await renderPage();
    fireEvent.click(
      within(await screen.findByRole("radiogroup", { name: "Status" })).getByRole("radio", {
        name: "Closed",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove its 1 candidate now" }));
    tab("Candidates");
    fireEvent.click(await screen.findByRole("button", { name: "Unlock the plan" }, LOADED));
    expect(storedPlan().lockedAt).toBeUndefined();
    undoNamed("Removed 1 candidate for Product Owner");
    expect(stored()).toHaveLength(1);
    expect(storedPlan().lockedAt).toBeTruthy();
  });
});

describe("the debrief", () => {
  it("names who hasn't submitted, and opens anyway with debriefOpenedAt", async () => {
    seed([plan()], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    expect(screen.getByText("Waiting for Ben (Panel).")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open the debrief anyway" }));
    expect(stored()[0].debriefOpenedAt).toBeTruthy();
    expect(screen.getByText(/Still waiting for Ben \(Panel\)/)).toBeInTheDocument();
    expect(screen.getByText("Talk about what was said, not about the person.")).toBeInTheDocument();
  });

  it("opens by itself on the last Submit, flags a 2-point spread, and weighs the evidence", async () => {
    seed([plan()], [candidate({ scorecards: [card()] })]);
    await openCandidate("C-01");
    newCard("Ben");
    score(1, "2, Some evidence, with gaps");
    evidence(1, "Ordered by who asked last, with no reason.");
    score(2, "3, Clear evidence");
    evidence(2, "Heard both sides before deciding.");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(stored()[0].debriefOpenedAt).toBeTruthy();
    expect(
      screen.getAllByText(/Everyone has submitted, so the debrief is open\./).length
    ).toBeGreaterThan(0);
    expect(screen.getByText("Talk about this first: 2.0 points apart")).toBeInTheDocument();
    // (3 × 3 + 3 × 1) / 4 = 3.0
    expect(screen.getByText("Weighted evidence: 3.0 of 4")).toBeInTheDocument();
    expect(screen.getByText(/2 of 2 competencies scored/)).toBeInTheDocument();
    expect(storedPlan().lockedAt).toBeTruthy();
  });

  it("lists the competency the panel is furthest apart on first, and says when it's one point", async () => {
    seed(
      [plan()],
      [
        candidate({
          scorecards: [
            card({ scores: { q1: 3, q2: 4 } }),
            card({ id: "hsc_ben", interviewer: "Ben", scores: { q1: 2, q2: 2 } }),
          ],
          debriefOpenedAt: AT,
        }),
      ]
    );
    await openCandidate("C-01");
    const debrief = screen.getByRole("region", { name: "Debrief" });
    // Weight 3 comes first in the plan; the panel is further apart on the other.
    expect(
      within(debrief)
        .getAllByRole("heading", { level: 5 })
        .map((h) => h.textContent)
    ).toEqual(["Working with stakeholders", "Ordering the backlog"]);
    expect(
      within(debrief).getByText("The ones you're furthest apart on come first.")
    ).toBeInTheDocument();
    expect(
      within(debrief).getByText("Talk about this first: 2.0 points apart")
    ).toBeInTheDocument();
    expect(
      within(debrief).getByText("One point apart: one sees gaps, the other clear evidence")
    ).toBeInTheDocument();
  });

  it("doesn't say the list is ordered by the gaps when there are none", async () => {
    seed(
      [plan()],
      [candidate({ scorecards: [card({ scores: { q1: 3, q2: 4 } })], debriefOpenedAt: AT })]
    );
    await openCandidate("C-01");
    const debrief = screen.getByRole("region", { name: "Debrief" });
    expect(
      within(debrief)
        .getAllByRole("heading", { level: 5 })
        .map((h) => h.textContent)
    ).toEqual(["Ordering the backlog", "Working with stakeholders"]);
    expect(within(debrief).queryByText(/furthest apart on come first/)).toBeNull();
  });

  it("needs a reason for the decision and logs the plan's id only", async () => {
    seed([plan()], [candidate({ scorecards: [card()], debriefOpenedAt: AT })]);
    await openCandidate("C-01");
    fireEvent.click(screen.getByRole("radio", { name: "No hire" }));
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
    expect(await screen.findByText("Say why, in terms of the competencies.")).toBeInTheDocument();
    expect(stored()[0].decision).toBeUndefined();
    fireEvent.change(screen.getByLabelText(/^Why, in terms of the competencies/), {
      target: { value: "Strong on ordering, but no example of working with stakeholders." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
    expect(stored()[0].decision).toMatchObject({ outcome: "no-hire" });
    expect(logged(HIRING_KIT_ACTIONS.DECISION_RECORDED).map((l) => l.payload)).toEqual([
      { planId: "hire_a" },
    ]);
    expect(screen.getByText("Decision: No hire")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change decision" })).toHaveFocus()
    );
    // The button goes as the form opens: focus is on the decision made.
    fireEvent.click(screen.getByRole("button", { name: "Change decision" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "No hire" })).toHaveFocus());
  });

  it("names the stage on two notes from one interviewer on a question in two stages, each its own row", async () => {
    const errors = vi.spyOn(console, "error");
    const twoStages = plan({
      stages: [
        { id: "s1", name: "Panel", minutes: 60, questionIds: ["q1", "q2"], interviewers: ["Sam"] },
        { id: "s2", name: "Team chat", minutes: 30, questionIds: ["q1"], interviewers: ["Sam"] },
      ],
    });
    seed(
      [twoStages],
      [
        candidate({
          debriefOpenedAt: AT,
          scorecards: [
            card({
              id: "hsc_panel",
              interviewer: "Sam",
              scores: { q1: 3, q2: 3 },
              evidence: { q1: "Said so on the panel.", q2: "Listened first." },
            }),
            card({
              id: "hsc_chat",
              stageId: "s2",
              interviewer: "Sam",
              scores: { q1: 2 },
              evidence: { q1: "Said so in the chat." },
            }),
          ],
        }),
      ]
    );
    await openCandidate("C-01");
    const notes = within(screen.getByRole("list", { name: "Evidence for Ordering the backlog" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(notes).toEqual([
      "Sam (Panel), question 1, scored 3: Said so on the panel.",
      "Sam (Team chat), question 1, scored 2: Said so in the chat.",
    ]);
    expect(errors.mock.calls.flat().join(" ")).not.toMatch(/same key/);
  });

  it("links a hire to the Onboarding Speed Tracker, sending nothing", async () => {
    seed([plan()], [candidate()]);
    await openCandidate("C-01");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "hired" } });
    expect(stored()[0].status).toBe("hired");
    expect(
      screen.getByRole("link", { name: "Plan their first weeks in the Onboarding Speed Tracker" })
    ).toHaveAttribute("href", "/onboarding-tracker");
  });
});

describe("compare", () => {
  it("shows only candidates whose debrief opened or who have a decision, and sorts by a column", async () => {
    seed(
      [plan()],
      [
        candidate({ id: "a", label: "C-01", scorecards: [card()], debriefOpenedAt: AT }),
        candidate({ id: "b", label: "C-02", scorecards: [card({ scores: { q1: 1, q2: 1 } })] }),
        candidate({
          id: "c",
          label: "C-03",
          scorecards: [card({ scores: { q1: 2, q2: 2 } })],
          decision: { outcome: "no-hire", reason: "Gaps.", at: AT },
        }),
      ]
    );
    await openCandidatesTab();
    const table = screen.getByRole("table", { name: "Compare candidates for Product Owner" });
    const rows = () =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(rows()).toEqual(["C-01", "C-03"]);
    expect(within(table).queryByText(/rank|best|top/i)).toBeNull();
    // The hint names both kinds of row, and no control a phone lacks.
    expect(screen.getByText(COMPARE_HINT)).toBeInTheDocument();
    expect(COMPARE_HINT).toMatch(/debrief has opened or who have a decision/);
    expect(COMPARE_HINT).not.toMatch(/heading/i);
    const header = within(table).getByRole("columnheader", { name: /Weighted evidence/ });
    fireEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(rows()).toEqual(["C-01", "C-03"]);
    fireEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(rows()).toEqual(["C-03", "C-01"]);
  });
});

describe("compare, when the averages rest on different things", () => {
  const five: HiringPlan["competencies"] = [
    { id: "c1", name: "Facilitation", weight: 3 },
    { id: "c2", name: "Coaching", weight: 2 },
    { id: "c3", name: "Delivery", weight: 2 },
    { id: "c4", name: "Writing", weight: 1 },
    { id: "c5", name: "Tools", weight: 1 },
  ];
  const fivePlan = () =>
    plan({
      competencies: five,
      questions: five.map((c, i) => ({
        id: `q${i + 1}`,
        competencyId: c.id,
        text: `Tell me about ${c.name.toLowerCase()} in your last job.`,
        kind: "past",
        lookFor: ["An example"],
      })),
    });
  /** A candidate one interviewer scored on q1 to q5; null where a question wasn't scored. */
  const scoredOn = (label: string, scores: (1 | 2 | 3 | 4 | null)[]) =>
    candidate({
      id: label,
      label,
      debriefOpenedAt: AT,
      scorecards: [
        card({
          id: `card-${label}`,
          evidence: {},
          scores: Object.fromEntries(
            scores.flatMap((v, i) => (v === null ? [] : [[`q${i + 1}`, v]]))
          ),
        }),
      ],
    });
  /** The table's rows as [candidate, weighted evidence], sorted by the latter when asked. */
  const compared = async (candidates: HiringCandidate[]) => {
    seed([fivePlan()], candidates);
    await openCandidatesTab();
    const table = screen.getByRole("table", { name: "Compare candidates for Product Owner" });
    const rows = () =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((r) => {
          const cells = within(r).getAllByRole("cell");
          return [cells[0].textContent, cells[cells.length - 1].textContent];
        });
    const sort = () =>
      fireEvent.click(
        within(within(table).getByRole("columnheader", { name: /Weighted evidence/ })).getByRole(
          "button"
        )
      );
    return { table, rows, sort };
  };

  it("sorts a phone screen after full interviews, both ways, and names a low score on what matters most", async () => {
    const { table, rows, sort } = await compared([
      scoredOn("C-01", [3, 3, 3, 2, 3]),
      scoredOn("C-02", [null, null, null, 4, 4]),
      scoredOn("C-03", [1, 4, 4, 4, 4]),
    ]);
    const c01 = ["C-01", "2.9 of 4"];
    const c02 = ["C-02", "4.0 of 4, 2 of 5 scored"];
    const c03 = ["C-03", "3.0 of 4Low on Facilitation (weight 3): 1.0"];
    expect(rows()).toEqual([c01, c02, c03]);
    sort();
    expect(rows()).toEqual([c03, c01, c02]);
    sort();
    expect(rows()).toEqual([c01, c03, c02]);
    expect(
      within(table).getByRole("columnheader", { name: /Facilitation \(weight 3\)/ })
    ).toBeInTheDocument();
    expect(screen.getByText(COMPARE_THIN_LINE)).toBeInTheDocument();
    expect(within(table).queryByText(/rank|best|top/i)).toBeNull();
  });

  it("shows only the numbers when everybody was scored on everything", async () => {
    const { rows, sort } = await compared([
      scoredOn("C-01", [3, 3, 3, 2, 3]),
      scoredOn("C-04", [2, 4, 4, 4, 4]),
    ]);
    sort();
    expect(rows()).toEqual([
      ["C-04", "3.3 of 4"],
      ["C-01", "2.9 of 4"],
    ]);
    expect(screen.queryByText(COMPARE_THIN_LINE)).toBeNull();
  });

  // One question on a weight-1 competency left out put a 3.9 last, under a 2.1.
  it("keeps candidates in order when only a small part of the plan wasn't asked about", async () => {
    const { rows, sort } = await compared([
      scoredOn("C-01", [2, 2, 3, 2, 1]),
      scoredOn("C-02", [4, 4, 4, 3, null]),
      scoredOn("C-03", [3, 2, 2, 3, 2]),
    ]);
    sort();
    expect(rows()).toEqual([
      ["C-02", "3.9 of 4, 4 of 5 scored"],
      ["C-03", "2.4 of 4"],
      ["C-01", "2.1 of 4"],
    ]);
    expect(screen.queryByText(COMPARE_THIN_LINE)).toBeNull();
  });

  it("goes by weight, not by how many: three heavy competencies are more of the plan than four light ones", async () => {
    const { rows, sort } = await compared([
      scoredOn("Eve", [null, 2, 3, 2, 2]),
      scoredOn("Dana", [4, 4, 3, null, null]),
    ]);
    sort();
    expect(rows()).toEqual([
      ["Dana", "3.7 of 4, 3 of 5 scored"],
      ["Eve", "2.3 of 4, 4 of 5 scored"],
    ]);
  });

  it("still sorts when nobody was scored on the whole plan", async () => {
    const { rows, sort } = await compared([
      scoredOn("C-01", [2, 3, 3, 2, null]),
      scoredOn("C-02", [3, 4, 4, 4, null]),
      scoredOn("C-03", [null, null, null, 4, null]),
    ]);
    sort();
    expect(rows()).toEqual([
      ["C-02", "3.6 of 4, 4 of 5 scored"],
      ["C-01", "2.5 of 4, 4 of 5 scored"],
      ["C-03", "4.0 of 4, 1 of 5 scored"],
    ]);
  });
});

describe("removing candidates", () => {
  it("offers to remove a closed role's candidates now, with Undo, and logs the count", async () => {
    seed([plan()], [candidate(), candidate({ id: "b", label: "C-02" })]);
    await renderPage();
    await screen.findByRole("radiogroup", { name: "Status" });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Candidates" })).toBeInTheDocument()
    );
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Status" })).getByRole("radio", {
        name: "Closed",
      })
    );
    expect(logged(HIRING_KIT_ACTIONS.ROLE_CLOSED).map((l) => l.payload)).toEqual([
      { planId: "hire_a", candidates: 2 },
    ]);
    expect(
      screen.getByText(
        "Closing the role keeps its candidates until 90 days after their last change. Remove them now?"
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove its 2 candidates now" }));
    expect(stored()).toEqual([]);
    expect(logged(HIRING_KIT_ACTIONS.CANDIDATES_REMOVED).map((l) => l.payload)).toEqual([
      { count: 2, reason: "manual" },
    ]);
    undoLast();
    expect(stored().map((c) => c.id)).toEqual(["hcand_1", "b"]);
  });

  it("removes a plan with its candidates under one Undo, or keeps them as a removed role's", async () => {
    seed([plan()], [candidate(), candidate({ id: "b", label: "C-02" })]);
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove plan" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Remove the plan for Product Owner?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove its 2 candidates too" }));
    expect(ws().hiringPlans).toEqual([]);
    expect(stored()).toEqual([]);
    expect(logged(HIRING_KIT_ACTIONS.CANDIDATES_REMOVED).map((l) => l.payload)).toEqual([
      { count: 2, reason: "plan-removed" },
    ]);
    undoLast();
    expect(storedPlan()).toBeTruthy();
    expect(stored()).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Remove plan" }));
    const again = await screen.findByRole("dialog");
    fireEvent.click(within(again).getByRole("button", { name: "Remove the plan only" }));
    expect(ws().hiringPlans).toEqual([]);
    expect(stored()).toHaveLength(2);
  });

  it("lists candidates of a removed role, each removed with Undo", async () => {
    seed([plan()], [candidate({ planId: "hire_gone", label: "Z-9" })]);
    await openCandidatesTab();
    expect(
      screen.getByRole("heading", { name: "Candidates of a removed role" })
    ).toBeInTheDocument();
    expect(screen.getByText("Z-9")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Z-9" }));
    expect(stored()).toEqual([]);
    expect(logged(HIRING_KIT_ACTIONS.CANDIDATES_REMOVED).map((l) => l.payload)).toEqual([
      { count: 1, reason: "manual" },
    ]);
    undoLast();
    expect(stored()).toHaveLength(1);
  });

  it("tells apart removed roles' candidates with the same code, by the day each was added", async () => {
    seed(
      [plan()],
      [
        candidate({
          id: "x1",
          planId: "hire_gone",
          label: "C-01",
          createdAt: "2026-11-02T09:00:00.000Z",
        }),
        candidate({
          id: "x2",
          planId: "hire_old",
          label: "C-01",
          createdAt: "2026-11-05T09:00:00.000Z",
        }),
        candidate({
          id: "x3",
          planId: "hire_old2",
          label: "c-01",
          createdAt: "2026-11-05T10:00:00.000Z",
        }),
        candidate({ id: "x4", planId: "hire_gone", label: "Z-9" }),
      ]
    );
    await openCandidatesTab();
    const section = screen.getByRole("region", { name: "Candidates of a removed role" });
    const buttons = within(section)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(buttons).toEqual([
      "Remove C-01, added 2 Nov 2026",
      "Remove C-01, added 5 Nov 2026 (1)",
      "Remove c-01, added 5 Nov 2026 (2)",
      "Remove Z-9",
    ]);
    expect(within(section).getByText("C-01, added 2 Nov 2026")).toBeInTheDocument();
    fireEvent.click(within(section).getByRole("button", { name: "Remove C-01, added 2 Nov 2026" }));
    expect(stored().map((c) => c.id)).toEqual(["x2", "x3", "x4"]);
  });

  it("moves focus to the line saying to start a plan when the last removed role's candidate goes and no plan is left", async () => {
    seed([], [candidate({ planId: "hire_gone", label: "Z-9" })]);
    await openCandidatesTab();
    fireEvent.click(screen.getByRole("button", { name: "Remove Z-9" }));
    expect(stored()).toEqual([]);
    await waitFor(() => expect(screen.getByText(/^Start a plan first/)).toHaveFocus());
  });
});

describe("the example", () => {
  it("loads two example candidates with the plan, takes no candidate of your own, and clears both with one Undo", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    // The example loads on click.
    await waitFor(() => expect(stored().map((c) => c.label)).toEqual(["C-01", "C-02"]));
    tab("Candidates");
    await screen.findByText(HIRING_CANDIDATES_NOTICE, undefined, LOADED);
    expect(
      screen.getByText(
        "The example plan can't take candidates of your own. Start a plan for a real role to add them."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Unlock the plan" })).toBeNull();
    expect(screen.getAllByText("C-01").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().hiringPlans).toEqual([]);
    expect(stored()).toEqual([]);
    undoLast();
    expect(ws().hiringPlans).toHaveLength(1);
    expect(stored()).toHaveLength(2);
    expect(logs).toEqual([]);
  });

  it("moves focus to the list's heading when the example plan's last candidate is removed", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(stored()).toHaveLength(2));
    tab("Candidates");
    await screen.findByText(HIRING_CANDIDATES_NOTICE, undefined, LOADED);
    for (const label of ["C-01", "C-02"]) {
      fireEvent.click(screen.getByRole("button", { name: `Open ${label}` }));
      await screen.findByRole("heading", { name: label, level: 3 });
      fireEvent.click(screen.getByRole("button", { name: "Remove candidate" }));
    }
    expect(stored()).toEqual([]);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /^Candidates for /, level: 3 })).toHaveFocus()
    );
  });
});

describe("the 90 days", () => {
  it("removes a candidate past their 90 days when the kit opens, keeps examples, and logs the count", async () => {
    const RealDate = Date;
    const later = RealDate.now() + 120 * DAY;
    class Shifted extends RealDate {
      constructor(...args: ConstructorParameters<typeof Date>) {
        super(...((args.length ? args : [later]) as [number]));
      }
      static now() {
        return later;
      }
    }
    seed([plan()], [candidate(), candidate({ id: "example-keep", label: "E-1", updatedAt: AT })]);
    vi.stubGlobal("Date", Shifted as DateConstructor);
    await renderPage();
    await waitFor(() => expect(stored().map((c) => c.id)).toEqual(["example-keep"]));
    expect(logged(HIRING_KIT_ACTIONS.CANDIDATES_REMOVED).map((l) => l.payload)).toEqual([
      { count: 1, reason: "expired" },
    ]);
    tab("Candidates");
    expect(
      await screen.findByText("Removed 1 candidate whose last change was more than 90 days ago.")
    ).toBeInTheDocument();
  });

  it("pins the lines about keeping candidates for owner approval, each a whole sentence", () => {
    expect(HIRING_CLOSE_OFFER_LINE).toBe(
      "Closing the role keeps its candidates until 90 days after their last change."
    );
    expect(HIRING_REMOVED_ROLE_LINE).toBe(
      "Their plan was deleted. They stay here until you remove them, or until 90 days after their last change."
    );
    expect(HIRING_REMOVE_PLAN_LINE).toBe(
      "Removing only the plan keeps its candidates under Candidates of a removed role, until you remove them there or 90 days after their last change."
    );
    for (const line of [
      HIRING_CLOSE_OFFER_LINE,
      HIRING_REMOVED_ROLE_LINE,
      HIRING_REMOVE_PLAN_LINE,
    ]) {
      expect(line).toMatch(/^[A-Z].*\.$/);
      expect(line).not.toMatch(/[—–]| - /);
    }
  });
});
