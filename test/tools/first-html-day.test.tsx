/**
 * The first HTML of these pages is built once, on the day the site goes
 * live, and opened on many later days. React keeps the text and the `max`
 * it finds there while hydrating, so a day written into it stayed: the date
 * picker offered no day after the last release.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

import { hydrate, nameOf, page, resetWorld, serverPaint, unmountAll } from "./early-typing-harness";
import A11yTrackerPage from "@/app/(tools)/a11y-tracker/page";
import BuyAFeaturePage from "@/app/(tools)/buy-a-feature/page";
import CodeReviewMetricsPage from "@/app/(tools)/code-review-metrics/page";
import DesignSprintPage from "@/app/(tools)/design-sprint/page";
import DevexSurveyPage from "@/app/(tools)/devex-survey/page";
import FlakyTestsPage from "@/app/(tools)/flaky-tests/page";
import HundredDollarTestPage from "@/app/(tools)/hundred-dollar-test/page";
import NpsCsatPage from "@/app/(tools)/nps-csat/page";
import OnboardingTrackerPage from "@/app/(tools)/onboarding-tracker/page";
import OncallRosterPage from "@/app/(tools)/oncall-roster/page";
import OneOnOnePage from "@/app/(tools)/one-on-one/page";
import PostMortemPage from "@/app/(tools)/post-mortem/page";
import RefinementPage from "@/app/(tools)/refinement/page";
import ReleasePlannerPage from "@/app/(tools)/release-planner/page";
import ScrumOfScrumsPage from "@/app/(tools)/scrum-of-scrums/page";
import SmNotebookPage from "@/app/(tools)/sm-notebook/page";
import TokenCostTrackerPage from "@/app/(tools)/token-cost-tracker/page";
import VulnBurndownPage from "@/app/(tools)/vuln-burndown/page";

const BUILT = new Date(2026, 11, 24, 10, 0);
const OPENED = new Date(2026, 11, 27, 10, 0);

beforeEach(() => {
  resetWorld();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  unmountAll();
  vi.useRealTimers();
});

const dateBoxes = (c: HTMLElement) =>
  Array.from(
    c.querySelectorAll<HTMLInputElement>('input[type="date"], input[type="datetime-local"]')
  );

describe("a page built on 24 December and opened on the 27th", () => {
  it.each<[string, ComponentType]>([
    ["a11y-tracker", A11yTrackerPage],
    ["buy-a-feature", BuyAFeaturePage],
    ["code-review-metrics", CodeReviewMetricsPage],
    ["design-sprint", DesignSprintPage],
    ["flaky-tests", FlakyTestsPage],
    ["hundred-dollar-test", HundredDollarTestPage],
    ["nps-csat", NpsCsatPage],
    ["refinement", RefinementPage],
    ["sm-notebook", SmNotebookPage],
    ["vuln-burndown", VulnBurndownPage],
  ])("%s: hydrates without a mismatch, and its date boxes take the 27th", async (_tool, Tool) => {
    vi.setSystemTime(BUILT);
    const ui = page(Tool);
    const container = serverPaint(ui);
    expect(container.innerHTML).not.toMatch(/2026-12-24|24 Dec/);
    expect(container.querySelector('[aria-invalid="true"], [role="alert"]:not(:empty)')).toBeNull();

    vi.setSystemTime(OPENED);
    expect(await hydrate(container, ui)).toEqual([]);
    const boxes = dateBoxes(container);
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      const { max, value } = box;
      if (max) expect(max.slice(0, 10), `${nameOf(box)} max`).toBe("2026-12-27");
      if (value) expect(value, `${nameOf(box)} value`).toBe("2026-12-27");
      expect(box, nameOf(box)).not.toHaveAttribute("aria-invalid", "true");
    }
    expect(container.innerHTML).not.toMatch(/2026-12-24|24 Dec/);
  });

  // These say the day in a box's value alone, which React does correct.
  it.each<[string, ComponentType]>([
    ["devex-survey", DevexSurveyPage],
    ["onboarding-tracker", OnboardingTrackerPage],
    ["oncall-roster", OncallRosterPage],
    ["one-on-one", OneOnOnePage],
    ["post-mortem", PostMortemPage],
    ["release-planner", ReleasePlannerPage],
    ["scrum-of-scrums", ScrumOfScrumsPage],
    ["token-cost-tracker", TokenCostTrackerPage],
  ])("%s: its date boxes start on the 27th", async (_tool, Tool) => {
    vi.setSystemTime(BUILT);
    const ui = page(Tool);
    const container = serverPaint(ui);
    vi.setSystemTime(OPENED);
    expect(await hydrate(container, ui)).toEqual([]);
    const boxes = dateBoxes(container).filter((box) => box.value);
    expect(boxes.length).toBeGreaterThan(0);
    for (const { value } of boxes) expect(value).toBe("2026-12-27");
  });
});
