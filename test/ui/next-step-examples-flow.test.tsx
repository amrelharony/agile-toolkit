import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Flow, delivery and quality tools whose example never reaches the
 * workspace (held in the page's state or the tool's own store): their
 * "Next step" card says its step is for the person's own data exactly
 * while the example shows (audit V3 T020's root cause, S10). See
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
vi.mock("@/app/(tools)/cumulative-flow/charts", noCharts);
vi.mock("@/app/(tools)/value-stream/charts", noCharts);
vi.mock("@/app/(tools)/dora-scorecard/charts", noCharts);
vi.mock("@/app/(tools)/feature-flag-tracker/charts", noCharts);
vi.mock("@/app/(tools)/flaky-tests/charts", noCharts);
vi.mock("@/app/(tools)/test-pyramid/charts", noCharts);
vi.mock("@/app/(tools)/quality-cost/charts", noCharts);
vi.mock("@/app/(tools)/code-review-metrics/charts", noCharts);
vi.mock("@/app/(tools)/release-readiness/charts", noCharts);
vi.mock("@/app/(tools)/dod-builder/charts", noCharts);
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

import { CFDClient } from "@/app/(tools)/cumulative-flow/cfd-client";
import { FlowInsightsClient } from "@/app/(tools)/flow-insights/flow-insights-client";
import { ValueStreamClient } from "@/app/(tools)/value-stream/value-stream-client";
import { DoraScorecardClient } from "@/app/(tools)/dora-scorecard/dora-scorecard-client";
import { FeatureFlagTrackerClient } from "@/app/(tools)/feature-flag-tracker/feature-flag-tracker-client";
import { FlakyTestsClient } from "@/app/(tools)/flaky-tests/flaky-tests-client";
import { TestPyramidClient } from "@/app/(tools)/test-pyramid/test-pyramid-client";
import { QualityCostClient } from "@/app/(tools)/quality-cost/quality-cost-client";
import { CodeReviewMetricsClient } from "@/app/(tools)/code-review-metrics/code-review-metrics-client";
import { ReleaseReadinessClient } from "@/app/(tools)/release-readiness/release-readiness-client";
import { DodBuilderClient } from "@/app/(tools)/dod-builder/dod-builder-client";
import { FlowGamesClient } from "@/app/(tools)/flow-games/flow-games-client";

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
});

const CASES: ExampleCase[] = [
  // In the page's state.
  { tool: "Cumulative Flow", page: () => <CFDClient /> },
  { tool: "Value Stream", page: () => <ValueStreamClient /> },
  { tool: "DORA Scorecard", page: () => <DoraScorecardClient /> },
  { tool: "Feature Flag Tracker", page: () => <FeatureFlagTrackerClient /> },
  { tool: "Flaky Tests", page: () => <FlakyTestsClient /> },
  { tool: "Test Pyramid", page: () => <TestPyramidClient /> },
  { tool: "Quality Cost", page: () => <QualityCostClient /> },
  { tool: "Code Review Metrics", page: () => <CodeReviewMetricsClient /> },
  { tool: "Release Readiness", page: () => <ReleaseReadinessClient /> },
  { tool: "Definition of Done", page: () => <DodBuilderClient /> },
  // In the tool below the page.
  { tool: "Flow Insights", page: () => <FlowInsightsClient /> },
  // In the tool's own store.
  { tool: "Flow Games", page: () => <FlowGamesClient /> },
];

describe("the next step beside a flow or quality tool's example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
