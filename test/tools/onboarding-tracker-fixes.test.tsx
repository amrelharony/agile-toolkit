import { describe, it, expect, vi, beforeEach } from "vitest";
import { render as rtlRender, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

// The page's icon buttons show tooltips, which need the app's provider.
const render = (ui: ReactElement) => rtlRender(<TooltipProvider>{ui}</TooltipProvider>);

/**
 * Onboarding Tracker:
 *   - "due soon" is the last fifth of a milestone's own step, and no reason
 *     for a check-in (it replaced "at risk", from half of the target on, which
 *     somebody exactly on plan had on 83 of their first 90 days);
 *   - overdue milestones are counted apart from the due-soon ones;
 *   - "Active onboardees" leaves out people who finished every milestone.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
// Recharts' ResponsiveContainer needs it; jsdom doesn't ship one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { OnboardingTrackerClient } from "@/app/(tools)/onboarding-tracker/onboarding-tracker-client";

function localISO(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const start = localISO(10); // Day 10
const done = localISO(5);

beforeEach(() => {
  localStorage.setItem(
    "agile-toolkit:onboarding-tracker",
    JSON.stringify([
      {
        id: "p-ana",
        name: "Ana",
        startDate: start,
        milestones: [
          { id: "a1", name: "First commit", targetDays: 3 }, // overdue (10 > 3)
          { id: "a2", name: "First merge", targetDays: 10 }, // due soon (last fifth of 7 to 10)
          { id: "a3", name: "First production deploy", targetDays: 30 }, // on track
          { id: "a4", name: "First PR", targetDays: 7, completedAt: done },
        ],
      },
      {
        id: "p-ben",
        name: "Ben",
        startDate: start,
        milestones: [
          { id: "b1", name: "First commit", targetDays: 3, completedAt: done },
          { id: "b2", name: "First PR", targetDays: 7, completedAt: done },
        ],
      },
    ])
  );
});

/** Text of the compact StatCard whose label is `label`. */
const card = (label: string) => screen.getByText(label).parentElement!.parentElement!.textContent;

describe("Onboarding Tracker risk and activity counts", () => {
  it("counts overdue and due-soon milestones separately", () => {
    render(<OnboardingTrackerClient />);
    expect(card("Overdue / due-soon milestones")).toContain("1 / 1");
    expect(card("Overdue / due-soon milestones")).toContain(
      "past its target day / in the last fifth of its time"
    );
  });

  it("asks for a check-in about the overdue one only, and counts both in the sentence", () => {
    render(<OnboardingTrackerClient />);
    const text = document.body.textContent ?? "";
    expect(text).toContain(
      "1 milestone is overdue: past the target day without completion. Consider a check-in."
    );
    expect(text).toContain("Ana has 1 milestone overdue; 1 more milestone is due soon.");
    expect(text).not.toMatch(/at.risk/i);
  });

  it("marks each milestone with the same status the counts use", () => {
    render(<OnboardingTrackerClient />);
    expect(screen.getAllByText("overdue")).toHaveLength(1);
    expect(screen.getAllByText("due soon")).toHaveLength(1);
  });

  it("leaves people who finished every milestone out of Active onboardees", () => {
    render(<OnboardingTrackerClient />);
    const active = card("Active onboardees");
    expect(active).toMatch(/^Active onboardees1/);
    expect(active).toContain("1 finished");
  });
});
