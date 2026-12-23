/**
 * Early typing, the team tools: the census half of early-typing-hydration.test.tsx.
 *
 * The team tools' forms, and the History page's search.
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
import AsyncStandupPage from "@/app/(tools)/async-standup/page";
import StandupPage from "@/app/(tools)/standup/page";
import DevexSurveyPage from "@/app/(tools)/devex-survey/page";
import IcebreakerPage from "@/app/(tools)/icebreaker/page";
import KudosPage from "@/app/(tools)/kudos/page";
import LiberatingStructuresPage from "@/app/(tools)/liberating-structures/page";
import NpsCsatPage from "@/app/(tools)/nps-csat/page";
import OnboardingTrackerPage from "@/app/(tools)/onboarding-tracker/page";
import OneOnOnePage from "@/app/(tools)/one-on-one/page";
import PlatformMaturityPage from "@/app/(tools)/platform-maturity/page";
import ScrumOfScrumsPage from "@/app/(tools)/scrum-of-scrums/page";
import SmNotebookPage from "@/app/(tools)/sm-notebook/page";
import HistoryPage from "@/app/(meta)/history/page";

/** [tool, its page]. */
const TOOLS: [string, ComponentType][] = [
  ["async-standup", AsyncStandupPage],
  ["standup", StandupPage],
  ["devex-survey", DevexSurveyPage],
  ["icebreaker", IcebreakerPage],
  ["kudos", KudosPage],
  ["liberating-structures", LiberatingStructuresPage],
  ["nps-csat", NpsCsatPage],
  ["onboarding-tracker", OnboardingTrackerPage],
  ["one-on-one", OneOnOnePage],
  ["platform-maturity", PlatformMaturityPage],
  ["scrum-of-scrums", ScrumOfScrumsPage],
  ["sm-notebook", SmNotebookPage],
  ["history", HistoryPage],
];

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing: the team tools", () => {
  it.each(TOOLS)(
    "%s: its form takes no typing before hydration, and all of it after",
    async (_tool, Tool) => {
      await expectReadyOnlyAfterHydration(page(Tool));
    },
    30_000
  );
});
