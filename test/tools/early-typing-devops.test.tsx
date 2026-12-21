/**
 * Early typing, the engineering and quality tools: the census half of early-typing-hydration.test.tsx.
 *
 * The engineering, operations and quality tools' forms.
 *
 * Each of these forms is in the server HTML, so it shows before the scripts
 * arrive; text typed into it then was wiped by the first render after
 * hydration (the sign-in check settling, the saved workspace loading). Now
 * the form sits in a ReadyFieldset: no field takes typing in the server
 * HTML, and every field does once the page has hydrated, with no hydration
 * error. Cases that type and keep the text are in early-typing-survival.
 */
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { ComponentType, ReactNode } from "react";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    info: () => {},
    warning: () => {},
    message: () => {},
    dismiss: () => {},
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return null;
    },
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/x",
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => {
  const { useAuthDouble } = await import("./early-typing-auth");
  return {
    ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
    useAuth: useAuthDouble,
    useAuthOptional: useAuthDouble,
  };
});
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import {
  expectReadyOnlyAfterHydration,
  page,
  resetWorld,
  unmountAll,
} from "./early-typing-harness";
import A11yTrackerPage from "@/app/(tools)/a11y-tracker/page";
import CodeReviewMetricsPage from "@/app/(tools)/code-review-metrics/page";
import ControlMapPage from "@/app/(tools)/control-map/page";
import DependencyMapPage from "@/app/(tools)/dependency-map/page";
import FlakyTestsPage from "@/app/(tools)/flaky-tests/page";
import IncidentCommanderPage from "@/app/(tools)/incident-commander/page";
import OncallRosterPage from "@/app/(tools)/oncall-roster/page";
import PostMortemPage from "@/app/(tools)/post-mortem/page";
import QualityCostPage from "@/app/(tools)/quality-cost/page";
import RfcTrackerPage from "@/app/(tools)/rfc-tracker/page";
import RunbookScorerPage from "@/app/(tools)/runbook-scorer/page";
import SloBuilderPage from "@/app/(tools)/slo-builder/page";
import SpacePulsePage from "@/app/(tools)/space-pulse/page";
import TestPyramidPage from "@/app/(tools)/test-pyramid/page";
import ThreatModelPage from "@/app/(tools)/threat-model/page";
import VulnBurndownPage from "@/app/(tools)/vuln-burndown/page";

/** [tool, its page]. */
const TOOLS: [string, ComponentType][] = [
  ["a11y-tracker", A11yTrackerPage],
  ["code-review-metrics", CodeReviewMetricsPage],
  ["control-map", ControlMapPage],
  ["dependency-map", DependencyMapPage],
  ["flaky-tests", FlakyTestsPage],
  ["incident-commander", IncidentCommanderPage],
  ["oncall-roster", OncallRosterPage],
  ["post-mortem", PostMortemPage],
  ["quality-cost", QualityCostPage],
  ["rfc-tracker", RfcTrackerPage],
  ["runbook-scorer", RunbookScorerPage],
  ["slo-builder", SloBuilderPage],
  ["space-pulse", SpacePulsePage],
  ["test-pyramid", TestPyramidPage],
  ["threat-model", ThreatModelPage],
  ["vuln-burndown", VulnBurndownPage],
];

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing: the engineering and quality tools", () => {
  it.each(TOOLS)(
    "%s: its form takes no typing before hydration, and all of it after",
    async (_tool, Tool) => {
      await expectReadyOnlyAfterHydration(page(Tool));
    },
    30_000
  );
});
