/**
 * Early typing, the AI tools: the census half of early-typing-hydration.test.tsx.
 *
 * The AI tools' log and spec forms.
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
import AgenticWorkflowPage from "@/app/(tools)/agentic-workflow/page";
import AiFeatureSpecPage from "@/app/(tools)/ai-feature-spec/page";
import AiRedTeamPage from "@/app/(tools)/ai-red-team/page";
import HallucinationLogPage from "@/app/(tools)/hallucination-log/page";
import HitlQualityPage from "@/app/(tools)/hitl-quality/page";
import LlmEvalTrackerPage from "@/app/(tools)/llm-eval-tracker/page";
import ModelCardPage from "@/app/(tools)/model-card/page";
import ModelComparisonPage from "@/app/(tools)/model-comparison/page";
import ModelMigrationPage from "@/app/(tools)/model-migration/page";
import PromptRegistryPage from "@/app/(tools)/prompt-registry/page";
import RlhfLogPage from "@/app/(tools)/rlhf-log/page";
import TokenCostTrackerPage from "@/app/(tools)/token-cost-tracker/page";
import VectorStoreInventoryPage from "@/app/(tools)/vector-store-inventory/page";

/** [tool, its page]. */
const TOOLS: [string, ComponentType][] = [
  ["agentic-workflow", AgenticWorkflowPage],
  ["ai-feature-spec", AiFeatureSpecPage],
  ["ai-red-team", AiRedTeamPage],
  ["hallucination-log", HallucinationLogPage],
  ["hitl-quality", HitlQualityPage],
  ["llm-eval-tracker", LlmEvalTrackerPage],
  ["model-card", ModelCardPage],
  ["model-comparison", ModelComparisonPage],
  ["model-migration", ModelMigrationPage],
  ["prompt-registry", PromptRegistryPage],
  ["rlhf-log", RlhfLogPage],
  ["token-cost-tracker", TokenCostTrackerPage],
  ["vector-store-inventory", VectorStoreInventoryPage],
];

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing: the AI tools", () => {
  it.each(TOOLS)(
    "%s: its form takes no typing before hydration, and all of it after",
    async (_tool, Tool) => {
      await expectReadyOnlyAfterHydration(page(Tool));
    },
    30_000
  );
});
