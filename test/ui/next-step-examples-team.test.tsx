import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Team, people and change tools whose example never reaches the workspace
 * (held in the page's state, or in part in the tool's own store): their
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
vi.mock("@/app/(tools)/adkar/charts", noCharts);
vi.mock("@/app/(tools)/maturity/charts", noCharts);
vi.mock("@/app/(tools)/mood-tracker/charts", noCharts);
vi.mock("@/app/(tools)/onboarding-tracker/charts", noCharts);
vi.mock("@/app/(tools)/working-agreement/charts", noCharts);
vi.mock("@/app/(tools)/health-check/charts", noCharts);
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
vi.mock("@/lib/sonification/emit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/emit")>()),
  emit: () => undefined,
  emitRtEvent: () => undefined,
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

import { AdkarClient } from "@/app/(tools)/adkar/adkar-client";
import { MaturityClient } from "@/app/(tools)/maturity/maturity-client";
import { SkillsMatrixClient } from "@/app/(tools)/skills-matrix/skills-matrix-client";
import { MoodTrackerClient } from "@/app/(tools)/mood-tracker/mood-tracker-client";
import { OnboardingTrackerClient } from "@/app/(tools)/onboarding-tracker/onboarding-tracker-client";
import { OneOnOneClient } from "@/app/(tools)/one-on-one/one-on-one-client";
import { PsychSafetyClient } from "@/app/(tools)/psych-safety/psych-safety-client";
import { RACIClient } from "@/app/(tools)/raci/raci-client";
import { StakeholderMapClient } from "@/app/(tools)/stakeholder-map/stakeholder-map-client";
import { TeamTimeClient } from "@/app/(tools)/team-time/team-time-client";
import { WorkingAgreementClient } from "@/app/(tools)/working-agreement/working-agreement-client";
import { HealthCheckClient } from "@/app/(tools)/health-check/health-check-client";
import { HiringKitClient } from "@/app/(tools)/hiring-kit/hiring-kit-client";
import { FeedbackStudioClient } from "@/app/(tools)/feedback-studio/feedback-studio-client";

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
  { tool: "Mood Tracker", page: () => <MoodTrackerClient /> },
  { tool: "Onboarding Tracker", page: () => <OnboardingTrackerClient /> },
  { tool: "One-on-One", page: () => <OneOnOneClient /> },
  { tool: "Psych Safety", page: () => <PsychSafetyClient /> },
  { tool: "RACI", page: () => <RACIClient /> },
  { tool: "Stakeholder Map", page: () => <StakeholderMapClient /> },
  { tool: "Team Time", page: () => <TeamTimeClient /> },
  { tool: "Working Agreement", page: () => <WorkingAgreementClient /> },
  { tool: "Squad Health Check", page: () => <HealthCheckClient /> },
  // In the tool below the page.
  { tool: "ADKAR", page: () => <AdkarClient /> },
  { tool: "Maturity", page: () => <MaturityClient /> },
  { tool: "Skills Matrix", page: () => <SkillsMatrixClient /> },
  // In the tool's own store, with workspace rows its rule leaves out.
  { tool: "Hiring Kit", page: () => <HiringKitClient /> },
  { tool: "Feedback Studio", page: () => <FeedbackStudioClient /> },
];

describe("the next step beside a team tool's example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
