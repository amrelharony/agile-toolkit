import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";
import { HEALTH_CHECK_DIMENSIONS } from "@/lib/stores/workspace-types";
import { emptyHealthCheck } from "@/lib/health-check/score";
import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Team, coaching and facilitation tools whose example is saved to the workspace, as rows the tool's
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

import { CoachingStudioClient } from "@/app/(tools)/coaching-studio/coaching-studio-client";
import { CommunityOfPracticeClient } from "@/app/(tools)/community-of-practice/community-of-practice-client";
import { ImproveClient } from "@/app/(tools)/improve/improve-client";
import { KickoffClient } from "@/app/(tools)/kickoff/kickoff-client";
import { KnowEachOtherClient } from "@/app/(tools)/know-each-other/know-each-other-client";
import { KudosClient } from "@/app/(tools)/kudos/kudos-client";
import { LiberatingStructuresClient } from "@/app/(tools)/liberating-structures/liberating-structures-client";
import { ManagementKitClient } from "@/app/(tools)/management-kit/management-kit-client";
import { MeddlersClient } from "@/app/(tools)/meddlers/meddlers-client";
import { OpenSpaceClient } from "@/app/(tools)/open-space/open-space-client";
import { QuizClient } from "@/app/(tools)/quiz/quiz-client";
import { ReteamingClient } from "@/app/(tools)/reteaming/reteaming-client";
import { RootCauseClient } from "@/app/(tools)/root-cause/root-cause-client";
import { ScrumGuideClient } from "@/app/(tools)/scrum-guide/scrum-guide-client";
import { SixHatsClient } from "@/app/(tools)/six-hats/six-hats-client";
import { SmGrowthClient } from "@/app/(tools)/sm-growth/sm-growth-client";
import { SmNotebookClient } from "@/app/(tools)/sm-notebook/sm-notebook-client";
import { TeamAssessmentsClient } from "@/app/(tools)/team-assessments/team-assessments-client";
import { TeamTopologiesClient } from "@/app/(tools)/team-topologies/team-topologies-client";
import { TrainingPlannerClient } from "@/app/(tools)/training-planner/training-planner-client";
// The Management Kit's example loads in two steps (its rows, then Merit Money's
// round): both are loaded up front, so Clear example never lands between them.
import "@/app/(tools)/management-kit/example";
import "@/lib/management-kit/merit";
import { HealthCheckClient } from "@/app/(tools)/health-check/health-check-client";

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

/** A check an older build saved as the example, beside the team's own. */
const seedHealth = () => {
  const allGreen = Object.fromEntries(
    HEALTH_CHECK_DIMENSIONS.map((d) => [d, { light: "green", trend: "same" }])
  ) as never;
  useWorkspaceStore.setState({
    healthChecks: [
      {
        ...emptyHealthCheck(),
        history: [
          { id: "example-check-1", sprintName: "Sprint 12", date: "2026-09-06", scores: allGreen },
          { id: "h1", sprintName: "S1", date: "2026-10-01", scores: allGreen },
        ],
      },
    ],
  });
};

const CASES: ExampleCase[] = [
  { tool: "Coaching Studio", page: () => <CoachingStudioClient /> },
  { tool: "Community of Practice", page: () => <CommunityOfPracticeClient /> },
  { tool: "Improve", page: () => <ImproveClient /> },
  { tool: "Kickoff", page: () => <KickoffClient /> },
  { tool: "Know Each Other", page: () => <KnowEachOtherClient /> },
  { tool: "Kudos Wall", page: () => <KudosClient /> },
  { tool: "Liberating Structures", page: () => <LiberatingStructuresClient /> },
  { tool: "Management Kit", page: () => <ManagementKitClient /> },
  { tool: "Team Structure Game", page: () => <MeddlersClient /> },
  { tool: "Open Space", page: () => <OpenSpaceClient /> },
  { tool: "Quiz", page: () => <QuizClient />, tab: "My quizzes" },
  { tool: "Reteaming", page: () => <ReteamingClient /> },
  { tool: "Root Cause", page: () => <RootCauseClient /> },
  {
    tool: "Scrum Guide & Patterns",
    page: () => <ScrumGuideClient reader={null} />,
    tab: "Patterns",
  },
  { tool: "Six Thinking Hats", page: () => <SixHatsClient /> },
  { tool: "SM Growth", page: () => <SmGrowthClient /> },
  { tool: "Scrum Master Notebook", page: () => <SmNotebookClient /> },
  { tool: "Team Assessments", page: () => <TeamAssessmentsClient /> },
  { tool: "Team Topologies", page: () => <TeamTopologiesClient /> },
  { tool: "Training Planner", page: () => <TrainingPlannerClient /> },
  {
    tool: "Squad Health Check, an older build's saved example",
    page: () => <HealthCheckClient />,
    shownAtStart: true,
    before: seedHealth,
  },
];

describe("the next step beside a team or coaching tool's saved example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
