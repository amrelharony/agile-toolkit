import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";

import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Product, discovery and prioritization tools whose example is saved to the workspace, as rows the tool's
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
vi.mock("@/app/(tools)/cost-of-delay/charts", noCharts);
vi.mock("@/app/(tools)/hypothesis-tracker/charts", noCharts);
vi.mock("@/app/(tools)/nps-csat/charts", noCharts);
vi.mock("@/app/(tools)/okrs/charts", noCharts);
vi.mock("@/app/(tools)/rice-scoring/charts", noCharts);
vi.mock("@/app/(tools)/weighted-decision/charts", noCharts);
vi.mock("@/app/(tools)/wsjf/charts", noCharts);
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

import { AbCalculatorClient } from "@/app/(tools)/ab-calculator/ab-calculator-client";
import { CynefinClient } from "@/app/(tools)/cynefin/cynefin-client";
import { DecisionLogClient } from "@/app/(tools)/decision-log/decision-log-client";
import { DesignSprintClient } from "@/app/(tools)/design-sprint/design-sprint-client";
import { EbmDashboardClient } from "@/app/(tools)/ebm-dashboard/ebm-dashboard-client";
import { EisenhowerClient } from "@/app/(tools)/eisenhower/eisenhower-client";
import { EpicRoadmapClient } from "@/app/(tools)/epic-roadmap/epic-roadmap-client";
import { ExampleMappingClient } from "@/app/(tools)/example-mapping/example-mapping-client";
import { HillChartClient } from "@/app/(tools)/hill-chart/hill-chart-client";
import { HypothesisTrackerClient } from "@/app/(tools)/hypothesis-tracker/hypothesis-tracker-client";
import { ImpactMapClient } from "@/app/(tools)/impact-map/impact-map-client";
import { JtbdMapperClient } from "@/app/(tools)/jtbd-mapper/jtbd-mapper-client";
import { KanoModelClient } from "@/app/(tools)/kano-model/kano-model-client";
import { NpsCsatClient } from "@/app/(tools)/nps-csat/nps-csat-client";
import { OkrsClient } from "@/app/(tools)/okrs/okrs-client";
import { OpportunityTreeClient } from "@/app/(tools)/opportunity-tree/opportunity-tree-client";
import { PersonaLibraryClient } from "@/app/(tools)/persona-library/persona-library-client";
import { PrioritizerClient } from "@/app/(tools)/prioritizer/prioritizer-client";
import { ProductCanvasClient } from "@/app/(tools)/product-canvas/product-canvas-client";
import { ProductMetricsClient } from "@/app/(tools)/product-metrics/product-metrics-client";
import { RiskiestAssumptionClient } from "@/app/(tools)/riskiest-assumption/riskiest-assumption-client";
import { StoryMapperClient } from "@/app/(tools)/story-mapper/story-mapper-client";
import { StrategyTreeClient } from "@/app/(tools)/strategy-tree/strategy-tree-client";
import { UserInterviewsClient } from "@/app/(tools)/user-interviews/user-interviews-client";
import { ValueEffortMatrixClient } from "@/app/(tools)/value-effort-matrix/value-effort-matrix-client";
import { WeightedDecisionClient } from "@/app/(tools)/weighted-decision/weighted-decision-client";
import { RiceScoringClient } from "@/app/(tools)/rice-scoring/rice-scoring-client";
import { IceScoreClient } from "@/app/(tools)/ice-score/ice-score-client";
import { WsjfClient } from "@/app/(tools)/wsjf/wsjf-client";
import { MoscowClient } from "@/app/(tools)/moscow/moscow-client";
import { CostOfDelayClient } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";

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
  { tool: "A/B Calculator", page: () => <AbCalculatorClient /> },
  { tool: "Cynefin", page: () => <CynefinClient /> },
  { tool: "Decision Log", page: () => <DecisionLogClient /> },
  { tool: "Design Sprint", page: () => <DesignSprintClient /> },
  { tool: "EBM Dashboard", page: () => <EbmDashboardClient /> },
  { tool: "Eisenhower Matrix", page: () => <EisenhowerClient /> },
  { tool: "Epic Roadmap", page: () => <EpicRoadmapClient /> },
  { tool: "Example Mapping", page: () => <ExampleMappingClient /> },
  { tool: "Hill Chart", page: () => <HillChartClient /> },
  { tool: "Hypothesis Tracker", page: () => <HypothesisTrackerClient /> },
  { tool: "Impact Map", page: () => <ImpactMapClient /> },
  { tool: "Job Story Mapper", page: () => <JtbdMapperClient /> },
  { tool: "Kano Model", page: () => <KanoModelClient /> },
  { tool: "NPS / CSAT", page: () => <NpsCsatClient /> },
  { tool: "OKR Tracker", page: () => <OkrsClient /> },
  { tool: "Opportunity Solution Tree", page: () => <OpportunityTreeClient /> },
  { tool: "Persona Library", page: () => <PersonaLibraryClient /> },
  { tool: "Backlog Prioritizer", page: () => <PrioritizerClient /> },
  { tool: "Product Canvas", page: () => <ProductCanvasClient /> },
  { tool: "Product Metrics", page: () => <ProductMetricsClient /> },
  { tool: "Riskiest Assumption", page: () => <RiskiestAssumptionClient /> },
  {
    tool: "User Story Mapper, its first-visit example",
    page: () => <StoryMapperClient />,
    shownAtStart: true,
  },
  { tool: "Strategy Tree", page: () => <StrategyTreeClient /> },
  { tool: "User Interview Log", page: () => <UserInterviewsClient /> },
  { tool: "Value vs Effort", page: () => <ValueEffortMatrixClient /> },
  { tool: "Weighted Decision", page: () => <WeightedDecisionClient /> },
  { tool: "RICE", page: () => <RiceScoringClient /> },
  { tool: "ICE", page: () => <IceScoreClient /> },
  { tool: "WSJF", page: () => <WsjfClient /> },
  { tool: "MoSCoW", page: () => <MoscowClient /> },
  { tool: "Cost of Delay", page: () => <CostOfDelayClient /> },
];

describe("the next step beside a product or discovery tool's saved example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
