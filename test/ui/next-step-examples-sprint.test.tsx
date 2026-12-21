import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";
import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Sprint, planning and backlog tools whose example never reaches the
 * workspace (held in the page's state, a shell it shares, or the tool's
 * own store): their "Next step" card says its step is for the person's own
 * data exactly while the example shows (audit V3 T020's root cause, S10).
 * See next-step-examples.harness for how the card is fed.
 */

vi.mock("@/components/layout/tool-page-wrapper", async () => {
  const { NextStepCard } = await import("@/components/tool-frame/next-step");
  return {
    ToolPageWrapper: ({
      toolId,
      nextStep,
      children,
    }: {
      toolId?: string;
      nextStep?: NextStepPage;
      children: ReactNode;
    }) => (
      <div>
        {children}
        {toolId && <NextStepCard toolId={toolId} page={nextStep} />}
      </div>
    ),
  };
});
// Every tool's rule gives one step: the card always shows (see the harness).
vi.mock("@/lib/tools/next-steps", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tools/next-steps")>();
  const none = {};
  const probe = {
    select: () => none,
    steps: () => [{ id: "probe", label: "Probe step", href: "/" }],
  };
  return { ...real, getNextStepRule: () => probe };
});
// Recharts has nothing to measure in jsdom: each tool's charts draw nothing.
const noCharts = vi.hoisted(() => async (importOriginal: () => Promise<unknown>) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(real).map(([k, v]) => [k, /Chart$/.test(k) ? () => null : v])
  );
});
vi.mock("@/app/(tools)/burndown/charts", noCharts);
vi.mock("@/app/(tools)/burnup/charts", noCharts);
vi.mock("@/app/(tools)/velocity/charts", noCharts);
vi.mock("@/app/(tools)/sprint-compare/charts", noCharts);
vi.mock("@/app/(tools)/sprint-metrics/charts", noCharts);
vi.mock("@/app/(tools)/kanban/charts", noCharts);
vi.mock("@/app/(tools)/retro-actions/charts", noCharts);
vi.mock("@/app/(tools)/refinement/charts", noCharts);
vi.mock("@/app/(tools)/release-planner/charts", noCharts);
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
    message: vi.fn(),
    promise: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined, toolRunId: "test" }),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/sonification/use-sonification", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/use-sonification")>()),
  useToolSonification: () => () => undefined,
}));
vi.mock("@/lib/sonification/emit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/emit")>()),
  emit: () => undefined,
  emitRtEvent: () => undefined,
}));
vi.mock("@/lib/celebrate/cheer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/cheer")>()),
  cheer: () => undefined,
}));
const router = vi.hoisted(() => ({
  push: () => undefined,
  replace: () => undefined,
  prefetch: () => undefined,
  back: () => undefined,
  refresh: () => undefined,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { BurndownClient } from "@/app/(tools)/burndown/burndown-client";
import { BurnupClient } from "@/app/(tools)/burnup/burnup-client";
import { VelocityClient } from "@/app/(tools)/velocity/velocity-client";
import { SprintCompareClient } from "@/app/(tools)/sprint-compare/sprint-compare-client";
import { SprintMetricsClient } from "@/app/(tools)/sprint-metrics/sprint-metrics-client";
import { SprintPlanningClient } from "@/app/(tools)/sprint-planning/sprint-planning-client";
import { SprintReviewClient } from "@/app/(tools)/sprint-review/sprint-review-client";
import { SprintCockpitClient } from "@/app/(tools)/sprint/sprint-cockpit-client";
import { KanbanClient } from "@/app/(tools)/kanban/kanban-client";
import { BOARD_VIEW_KEY } from "@/app/(tools)/kanban/board-view";
import { BacklogHealthClient } from "@/app/(tools)/backlog-health/backlog-health-client";
import { ProductGoalClient } from "@/app/(tools)/product-goal/product-goal-client";
import { InterruptBufferClient } from "@/app/(tools)/interrupt-buffer/interrupt-buffer-client";
import { RetroActionsClient } from "@/app/(tools)/retro-actions/retro-actions-client";
import { RefinementClient } from "@/app/(tools)/refinement/refinement-client";
import { ReleasePlannerClient } from "@/app/(tools)/release-planner/release-planner-client";
import { EstimationGuideClient } from "@/app/(tools)/estimation-guide/estimation-guide-client";
import { WalkingSkeletonClient } from "@/app/(tools)/walking-skeleton/walking-skeleton-client";

const EMPTY_WORKSPACE = useWorkspaceStore.getState();

beforeAll(() => {
  // Recharts' ResponsiveContainer needs it; jsdom doesn't ship one.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

beforeEach(() => {
  window.localStorage.clear();
  useWorkspaceStore.setState(EMPTY_WORKSPACE, true);
  resetSelectedSprint();
  useSprintMigrationStore.setState({ status: "idle" });
});

const CASES: ExampleCase[] = [
  // In the sprint shell Burndown and Burnup share.
  { tool: "Burndown", page: () => <BurndownClient /> },
  { tool: "Burnup", page: () => <BurnupClient /> },
  { tool: "Velocity", page: () => <VelocityClient /> },
  { tool: "Sprint Compare", page: () => <SprintCompareClient /> },
  { tool: "Sprint Metrics", page: () => <SprintMetricsClient /> },
  // In the tool below the page.
  { tool: "Sprint Planning", page: () => <SprintPlanningClient />, load: /^See an example plan/ },
  { tool: "Sprint Cockpit", page: () => <SprintCockpitClient />, load: /^See an example first/ },
  { tool: "Retro Actions", page: () => <RetroActionsClient /> },
  { tool: "Sprint Review", page: () => <SprintReviewClient />, load: /^See an example review/ },
  {
    tool: "Kanban, its sprint board",
    page: () => <KanbanClient />,
    load: /^See an example board/,
    // No sprint is running, so the Flow board opens unless the Sprint board was picked.
    before: () => window.localStorage.setItem(BOARD_VIEW_KEY, JSON.stringify("sprint")),
  },
  {
    tool: "Kanban, its Definition of Workflow",
    page: () => <KanbanClient />,
    load: /^See an example workflow/,
  },
  { tool: "Backlog Health", page: () => <BacklogHealthClient />, load: /^See an example backlog/ },
  { tool: "Product Goal", page: () => <ProductGoalClient /> },
  {
    tool: "Interrupt Buffer",
    page: () => <InterruptBufferClient />,
    load: /^See an example sprint/,
  },
  // In the tool's own store.
  { tool: "Refinement", page: () => <RefinementClient /> },
  { tool: "Release Planner", page: () => <ReleasePlannerClient /> },
  { tool: "Estimation Guide", page: () => <EstimationGuideClient /> },
  { tool: "Walking Skeleton", page: () => <WalkingSkeletonClient /> },
];

describe("the next step beside a sprint or planning tool's example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
