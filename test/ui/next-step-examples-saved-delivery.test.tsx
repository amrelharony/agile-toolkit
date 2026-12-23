import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";
import { DORA_DOC_ID } from "@/lib/dora/samples";
import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Sprint, delivery and quality tools whose example is saved to the workspace, as rows the tool's
 * next-step rule leaves out (example ids): their "Next step" card says its
 * step is for the person's own data exactly while the example shows, as the
 * page's "Example data" notice does (audit V3 T020's root cause, S10). See
 * next-step-examples.harness for how the card is fed.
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
vi.mock("@/app/(tools)/impediments/charts", noCharts);
vi.mock("@/app/(tools)/risk-register/charts", noCharts);
vi.mock("@/app/(tools)/tech-debt/charts", noCharts);
vi.mock("@/app/(tools)/kanban/charts", noCharts);
vi.mock("@/app/(tools)/dora-scorecard/charts", noCharts);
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
vi.mock("@/lib/celebrate/cheer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/cheer")>()),
  cheer: () => undefined,
}));
// No old blob to move and no cloud to read.
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
vi.mock("@/lib/sync/cloud-blobs", () => ({ readCloudBlobs: async () => null }));
vi.mock("@/lib/sonification/use-sonification", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/use-sonification")>()),
  useToolSonification: () => () => undefined,
}));
vi.mock("@/lib/sonification/emit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/emit")>()),
  emit: () => undefined,
  emitRtEvent: () => undefined,
}));
// Offline: no live rooms.
vi.mock("@/lib/realtime/supabase-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/realtime/supabase-client")>()),
  isRealtimeAvailable: () => false,
  getSupabaseClient: () => null,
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

import { BugTriageClient } from "@/app/(tools)/bug-triage/bug-triage-client";
import { CapacityPlannerClient } from "@/app/(tools)/capacity-planner/capacity-planner-client";
import { DependencyMapClient } from "@/app/(tools)/dependency-map/dependency-map-client";
import { ImpedimentsClient } from "@/app/(tools)/impediments/impediments-client";
import { RiskRegisterClient } from "@/app/(tools)/risk-register/risk-register-client";
import { TechDebtClient } from "@/app/(tools)/tech-debt/tech-debt-client";
import { TestSessionsClient } from "@/app/(tools)/test-sessions/test-sessions-client";
import { SprintGoalClient } from "@/app/(tools)/sprint-goal/sprint-goal-client";
import { StandupClient } from "@/app/(tools)/standup/standup-client";
import { ScrumOfScrumsClient } from "@/app/(tools)/scrum-of-scrums/scrum-of-scrums-client";
import { RetroClient } from "@/app/(tools)/retro/retro-client";
import { ParkingLotClient } from "@/app/(tools)/parking-lot/parking-lot-client";
import { MeetingAuditClient } from "@/app/(tools)/meeting-audit/meeting-audit-client";
import { NotesToActionsClient } from "@/app/(tools)/notes-to-actions/notes-to-actions-client";
import { KanbanClient } from "@/app/(tools)/kanban/kanban-client";
import { DoraScorecardClient } from "@/app/(tools)/dora-scorecard/dora-scorecard-client";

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

/** A sample an older build saved as the example (example rows were stored then). */
const seedDora = () =>
  useWorkspaceStore.setState({
    doraScorecards: [
      {
        id: DORA_DOC_ID,
        samples: [
          {
            id: "example-q2",
            quarter: "2026-Q2",
            deployFreqPerWeek: 2,
            leadTimeHours: 48,
            changeFailRate: 0.08,
            mttrHours: 3,
          },
        ],
      },
    ],
  });

const CASES: ExampleCase[] = [
  { tool: "Bug Triage", page: () => <BugTriageClient /> },
  { tool: "Capacity Planner", page: () => <CapacityPlannerClient /> },
  { tool: "Dependency Map", page: () => <DependencyMapClient /> },
  { tool: "Impediments", page: () => <ImpedimentsClient /> },
  { tool: "Risk Register", page: () => <RiskRegisterClient /> },
  { tool: "Tech Debt", page: () => <TechDebtClient /> },
  { tool: "Test Sessions", page: () => <TestSessionsClient /> },
  { tool: "Sprint Goal", page: () => <SprintGoalClient /> },
  { tool: "Standup", page: () => <StandupClient /> },
  { tool: "Scrum of Scrums", page: () => <ScrumOfScrumsClient /> },
  { tool: "Retro Board", page: () => <RetroClient /> },
  { tool: "Parking Lot", page: () => <ParkingLotClient /> },
  { tool: "Meeting Audit", page: () => <MeetingAuditClient /> },
  { tool: "Notes to Actions", page: () => <NotesToActionsClient /> },
  { tool: "Kanban, its Flow board", page: () => <KanbanClient /> },
  {
    tool: "DORA Scorecard, an older build's saved example",
    page: () => <DoraScorecardClient />,
    shownAtStart: true,
    before: seedDora,
  },
];

describe("the next step beside a sprint or delivery tool's saved example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
