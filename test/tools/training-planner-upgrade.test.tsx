import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  FOUR_CS,
  type PracticeCommunity,
  type SkillsMatrix,
  type TrainingDelivery,
  type TrainingModule,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";

/**
 * Training Planner (P3.6 A): the empty state and the example, the start
 * form (blank, ?topic=, ?skill= and the Skills Matrix chips), modules (add,
 * move, delete with Undo), parts (minutes refused past 240, ideas with
 * Undo, tool chips), What to check, the outline and the module draft
 * through the fallbacks (nothing until accepted, accept one and all, Undo,
 * the 13th module refused and kept), the AI lines, the run on the step
 * timer, the ROTI by Enter counts into a new session, Log a session,
 * questions sent to a community, Add to calendar, `?plan=`, the export and
 * the too-big refusal.
 */

const h = vi.hoisted(() => ({
  logs: [] as { action: string; payload?: Record<string, unknown> }[],
  cheers: [] as string[],
  markdown: "",
  ics: [] as { ics: string; filename: string }[],
  tooBig: false,
  emptyDraft: false,
}));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => h.logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({
  cheer: (tool: string, reason: string) => h.cheers.push(`${tool}:${reason}`),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/training-planner",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown: string }) => {
    h.markdown = markdown;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () => null,
}));
vi.mock("@/lib/utils/export", () => ({
  exportToICS: (ics: string, filename: string) => h.ics.push({ ics, filename }),
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/training/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/training/model")>();
  return { ...actual, fitsRow: (p: TrainingPlan) => !h.tooBig && actual.fitsRow(p) };
});
// `h.emptyDraft`: the module draft answers with no parts at all (as a model may).
vi.mock("@/lib/ai/tasks/training-planner.lite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/tasks/training-planner.lite")>();
  const task = actual.trainingDraftModuleTask;
  return {
    ...actual,
    trainingDraftModuleTask: {
      ...task,
      peek: () => (h.emptyDraft ? null : task.peek()),
      fallback: (input: Parameters<typeof task.fallback>[0]) =>
        h.emptyDraft ? { parts: [] } : task.fallback(input),
    },
  };
});

import { TrainingPlannerClient } from "@/app/(tools)/training-planner/training-planner-client";
import { buildExample } from "@/app/(tools)/training-planner/example";
import { trainingToMarkdown } from "@/app/(tools)/training-planner/markdown";
import { stopModuleRun } from "@/app/(tools)/training-planner/run";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import {
  COMMUNITY_TOPIC_NO_COMMUNITY,
  COMMUNITY_TOPIC_PICK,
} from "@/lib/handoffs/targets/community-topic";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import { TRAINING_MODULE_AI_LINE, TRAINING_OUTLINE_AI_LINE } from "@/lib/site/training-disclosure";
import { SKILLS_MATRIX_ID } from "@/lib/skills/coverage";
import { useDockTimer, countdown } from "@/lib/timer/dock-timer";
import {
  MODULE_TOO_LONG,
  TRAINING_PLAN_TOO_BIG,
  normalizeTrainingPlan,
  trainingGaps,
} from "@/lib/training/model";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

beforeAll(async () => {
  await loadSendToMenuItems();
});

const AT = "2026-11-20T09:00:00.000Z";
const ws = () => useWorkspaceStore.getState();
const stored = (id = "tplan_a") =>
  normalizeTrainingPlan((ws().trainingPlans ?? []).find((p) => p.id === id))!;

const mod = (
  id: string,
  minutes: number[],
  over: Partial<TrainingModule> = {}
): TrainingModule => ({
  id,
  title: `Module ${id}`,
  parts: FOUR_CS.map((c, i) => ({ c, minutes: minutes[i], activity: `Do ${c} in ${id}` })),
  ...over,
});
const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: "tplan_a",
  title: "Scrum basics",
  objectives: [{ id: "o1", text: "Know the events" }],
  modules: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const seed = (...plans: TrainingPlan[]) => useWorkspaceStore.setState({ trainingPlans: plans });
const actions = () => h.logs.map((l) => l.action);

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <TrainingPlannerClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

/** Type into a field and leave it, so it saves. */
function typeAndLeave(el: HTMLElement, value: string) {
  fireEvent.change(el, { target: { value } });
  fireEvent.blur(el);
}

const addForm = () => screen.getByLabelText("New module").closest("form")!;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  h.logs.length = 0;
  h.cheers.length = 0;
  h.markdown = "";
  h.ics.length = 0;
  h.tooBig = false;
  h.emptyDraft = false;
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/training-planner");
  window.sessionStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    trainingPlans: [],
    practiceCommunities: [],
    skillsMatrices: [],
    teamMembers: [],
  });
  useDockTimer.setState({ timer: null });
  stopModuleRun();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the empty state and the example", () => {
  it("offers to start or load the example; Clear example has Undo", async () => {
    renderPage();
    expect(
      screen.getByText("No training plan yet. Start one below, or load an example.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(await screen.findByRole("heading", { name: "Scrum in a morning" })).toBeInTheDocument();
    expect(ws().trainingPlans?.map((p) => p.id)).toEqual([
      exampleId("plan-scrum"),
      exampleId("plan-split"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().trainingPlans).toEqual([]);
    undo("Cleared the example");
    expect(ws().trainingPlans).toHaveLength(2);
    // Example changes are never logged.
    expect(h.logs).toEqual([]);
  });

  it("builds an example with no placeholder and sound totals", () => {
    const [scrum, split] = buildExample(new Date("2026-11-25T10:00:00Z"));
    expect(scrum.modules).toHaveLength(4);
    expect(scrum.deliveries?.[0]).toMatchObject({ roti: [0, 1, 3, 5, 2], source: "count" });
    expect(scrum.questions).toHaveLength(1);
    expect(split.modules.flatMap((m) => m.parts.map((p) => p.tool)).filter(Boolean)).toEqual([
      "card-decks",
      "example-mapping",
    ]);
    for (const p of [scrum, split]) {
      expect(trainingGaps(p).filter((g) => g.kind === "placeholder")).toEqual([]);
    }
  });
});

describe("starting a plan", () => {
  it("checks the form, then starts the plan and logs it", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    expect(await screen.findByText("Give the plan a title.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Story splitting" } });
    fireEvent.change(screen.getByLabelText("The time you have (minutes)"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    expect(
      await screen.findByText("The time you have is 15 to 960 minutes, in whole minutes.")
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("The time you have (minutes)"), {
      target: { value: "90" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add an objective" }));
    fireEvent.change(screen.getByLabelText("Objective 1"), { target: { value: "Split a story" } });
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    expect(await screen.findByRole("heading", { name: "Story splitting" })).toBeInTheDocument();
    const [made] = ws().trainingPlans ?? [];
    expect(made).toMatchObject({ title: "Story splitting", minutes: 90 });
    expect(made.objectives.map((o) => o.text)).toEqual(["Split a story"]);
    expect(h.logs).toEqual([
      {
        action: TRAINING_PLANNER_ACTIONS.PLAN_CREATED,
        payload: { planId: made.id, objectives: 1, from: "blank" },
      },
    ]);
  });

  it("starts from a community topic with ?topic=, keeping where it came from", async () => {
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({
          topics: [
            { id: "t1", title: "Better Sprint Goals", votes: 2, status: "open", createdAt: AT },
          ],
        }),
      ],
    });
    window.history.replaceState(null, "", "/training-planner?topic=t1");
    renderPage();
    expect(await screen.findByDisplayValue("Better Sprint Goals")).toBeInTheDocument();
    expect(screen.getByLabelText("Community of practice")).toHaveValue("cop_1");
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    await screen.findByRole("heading", { name: "Better Sprint Goals" });
    expect(ws().trainingPlans?.[0]).toMatchObject({
      communityId: "cop_1",
      sourceRef: { tool: "community-of-practice", id: "t1" },
    });
    expect(h.logs[0].payload).toMatchObject({ from: "topic" });
  });

  it("refuses an example topic, with a reason", async () => {
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({
          id: exampleId("cop"),
          topics: [{ id: "t1", title: "Example topic", votes: 0, status: "open", createdAt: AT }],
        }),
      ],
    });
    window.history.replaceState(null, "", "/training-planner?topic=t1");
    renderPage();
    expect(
      await screen.findByText(
        "Example topics can't start a plan. Clear the example and use your own."
      )
    ).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Example topic")).toBeNull();
  });

  const matrix: SkillsMatrix = {
    id: SKILLS_MATRIX_ID,
    members: [],
    skills: [
      { id: "s_k8s", name: "Kubernetes" },
      { id: "s_sql", name: "SQL", targetPeople: 2 },
      { id: "s_go", name: "Go" },
      { id: exampleId("skill-x"), name: "Example skill" },
    ],
    grid: {
      s_k8s: { m1: 1, m2: 0 },
      s_sql: { m1: 3, m2: 1 },
      s_go: { m1: 0, m2: 1 },
      [exampleId("skill-x")]: { m1: 0, m2: 0 },
    },
    version: 2,
    training: [{ id: "p1", skillId: "s_go", learnerId: "m2", toLevel: 2, createdAt: AT }],
  };
  const team = [
    { id: "m1", name: "Dee" },
    { id: "m2", name: "Sam" },
  ] as never;

  it("starts from a skill with ?skill=, with an objective of our own", async () => {
    useWorkspaceStore.setState({ skillsMatrices: [matrix], teamMembers: team });
    window.history.replaceState(null, "", "/training-planner?skill=s_k8s");
    renderPage();
    expect(await screen.findByDisplayValue("Kubernetes")).toBeInTheDocument();
    expect(screen.getByLabelText("Objective 1")).toHaveValue(
      "More of us can do Kubernetes on our own"
    );
    fireEvent.click(screen.getByRole("button", { name: "Start the plan" }));
    await screen.findByRole("heading", { name: "Kubernetes" });
    expect(ws().trainingPlans?.[0]).toMatchObject({ skillId: "s_k8s" });
    expect(h.logs[0].payload).toMatchObject({ from: "skill", objectives: 1 });
  });

  it("offers Skills Matrix chips for gaps and skills below target, not paired or example ones", async () => {
    useWorkspaceStore.setState({ skillsMatrices: [matrix], teamMembers: team });
    renderPage();
    const chips = await screen.findByRole("group", { name: "From your Team Skills Matrix" });
    expect(
      within(chips)
        .getAllByRole("button")
        .map((b) => b.textContent)
    ).toEqual([
      "Kubernetes: nobody on the team can do this yet",
      "SQL: fewer people than you want",
    ]);
    fireEvent.click(within(chips).getByRole("button", { name: /SQL/ }));
    expect(await screen.findByDisplayValue("SQL")).toBeInTheDocument();
  });

  it("offers a skill again once the person who was learning it left the team", async () => {
    // Sam, who was learning Go, is gone from the Team page; the pair is still in the matrix.
    useWorkspaceStore.setState({
      skillsMatrices: [matrix],
      teamMembers: [{ id: "m1", name: "Dee" }] as never,
    });
    renderPage();
    const chips = await screen.findByRole("group", { name: "From your Team Skills Matrix" });
    expect(
      within(chips).getByRole("button", { name: "Go: nobody on the team can do this yet" })
    ).toBeInTheDocument();
  });
});

describe("editing a plan", () => {
  it("puts focus back on New plan when the start form is cancelled", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "New plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New plan" }));
  });

  it("drops a community removed since, so the plan saves none", async () => {
    seed(plan({ communityId: "cop_gone" }));
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Edit plan" }));
    expect(screen.getByLabelText(/^Community of practice/)).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Save the plan" }));
    expect(stored().communityId).toBeUndefined();
  });

  it("saves an objective reworded here together with the one added elsewhere", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Edit plan" }));
    fireEvent.change(screen.getByLabelText("Objective 1"), { target: { value: "Run the events" } });
    act(() =>
      seed(
        plan({
          objectives: [
            { id: "o1", text: "Know the events" },
            { id: "o2", text: "Write a goal" },
          ],
        })
      )
    );
    expect(screen.getByLabelText("Objective 1")).toHaveValue("Run the events");
    expect(screen.getByLabelText("Objective 2")).toHaveValue("Write a goal");
    fireEvent.click(screen.getByRole("button", { name: "Save the plan" }));
    expect(stored().objectives).toEqual([
      { id: "o1", text: "Run the events" },
      { id: "o2", text: "Write a goal" },
    ]);
  });
});

describe("modules and parts", () => {
  it("adds a module with the default split, and logs it", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.change(within(addForm()).getByLabelText("New module"), {
      target: { value: "Why Scrum" },
    });
    fireEvent.click(within(addForm()).getByRole("button", { name: "Add module" }));
    const [m] = stored().modules;
    expect(m.title).toBe("Why Scrum");
    expect(m.parts.map((p) => p.minutes)).toEqual([4, 8, 14, 4]);
    expect(screen.getByRole("heading", { name: /1\. Why Scrum/ })).toBeInTheDocument();
    expect(h.logs).toContainEqual({
      action: TRAINING_PLANNER_ACTIONS.MODULE_ADDED,
      payload: { planId: "tplan_a", moduleId: m.id },
    });
  });

  it("checks a new module's minutes itself, with its own words", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    // No browser bubble: the page's line always says why.
    expect(addForm()).toHaveAttribute("novalidate");
    fireEvent.change(within(addForm()).getByLabelText("New module"), {
      target: { value: "Long one" },
    });
    fireEvent.change(within(addForm()).getByLabelText("Minutes"), { target: { value: "300" } });
    fireEvent.click(within(addForm()).getByRole("button", { name: "Add module" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A module runs 5 to 240 minutes. Split a longer one in two."
    );
    expect(stored().modules).toEqual([]);
  });

  it("moves modules with buttons named after them", async () => {
    seed(plan({ modules: [mod("a", [5, 5, 10, 5]), mod("b", [5, 5, 10, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(screen.getByRole("button", { name: "Move “Module a” up" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Move “Module a” down" }));
    expect(stored().modules.map((m) => m.id)).toEqual(["b", "a"]);
  });

  it("names each module's own controls after it", async () => {
    seed(plan({ modules: [mod("a", [5, 5, 10, 5]), mod("b", [5, 5, 10, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    for (const id of ["a", "b"]) {
      expect(screen.getByRole("textbox", { name: `Module title for “Module ${id}”` })).toHaveValue(
        `Module ${id}`
      );
      expect(screen.getByLabelText(`Break after “Module ${id}” (minutes)`)).toHaveValue(0);
      expect(
        screen.getByRole("button", { name: `Run this module, “Module ${id}”` })
      ).toBeInTheDocument();
      expect(
        screen.getByRole("checkbox", { name: `Know the events, served by “Module ${id}”` })
      ).not.toBeChecked();
    }
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Know the events, served by “Module b”" })
    );
    expect(stored().modules.map((m) => m.serves)).toEqual([undefined, ["o1"]]);
  });

  it("deletes a module with Undo, taking it out of the sessions that ran it", async () => {
    seed(
      plan({
        modules: [mod("a", [5, 5, 10, 5]), mod("b", [5, 5, 10, 5])],
        deliveries: [
          { id: "d1", date: "2026-11-01", source: "typed", moduleIds: ["a", "b"], createdAt: AT },
        ],
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Delete “Module a”" }));
    expect(stored().modules.map((m) => m.id)).toEqual(["b"]);
    expect(stored().deliveries?.[0].moduleIds).toEqual(["b"]);
    expect(actions()).toContain(TRAINING_PLANNER_ACTIONS.MODULE_REMOVED);
    undo("Deleted “Module a”");
    expect(stored().modules.map((m) => m.id)).toEqual(["a", "b"]);
    expect(stored().deliveries?.[0].moduleIds).toEqual(["b", "a"]);
  });

  it("refuses a part's minutes past 240", async () => {
    seed(plan({ modules: [mod("a", [10, 20, 200, 10])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    typeAndLeave(screen.getByLabelText("Minutes for Concrete practice in “Module a”"), "205");
    expect(screen.getByText(MODULE_TOO_LONG)).toBeInTheDocument();
    expect(stored().modules[0].parts[2].minutes).toBe(200);
    typeAndLeave(screen.getByLabelText("Minutes for Concrete practice in “Module a”"), "150");
    expect(stored().modules[0].parts[2].minutes).toBe(150);
  });

  it("never saves minutes it can't read as none: the saved ones come back", async () => {
    seed(plan({ modules: [mod("a", [10, 20, 30, 10], { breakAfter: 15 })] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    // A browser reports "30-" in a number box as "" with validity.badInput.
    const slip = (el: HTMLElement) => {
      fireEvent.change(el, { target: { value: "" } });
      Object.defineProperty(el, "validity", { configurable: true, value: { badInput: true } });
      fireEvent.blur(el);
      Object.defineProperty(el, "validity", { configurable: true, value: { badInput: false } });
    };
    const part = screen.getByLabelText("Minutes for Concrete practice in “Module a”");
    slip(part);
    expect(screen.getByText("Minutes are a whole number from 0 to 240.")).toBeInTheDocument();
    expect(part).toHaveValue(30);
    const rest = screen.getByLabelText("Break after “Module a” (minutes)");
    slip(rest);
    expect(screen.getByText(/^A break is a whole number of minutes/)).toBeInTheDocument();
    expect(rest).toHaveValue(15);
    expect(stored().modules[0]).toMatchObject({ breakAfter: 15 });
    expect(stored().modules[0].parts[2].minutes).toBe(30);
    // A cleared box means none, as before.
    typeAndLeave(part, "");
    expect(stored().modules[0].parts[2].minutes).toBe(0);
  });

  it("says once, beside the part, why a part's change wasn't saved", async () => {
    seed(plan({ modules: [mod("a", [10, 20, 30, 10])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    h.tooBig = true;
    const field = screen.getByLabelText("Minutes for Concrete practice in “Module a”");
    typeAndLeave(field, "40");
    expect(screen.getAllByText(TRAINING_PLAN_TOO_BIG)).toHaveLength(1);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(stored().modules[0].parts[2].minutes).toBe(30);
  });

  it("fills a part from an idea, with its tool chip, and Undo puts it back", async () => {
    seed(plan({ modules: [mod("a", [5, 10, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    const picker = screen.getByRole("button", {
      name: "Pick an idea for Concrete practice in “Module a”",
    });
    fireEvent.keyDown(picker, { key: "Enter" });
    // Moving through the ideas uses none of them: only choosing one does.
    const items = screen.getAllByRole("menuitem");
    expect(items.length).toBeGreaterThan(1);
    fireEvent.keyDown(items[0], { key: "ArrowDown" });
    expect(stored().modules[0].parts[2]).toMatchObject({
      minutes: 20,
      activity: "Do practice in a",
    });
    fireEvent.click(screen.getByRole("menuitem", { name: /^Split a story together/ }));
    expect(stored().modules[0].parts[2]).toMatchObject({ minutes: 15, tool: "card-decks" });
    expect(stored().modules[0].parts[2].activity).toMatch(/^Split a story together/);
    const chip = screen.getByRole("link", {
      name: "Open Card Decks for Concrete practice in “Module a”",
    });
    expect(chip).toHaveAttribute("href", "/card-decks");
    undo(/^Used “Split a story together/);
    expect(stored().modules[0].parts[2]).toMatchObject({
      minutes: 20,
      activity: "Do practice in a",
    });
    expect(stored().modules[0].parts[2].tool).toBeUndefined();
  });

  it("keeps the minutes typed since when an idea is undone", async () => {
    seed(plan({ modules: [mod("a", [5, 10, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Pick an idea for Concrete practice in “Module a”" }),
      { key: "Enter" }
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /^Split a story together/ }));
    act(() =>
      useWorkspaceStore.getState().upsertTrainingPlan({
        ...stored(),
        modules: stored().modules.map((m) => ({
          ...m,
          parts: m.parts.map((p, i) => (i === 2 ? { ...p, minutes: 25 } : p)),
        })),
      })
    );
    undo(/^Used “Split a story together/);
    expect(stored().modules[0].parts[2]).toMatchObject({
      minutes: 25,
      activity: "Do practice in a",
    });
  });

  it("keeps the words typed over an idea since, and says so", async () => {
    seed(plan({ modules: [mod("a", [5, 10, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Pick an idea for Concrete practice in “Module a”" }),
      { key: "Enter" }
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /^Split a story together/ }));
    act(() =>
      useWorkspaceStore.getState().upsertTrainingPlan({
        ...stored(),
        modules: stored().modules.map((m) => ({
          ...m,
          parts: m.parts.map((p, i) => (i === 2 ? { ...p, activity: "Split our own" } : p)),
        })),
      })
    );
    undo(/^Used “Split a story together/);
    expect(stored().modules[0].parts[2].activity).toBe("Split our own");
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “Module a” since.", {
      kind: "warning",
    });
  });

  it("links a structure to its Liberating Structures card, and hides an unknown tool", async () => {
    seed(
      plan({
        modules: [
          mod("a", [5, 10, 20, 5], {
            parts: [
              { c: "connections", minutes: 5, activity: "Hi", tool: "not-a-tool" },
              { c: "concepts", minutes: 10, activity: "Talk" },
              {
                c: "practice",
                minutes: 20,
                activity: "Run it",
                tool: "liberating-structures",
                structure: "ls-1-2-4-all",
              },
              { c: "conclusions", minutes: 5, activity: "Wrap" },
            ],
          }),
        ],
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(screen.getByRole("link", { name: /Open Liberating Structures/ })).toHaveAttribute(
      "href",
      "/liberating-structures?structure=ls-1-2-4-all"
    );
    expect(screen.getAllByRole("link", { name: /^Open / })).toHaveLength(1);
  });
});

describe("What to check", () => {
  it("lists the plan's warnings, and says when there is nothing to check", async () => {
    seed(plan({ minutes: 30, modules: [mod("a", [5, 25, 20, 5], { serves: ["o1"] })] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    const list = screen.getByRole("list", { name: "What to check" });
    expect(within(list).getByText(/Concepts run 25 minutes in one go/)).toBeInTheDocument();
    expect(
      within(list).getByText(/practice \(20 min\) is shorter than concepts/)
    ).toBeInTheDocument();
    expect(within(list).getByText(/The plan runs 55 minutes/)).toBeInTheDocument();
    cleanup();
    seed(plan({ modules: [mod("a", [5, 10, 20, 5], { serves: ["o1"] })] }));
    renderPage();
    expect(await screen.findByText("Nothing to check right now.")).toBeInTheDocument();
  });
});

describe("the outline and the module draft, without AI", () => {
  it("adds nothing until accepted; Add one, then Undo", async () => {
    seed(plan({ minutes: 60 }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Outline without AI" }));
    const list = await screen.findByRole("heading", { name: "Modules to add" });
    expect(list).toBeInTheDocument();
    expect(stored().modules).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /^Add: Know the events/ }));
    expect(stored().modules).toHaveLength(1);
    expect(stored().modules[0]).toMatchObject({ title: "Know the events", serves: ["o1"] });
    expect(stored().modules[0].parts.map((p) => p.minutes)).toEqual([9, 15, 27, 9]);
    expect(h.logs).toContainEqual({
      action: TRAINING_PLANNER_ACTIONS.OUTLINE_DRAFTED,
      payload: { source: "starter", count: 1 },
    });
    undo("Added “Know the events”");
    expect(stored().modules).toEqual([]);
  });

  it("links an accepted module to the objective the ask sent, even after the plan's objectives change", async () => {
    seed(
      plan({
        objectives: [
          { id: "o1", text: "Know the events" },
          { id: "o2", text: "Write stories" },
          { id: "o3", text: "Split stories" },
        ],
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Outline without AI" }));
    await screen.findByRole("heading", { name: "Modules to add" });
    // The first objective goes while the suggestions are open: index 1 is now Split stories.
    act(() => seed({ ...stored(), objectives: stored().objectives.slice(1) }));
    fireEvent.click(screen.getByRole("button", { name: /^Add: Write stories/ }));
    expect(stored().modules).toHaveLength(1);
    expect(stored().modules[0]).toMatchObject({ title: "Write stories", serves: ["o2"] });
    // The objective a suggestion served is gone: the module serves none, not another one.
    act(() => seed({ ...stored(), objectives: stored().objectives.filter((o) => o.id !== "o3") }));
    fireEvent.click(screen.getByRole("button", { name: /^Add: Split stories/ }));
    expect(stored().modules).toHaveLength(2);
    expect(stored().modules[1].title).toBe("Split stories");
    expect(stored().modules[1].serves ?? []).toEqual([]);
  });

  it("refuses the 13th module and keeps it in the list", async () => {
    seed(
      plan({
        objectives: [
          { id: "o1", text: "One" },
          { id: "o2", text: "Two" },
        ],
        modules: Array.from({ length: 11 }, (_, i) => mod(`m${i}`, [1, 1, 1, 1])),
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Outline without AI" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Add all 2/ }));
    expect(stored().modules).toHaveLength(12);
    expect(
      screen.getByText("1 module didn't fit. A plan holds 12 modules at most.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Add: Two/ })).toBeInTheDocument();
  });

  it("splits a part's materials on the Arabic comma too", async () => {
    seed(plan({ modules: [mod("a", [5, 10, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    const box = screen.getAllByRole("textbox", { name: /^Materials for/ })[0];
    fireEvent.change(box, { target: { value: "ورق لاصق، مؤقت" } });
    fireEvent.blur(box);
    expect(stored().modules[0].parts[0].materials).toEqual(["ورق لاصق", "مؤقت"]);
  });

  it("drafts a module's empty parts; Use one, then Undo", async () => {
    seed(
      plan({
        modules: [
          mod("a", [5, 10, 20, 5], {
            parts: FOUR_CS.map((c, i) => ({
              c,
              minutes: [5, 10, 20, 5][i],
              activity: c === "practice" ? "Already planned" : "",
            })),
          }),
        ],
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    await screen.findByRole("heading", { name: "Parts for “Module a”" });
    expect(stored().modules[0].parts[0].activity).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /^Use: Connections/ }));
    expect(stored().modules[0].parts[0].activity).toMatch(/^Pair talk: what do you already know/);
    expect(h.logs).toContainEqual({
      action: TRAINING_PLANNER_ACTIONS.PARTS_DRAFTED,
      payload: { moduleId: "a", source: "starter", count: 1 },
    });
    undo("Used the Connections suggestion");
    expect(stored().modules[0].parts[0].activity).toBe("");
  });

  it("keeps the words typed over a suggestion since, on Undo", async () => {
    const parts = FOUR_CS.map((c) => ({ c, minutes: 5, activity: "" }));
    seed(plan({ modules: [mod("a", [5, 5, 5, 5], { parts })] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    await screen.findByRole("heading", { name: "Parts for “Module a”" });
    fireEvent.click(screen.getByRole("button", { name: /^Use: Connections/ }));
    act(() =>
      useWorkspaceStore.getState().upsertTrainingPlan({
        ...stored(),
        modules: stored().modules.map((m) => ({
          ...m,
          parts: m.parts.map((p, i) => (i === 0 ? { ...p, activity: "Our own opener" } : p)),
        })),
      })
    );
    undo("Used the Connections suggestion");
    expect(stored().modules[0].parts[0].activity).toBe("Our own opener");
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “Module a” since.", {
      kind: "warning",
    });
  });

  it("uses all the drafted parts in one write, with one Undo that empties them again", async () => {
    seed(
      plan({
        modules: [
          mod("a", [5, 10, 20, 5], {
            parts: FOUR_CS.map((c, i) => ({ c, minutes: [5, 10, 20, 5][i], activity: "" })),
          }),
        ],
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    await screen.findByRole("heading", { name: "Parts for “Module a”" });
    fireEvent.click(screen.getByRole("button", { name: "Use all 4" }));
    const parts = stored().modules[0].parts;
    expect(parts.map((p) => p.c)).toEqual(FOUR_CS);
    expect(parts.every((p) => p.activity.trim() !== "")).toBe(true);
    expect(parts[0].activity).toMatch(/^Pair talk: what do you already know/);
    expect(h.logs.filter((l) => l.action === TRAINING_PLANNER_ACTIONS.PARTS_DRAFTED)).toEqual([
      {
        action: TRAINING_PLANNER_ACTIONS.PARTS_DRAFTED,
        payload: { moduleId: "a", source: "starter", count: 4 },
      },
    ]);
    expect(toastSpy.mock.calls.filter((c) => /^Used /.test(String(c[0])))).toHaveLength(1);
    undo("Used 4 suggestions for “Module a”");
    expect(stored().modules[0].parts.map((p) => p.activity)).toEqual(["", "", "", ""]);
  });

  it("claims no reason it can't back when a draft brings no parts", async () => {
    seed(
      plan({
        modules: [
          mod("a", [5, 10, 20, 5], {
            parts: FOUR_CS.map((c, i) => ({ c, minutes: [5, 10, 20, 5][i], activity: "" })),
          }),
        ],
      })
    );
    h.emptyDraft = true;
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    expect(
      await screen.findByText(
        "Nothing to suggest this time. Try again, or pick an idea for each empty part."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/every part already says what happens/)).toBeNull();
  });

  it("holds the draft back under 5 minutes, saying why", async () => {
    seed(
      plan({
        modules: [
          mod("a", [1, 1, 1, 1], { parts: FOUR_CS.map((c) => ({ c, minutes: 1, activity: "" })) }),
        ],
      })
    );
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    expect(
      await screen.findByText("Give this module at least 5 minutes first.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Parts for/ })).toBeNull();
  });

  it("says what each AI button sends only while it will send", async () => {
    seed(plan({ modules: [mod("a", [5, 10, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(screen.queryByText(TRAINING_OUTLINE_AI_LINE)).toBeNull();
    expect(screen.queryByText(TRAINING_MODULE_AI_LINE)).toBeNull();
    cleanup();
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(screen.getByText(TRAINING_OUTLINE_AI_LINE)).toBeInTheDocument();
    expect(screen.getByText(TRAINING_MODULE_AI_LINE)).toBeInTheDocument();
  });
});

describe("running a module", () => {
  it("runs the parts with minutes on the step timer, logs the finish and offers Log this session", async () => {
    seed(plan({ modules: [mod("a", [5, 0, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Run this module, “Module a”" }));
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    expect(useDockTimer.getState().timer?.href).toBe("/training-planner");
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(h.logs).toContainEqual({
      action: TRAINING_PLANNER_ACTIONS.MODULE_RUN,
      payload: { moduleId: "a", parts: 3, minutes: 30 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log this session" }));
    expect(await screen.findByRole("button", { name: "Log the session" })).toBeInTheDocument();
    // The form opens far below the run's panel, which goes: focus goes to it.
    await waitFor(() => expect(screen.getByLabelText(/^Day it ran/)).toHaveFocus());
  });

  it("says who holds the timer when another page does", async () => {
    useDockTimer.setState({ timer: countdown("Retro timebox", "/retro", 300) });
    seed(plan({ modules: [mod("a", [5, 5, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Run this module, “Module a”" }));
    const notice = screen.getByText("The timer is in use by Retro timebox. Stop it there first.");
    // Said once, by the announcer: the notice itself is no second live region.
    expect(notice.closest("[role='status'], [aria-live]")).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "The timer is in use by Retro timebox. Stop it there first."
      )
    );
    expect(useDockTimer.getState().timer?.href).toBe("/retro");
  });

  it("carries on with a run whose module was deleted", async () => {
    seed(plan({ modules: [mod("a", [5, 5, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Run this module, “Module a”" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete “Module a”" }));
    expect(stored().modules).toEqual([]);
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByText("Step 2 of 4")).toBeInTheDocument();
  });
});

describe("the ROTI and Log a session", () => {
  it("counts a ROTI with Enter counts, saves it as a new session, and Undo takes it out", async () => {
    seed(plan({ modules: [mod("a", [5, 5, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Ask the room for a ROTI" }));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const panel = (await screen.findByRole("heading", { name: "ROTI for “Scrum basics”" })).closest(
      ".rounded-xl, section, div"
    ) as HTMLElement;
    const card = panel.parentElement?.parentElement ?? document.body;
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const counts = [0, 1, 2, 1, 0];
    const labels = [
      "0: A waste of my time",
      "1: Less than I gave",
      "2: About what I gave",
      "3: More than I gave",
      "4: Far more than I gave",
    ];
    await waitFor(() =>
      expect(within(card).getAllByLabelText(labels[0]).length).toBeGreaterThan(0)
    );
    labels.forEach((l, i) =>
      fireEvent.change(within(card).getAllByLabelText(l)[0], {
        target: { value: String(counts[i]) },
      })
    );
    fireEvent.click(within(card).getByRole("button", { name: "Show totals" }));
    fireEvent.click(await within(card).findByRole("button", { name: "Save round" }));
    const [d] = stored().deliveries ?? [];
    expect(d).toMatchObject({ roti: counts, source: "count", date: todayLocalISO() });
    expect(h.logs).toContainEqual({
      action: TRAINING_PLANNER_ACTIONS.DELIVERY_LOGGED,
      payload: { people: null, responses: 4, source: "count" },
    });
    expect(h.cheers).toEqual(["training-planner:done"]);
    // It opens the new session to add people, notes and modules.
    expect(await screen.findByRole("button", { name: "Save session" })).toBeInTheDocument();
    undo("Saved the round");
    expect(stored().deliveries ?? []).toEqual([]);
  });

  it("puts focus back on the ROTI's button when its panel is closed", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    const ask = screen.getByRole("button", { name: "Ask the room for a ROTI" });
    fireEvent.click(ask);
    fireEvent.click(await screen.findByRole("button", { name: "Close the ROTI" }));
    await waitFor(() => expect(ask).toHaveFocus());
  });

  it("logs a session once, with the cheer, and an edit later is a plain change", async () => {
    seed(plan({ modules: [mod("a", [5, 5, 20, 5])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Log a session" }));
    const form = screen.getByRole("button", { name: "Log the session" }).closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Day it ran/), {
      target: { value: "2026-11-02" },
    });
    fireEvent.change(within(form).getByLabelText("How many came"), { target: { value: "12" } });
    fireEvent.change(within(form).getByLabelText("3: More than I gave"), {
      target: { value: "4" },
    });
    fireEvent.change(within(form).getByLabelText("How many came"), { target: { value: "1" } });
    fireEvent.click(within(form).getByRole("button", { name: "Log the session" }));
    expect(within(form).getByText(/4 answers for 1 attendee/)).toBeVisible();
    expect(stored().deliveries ?? []).toHaveLength(0);
    fireEvent.change(within(form).getByLabelText("How many came"), { target: { value: "12" } });
    fireEvent.click(within(form).getByLabelText("Module a"));
    fireEvent.click(within(form).getByRole("button", { name: "Log the session" }));
    expect(stored().deliveries).toEqual([
      expect.objectContaining({
        date: "2026-11-02",
        people: 12,
        roti: [0, 0, 0, 4, 0],
        source: "typed",
        moduleIds: ["a"],
      }),
    ]);
    expect(h.logs.filter((l) => l.action === TRAINING_PLANNER_ACTIONS.DELIVERY_LOGGED)).toEqual([
      {
        action: TRAINING_PLANNER_ACTIONS.DELIVERY_LOGGED,
        payload: { people: 12, responses: 4, source: "typed" },
      },
    ]);
    expect(h.cheers).toEqual(["training-planner:done"]);
    fireEvent.click(screen.getByRole("button", { name: "Edit the session on 2 Nov 2026" }));
    const edit = screen.getByRole("button", { name: "Save session" }).closest("form")!;
    fireEvent.change(within(edit).getByLabelText("How many came"), { target: { value: "14" } });
    fireEvent.click(within(edit).getByRole("button", { name: "Save session" }));
    expect(stored().deliveries?.[0].people).toBe(14);
    expect(
      h.logs.filter((l) => l.action === TRAINING_PLANNER_ACTIONS.DELIVERY_LOGGED)
    ).toHaveLength(1);
    expect(h.cheers).toHaveLength(1);
  });

  it("saves a session's counts and modules edited here together with the ones from elsewhere", async () => {
    const session = (over: Partial<TrainingDelivery>): Partial<TrainingPlan> => ({
      modules: [mod("a", [5, 5, 20, 5]), mod("b", [5, 5, 20, 5])],
      deliveries: [{ id: "d1", date: "2026-11-01", source: "typed", createdAt: AT, ...over }],
    });
    seed(plan(session({ roti: [0, 0, 1, 2, 3] })));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Edit the session on 1 Nov 2026" }));
    const edit = screen.getByRole("button", { name: "Save session" }).closest("form")!;
    fireEvent.change(within(edit).getByLabelText("3: More than I gave"), {
      target: { value: "4" },
    });
    fireEvent.click(within(edit).getByLabelText("Module a"));
    // Another device corrects another count and ticks the other module.
    act(() => seed(plan(session({ roti: [0, 0, 5, 2, 3], moduleIds: ["b"] }))));
    fireEvent.click(within(edit).getByRole("button", { name: "Save session" }));
    expect(stored().deliveries?.[0].roti).toEqual([0, 0, 5, 4, 3]);
    expect([...(stored().deliveries?.[0].moduleIds ?? [])].sort()).toEqual(["a", "b"]);
  });

  it("puts focus back on what opened a session's form when it's cancelled", async () => {
    seed(plan({ deliveries: [{ id: "d1", date: "2026-11-01", source: "typed", createdAt: AT }] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    const log = screen.getByRole("button", { name: "Log a session" });
    fireEvent.click(log);
    await waitFor(() => expect(screen.getByLabelText(/^Day it ran/)).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Log a session" }))
    );
    const edit = screen.getByRole("button", { name: "Edit the session on 1 Nov 2026" });
    fireEvent.click(edit);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(edit));
  });

  it("takes a session logged by hand back out with Undo", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Log a session" }));
    const form = screen.getByRole("button", { name: "Log the session" }).closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Day it ran/), {
      target: { value: "2026-11-02" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Log the session" }));
    expect(stored().deliveries).toHaveLength(1);
    undo("Logged the session on 2 Nov 2026");
    expect(stored().deliveries ?? []).toEqual([]);
  });

  it("refuses a session in the future", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Log a session" }));
    const form = screen.getByRole("button", { name: "Log the session" }).closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Day it ran/), {
      target: { value: "2999-01-01" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Log the session" }));
    expect(
      await screen.findByText("Log a session on the day it ran, today or before.")
    ).toBeInTheDocument();
    expect(stored().deliveries).toBeUndefined();
  });
});

describe("open questions", () => {
  it("adds a question and sends it to the only community, logging the route", async () => {
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.change(screen.getByLabelText("New question"), {
      target: { value: "How do we size spikes?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add question" }));
    expect(stored().questions?.map((q) => q.text)).toEqual(["How do we size spikes?"]);
    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… How do we size spikes\?/ }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Community of practice topic" }));
    const topics = ws().practiceCommunities?.[0].topics ?? [];
    expect(topics).toEqual([
      expect.objectContaining({
        title: "How do we size spikes?",
        sourceRef: { tool: "training-planner", id: stored().questions?.[0].id, doc: "tplan_a" },
      }),
    ]);
    expect(stored().questions?.[0].sentTo?.[0]).toMatchObject({
      route: "community-topic",
      targetId: topics[0].id,
    });
    expect(h.logs).toContainEqual({
      action: TRAINING_PLANNER_ACTIONS.QUESTION_SENT,
      payload: { route: "community-topic" },
    });
  });

  it("names why a question can't go: an example plan, no community, several and none named", async () => {
    seed(plan({ id: exampleId("plan-1"), questions: [{ id: "q1", text: "Why?" }] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(screen.getByRole("button", { name: /^Send to… Why\?/ })).toBeDisabled();
    expect(screen.getByText("Example plans' questions can't be sent.")).toBeInTheDocument();
    cleanup();
    seed(plan({ questions: [{ id: "q1", text: "Why?" }] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… Why\?/ }), { key: "Enter" });
    expect(await screen.findByText(COMMUNITY_TOPIC_NO_COMMUNITY)).toBeInTheDocument();
    cleanup();
    useWorkspaceStore.setState({
      practiceCommunities: [community(), community({ id: "cop_2", name: "Product chapter" })],
    });
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… Why\?/ }), { key: "Enter" });
    expect(await screen.findByText(COMMUNITY_TOPIC_PICK)).toBeInTheDocument();
  });
});

describe("calendar, links, export and size", () => {
  it("adds the plan to a calendar once it has a date and a start time", async () => {
    seed(plan({ modules: [mod("a", [10, 15, 40, 10])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(screen.getByRole("button", { name: "Add to calendar" })).toBeDisabled();
    expect(screen.getByText("Give the plan a date and a start time first.")).toBeInTheDocument();
    cleanup();
    seed(plan({ date: "2026-12-01", startTime: "09:30", modules: [mod("a", [10, 15, 40, 10])] }));
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    fireEvent.click(screen.getByRole("button", { name: "Add to calendar" }));
    await waitFor(() => expect(h.ics).toHaveLength(1));
    expect(h.ics[0].filename).toBe("training-scrum-basics");
    expect(h.ics[0].ics).toContain("SUMMARY:Scrum basics");
    expect(h.ics[0].ics).toContain("BEGIN:VEVENT");
  });

  it("opens a plan from ?plan=", async () => {
    seed(plan(), plan({ id: "tplan_b", title: "Kanban basics" }));
    window.history.replaceState(null, "", "/training-planner?plan=tplan_b");
    renderPage();
    expect(await screen.findByRole("heading", { name: "Kanban basics" })).toBeInTheDocument();
  });

  it("exports the plan shown as Markdown", async () => {
    const p = plan({ modules: [mod("a", [5, 10, 20, 5])] });
    seed(p);
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    expect(h.markdown).toContain("# Scrum basics");
    expect(h.markdown).toContain("| Part | Minutes | What happens | Tool |");
    expect(h.markdown).toContain("The 4Cs come from Sharon Bowman's");
    expect(trainingToMarkdown(null, { today: "" })).toBe("");
  });

  it("refuses a change that makes the plan too big to save", async () => {
    seed(plan());
    renderPage();
    await screen.findByRole("heading", { name: "Scrum basics" });
    h.tooBig = true;
    fireEvent.change(within(addForm()).getByLabelText("New module"), { target: { value: "Big" } });
    fireEvent.click(within(addForm()).getByRole("button", { name: "Add module" }));
    expect(screen.getByText(TRAINING_PLAN_TOO_BIG)).toBeInTheDocument();
    expect(stored().modules).toEqual([]);
  });
});
