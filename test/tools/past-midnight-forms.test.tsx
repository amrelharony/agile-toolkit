/**
 * A form's date box on a page left open past midnight.
 *
 * The page read its day once, or only when something else rendered it, and
 * the form filled its box from that day once: the next morning the box still
 * said yesterday, and the real today was refused as "in the future". Now the
 * box and the latest day it takes move on with the clock, and a day somebody
 * picked stays (hooks/use-today).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    dismiss: () => {},
    error: () => {},
    success: () => {},
    info: () => {},
  }),
}));
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
// Charts and whatever else a page loads late: no form is in them.
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { A11yTrackerClient } from "@/app/(tools)/a11y-tracker/a11y-tracker-client";
import { AdkarClient } from "@/app/(tools)/adkar/adkar-client";
import { CFDClient } from "@/app/(tools)/cumulative-flow/cfd-client";
import { useCFDStore } from "@/app/(tools)/cumulative-flow/use-cfd-store";
import { DecisionLogClient } from "@/app/(tools)/decision-log/decision-log-client";
import { DesignSprintClient } from "@/app/(tools)/design-sprint/design-sprint-client";
import { DevexSurveyClient } from "@/app/(tools)/devex-survey/devex-survey-client";
import { EbmDashboardClient } from "@/app/(tools)/ebm-dashboard/ebm-dashboard-client";
import { FeatureFlagTrackerClient } from "@/app/(tools)/feature-flag-tracker/feature-flag-tracker-client";
import { HypothesisTrackerClient } from "@/app/(tools)/hypothesis-tracker/hypothesis-tracker-client";
import { IceBreakerClient } from "@/app/(tools)/icebreaker/icebreaker-client";
import { useIcebreakerSession } from "@/app/(tools)/icebreaker/store";
import { ImpedimentsClient } from "@/app/(tools)/impediments/impediments-client";
import { MaturityClient } from "@/app/(tools)/maturity/maturity-client";
import { NotesToActionsClient } from "@/app/(tools)/notes-to-actions/notes-to-actions-client";
import { NpsCsatClient } from "@/app/(tools)/nps-csat/nps-csat-client";
import { OncallRosterClient } from "@/app/(tools)/oncall-roster/oncall-roster-client";
import { OneOnOneClient } from "@/app/(tools)/one-on-one/one-on-one-client";
import { OnboardingTrackerClient } from "@/app/(tools)/onboarding-tracker/onboarding-tracker-client";
import { PostMortemClient } from "@/app/(tools)/post-mortem/post-mortem-client";
import { ProductMetricsClient } from "@/app/(tools)/product-metrics/product-metrics-client";
import { RiskRegisterClient } from "@/app/(tools)/risk-register/risk-register-client";
import { ScrumOfScrumsClient } from "@/app/(tools)/scrum-of-scrums/scrum-of-scrums-client";
import { SloBuilderClient } from "@/app/(tools)/slo-builder/slo-builder-client";
import { SmNotebookClient } from "@/app/(tools)/sm-notebook/sm-notebook-client";
import { StandupClient } from "@/app/(tools)/standup/standup-client";
import { TechDebtClient } from "@/app/(tools)/tech-debt/tech-debt-client";
import { TestPyramidClient } from "@/app/(tools)/test-pyramid/test-pyramid-client";
import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";
import { TrainingPlannerClient } from "@/app/(tools)/training-planner/training-planner-client";
import { UserInterviewsClient } from "@/app/(tools)/user-interviews/user-interviews-client";
import { VulnBurndownClient } from "@/app/(tools)/vuln-burndown/vuln-burndown-client";
import { WorkingAgreementClient } from "@/app/(tools)/working-agreement/working-agreement-client";

const LAST_DAY = "2026-12-31";
const NEXT_DAY = "2027-01-01";

const start = useWorkspaceStore.getState();
const METRIC = {
  id: "metric_a",
  name: "Weekly teams",
  role: "north-star",
  direction: "increase",
  readings: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};
const SLO = {
  id: "sloBuilder:current",
  slos: [{ id: "s1", name: "api", sliDescription: "2xx", target: 0.999, windowDays: 30 }],
  burns: [],
};
const AGREEMENT = {
  id: "workingAgreement:current",
  rules: [{ id: "r1", category: "work", text: "Pair on hard things", agreedBy: [] }],
};
const TRAINING = {
  id: "trainingPlan:1",
  title: "Kubernetes basics",
  objectives: [],
  modules: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};
const PYRAMID = {
  id: "testPyramid:current",
  unit: 70,
  integration: 20,
  e2e: 10,
  updatedOn: "2026-12-20",
};

interface Page {
  Tool: ComponentType;
  /** The date box that starts on today. */
  box: RegExp;
  /** The button that opens its form, when it isn't open. */
  opener?: RegExp;
  seed?: Record<string, unknown>;
  /** The box takes no later day than today. */
  capped?: boolean;
}
const PAGES: Record<string, Page> = {
  "a11y-tracker": { Tool: A11yTrackerClient, box: /^Found on/, capped: true },
  adkar: { Tool: AdkarClient, box: /^Start date/, capped: true },
  "cumulative-flow": { Tool: CFDClient, box: /^Date/, capped: true },
  "decision-log": {
    Tool: DecisionLogClient,
    box: /^Raised on/,
    opener: /^New ADR/,
    capped: true,
  },
  "design-sprint": { Tool: DesignSprintClient, box: /^Start date/ },
  "devex-survey": { Tool: DevexSurveyClient, box: /^Date/ },
  "ebm-dashboard": { Tool: EbmDashboardClient, box: /^Day/, capped: true },
  "feature-flag-tracker": { Tool: FeatureFlagTrackerClient, box: /^Created on/, capped: true },
  "hypothesis-tracker": {
    Tool: HypothesisTrackerClient,
    box: /^Raised on/,
    opener: /^New hypothesis/,
    capped: true,
  },
  icebreaker: {
    Tool: IceBreakerClient,
    box: /^Used on/,
    opener: /^Mark as used/,
    capped: true,
  },
  impediments: {
    Tool: ImpedimentsClient,
    box: /^Raised on/,
    opener: /^Log impediment/,
    capped: true,
  },
  maturity: { Tool: MaturityClient, box: /^Taken on/, capped: true },
  "notes-to-actions": { Tool: NotesToActionsClient, box: /^Day/ },
  "nps-csat": { Tool: NpsCsatClient, box: /^Day/, capped: true },
  "oncall-roster, start": { Tool: OncallRosterClient, box: /^Start date/ },
  "oncall-roster, end": { Tool: OncallRosterClient, box: /^End date/ },
  "one-on-one": { Tool: OneOnOneClient, box: /^Date/ },
  "onboarding-tracker": { Tool: OnboardingTrackerClient, box: /^Start date/ },
  "post-mortem": { Tool: PostMortemClient, box: /^Incident date/ },
  "product-metrics": {
    Tool: ProductMetricsClient,
    box: /^Day/,
    opener: /^Reading for/,
    seed: { productMetrics: [METRIC] },
    capped: true,
  },
  "risk-register": {
    Tool: RiskRegisterClient,
    box: /^Raised on/,
    opener: /^New risk/,
    capped: true,
  },
  "scrum-of-scrums, a meeting": { Tool: ScrumOfScrumsClient, box: /^New meeting on/ },
  "scrum-of-scrums, an entry": { Tool: ScrumOfScrumsClient, box: /^Meeting date/ },
  "slo-builder": { Tool: SloBuilderClient, box: /^Date/, seed: { sloBuilders: [SLO] } },
  "sm-notebook": { Tool: SmNotebookClient, box: /^Day/, capped: true },
  standup: { Tool: StandupClient, box: /^Day/ },
  "tech-debt": { Tool: TechDebtClient, box: /^Raised on/, opener: /^New debt/, capped: true },
  "test-pyramid": {
    Tool: TestPyramidClient,
    box: /^Counts as of/,
    seed: { testPyramids: [PYRAMID] },
    capped: true,
  },
  "token-cost-tracker": { Tool: TokenCostTrackerClient, box: /^Date/ },
  "training-planner": {
    Tool: TrainingPlannerClient,
    box: /^Day it ran/,
    opener: /^Log a session/,
    seed: { trainingPlans: [TRAINING] },
    capped: true,
  },
  "user-interviews": {
    Tool: UserInterviewsClient,
    box: /^Interviewed on/,
    opener: /^New interview/,
    capped: true,
  },
  "vuln-burndown": { Tool: VulnBurndownClient, box: /^Found on/, capped: true },
  "working-agreement": {
    Tool: WorkingAgreementClient,
    box: /^Day/,
    seed: { workingAgreements: [AGREEMENT] },
    capped: true,
  },
};

const box = (label: RegExp) =>
  screen
    .getAllByLabelText<HTMLInputElement>(label)
    .find((el) => el.tagName === "INPUT" && el.type === "date")!;

/** The tab slept through the night: no timer ran, then somebody opens it again. */
function wakeOn(y: number, month: number, day: number) {
  vi.setSystemTime(new Date(y, month, day, 9, 2));
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 31, 22, 0));
  localStorage.clear();
  useWorkspaceStore.setState(start, true);
  // The snapshot form shows with this source alone.
  useCFDStore.setState({ source: "typed" });
  // A warm-up picked, which Mark as used dates.
  useIcebreakerSession.setState({ selectedId: "q-1", runningId: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a date box that starts on today", () => {
  it.each(Object.entries(PAGES))("%s: moves on to the new day", async (_name, page) => {
    useWorkspaceStore.setState(page.seed ?? {});
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <page.Tool />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await act(async () => {});
    if (page.opener) fireEvent.click(screen.getAllByRole("button", { name: page.opener })[0]);
    expect(box(page.box)).toHaveValue(LAST_DAY);

    wakeOn(2027, 0, 1);
    expect(box(page.box)).toHaveValue(NEXT_DAY);
    if (page.capped) expect(box(page.box)).toHaveAttribute("max", NEXT_DAY);

    // A day picked by hand stays, however long the page is left open.
    fireEvent.change(box(page.box), { target: { value: "2026-12-28" } });
    fireEvent.blur(box(page.box));
    wakeOn(2027, 0, 2);
    expect(box(page.box)).toHaveValue("2026-12-28");
    if (page.capped) expect(box(page.box)).toHaveAttribute("max", "2027-01-02");
  });
});
