/**
 * Early typing, the planning and product tools: the census half of early-typing-hydration.test.tsx.
 *
 * The planning, prioritisation and product tools' forms.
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
import BuyAFeaturePage from "@/app/(tools)/buy-a-feature/page";
import DesignSprintPage from "@/app/(tools)/design-sprint/page";
import EpicRoadmapPage from "@/app/(tools)/epic-roadmap/page";
import EstimationGuidePage from "@/app/(tools)/estimation-guide/page";
import HundredDollarTestPage from "@/app/(tools)/hundred-dollar-test/page";
import JtbdMapperPage from "@/app/(tools)/jtbd-mapper/page";
import KanoModelPage from "@/app/(tools)/kano-model/page";
import PiPlanningPage from "@/app/(tools)/pi-planning/page";
import PolarityMapPage from "@/app/(tools)/polarity-map/page";
import PremortemPage from "@/app/(tools)/premortem/page";
import PrioritizerPage from "@/app/(tools)/prioritizer/page";
import RefinementPage from "@/app/(tools)/refinement/page";
import ReleasePlannerPage from "@/app/(tools)/release-planner/page";
import RiskiestAssumptionPage from "@/app/(tools)/riskiest-assumption/page";
import SprintGoalPage from "@/app/(tools)/sprint-goal/page";
import StakeholderMapPage from "@/app/(tools)/stakeholder-map/page";
import ValueEffortMatrixPage from "@/app/(tools)/value-effort-matrix/page";
import WalkingSkeletonPage from "@/app/(tools)/walking-skeleton/page";

/** [tool, its page]. */
const TOOLS: [string, ComponentType][] = [
  ["buy-a-feature", BuyAFeaturePage],
  ["design-sprint", DesignSprintPage],
  ["epic-roadmap", EpicRoadmapPage],
  ["estimation-guide", EstimationGuidePage],
  ["hundred-dollar-test", HundredDollarTestPage],
  ["jtbd-mapper", JtbdMapperPage],
  ["kano-model", KanoModelPage],
  ["pi-planning", PiPlanningPage],
  ["polarity-map", PolarityMapPage],
  ["premortem", PremortemPage],
  ["prioritizer", PrioritizerPage],
  ["refinement", RefinementPage],
  ["release-planner", ReleasePlannerPage],
  ["riskiest-assumption", RiskiestAssumptionPage],
  ["sprint-goal", SprintGoalPage],
  ["stakeholder-map", StakeholderMapPage],
  ["value-effort-matrix", ValueEffortMatrixPage],
  ["walking-skeleton", WalkingSkeletonPage],
];

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing: the planning and product tools", () => {
  it.each(TOOLS)(
    "%s: its form takes no typing before hydration, and all of it after",
    async (_tool, Tool) => {
      await expectReadyOnlyAfterHydration(page(Tool));
    },
    30_000
  );
});
