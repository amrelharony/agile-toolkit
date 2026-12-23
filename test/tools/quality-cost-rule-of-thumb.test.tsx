import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { generateQualityCostPrompts } from "@/lib/ai-prompts/quality-cost";
import { getGuide } from "@/lib/tools/guides";

/**
 * Audit V3 T070: the cost sums were right, but the info panel said mature
 * organisations "typically run ~70/30" and that external failures are
 * "usually 4-10×" internal ones, and the AI prompt quoted the 70/30, all
 * as fact with no source. The panel keeps the credited 1-10-100 rule and
 * calls both it and the page's 30% line rules of thumb; the 4-10× and the
 * 70/30 are gone from the panel, the prompt and the guide.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/quality-cost/charts", () => ({
  CostDistributionChart: () => null,
  FailureShareChart: () => null,
}));

import { QualityCostClient } from "@/app/(tools)/quality-cost/quality-cost-client";

describe("Cost of Quality: rules of thumb read as such (T070)", () => {
  it("in the info panel", () => {
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <QualityCostClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    const panel = screen.getByText(/COQ framework:/).closest("[role]") ?? document.body;
    const text = panel.textContent ?? "";
    expect(text).not.toMatch(/70\/30|4-10×|Mature orgs/);
    expect(text).toContain("usually credited to Labovitz and Chang");
    expect(text).toContain(
      "A common rule of thumb, not a measured benchmark, keeps failure under about 30% of quality spend; this page flags a quarter above that."
    );
  });

  it("in the AI prompt and the guide", async () => {
    const prompts = generateQualityCostPrompts({
      periods: [
        {
          id: "p1",
          period: "2026-Q1",
          costs: {
            prevention: 1000,
            detection: 1000,
            internalFailure: 2000,
            externalFailure: 1000,
          },
        },
      ],
    });
    const text = prompts.map((p) => p.prompt).join("\n");
    expect(text).not.toMatch(/70\/30|Mature orgs/);
    expect(text).toContain(
      "(A common rule of thumb, not a benchmark: failure under about 30% of quality spend.)"
    );
    const guide = await getGuide("quality-cost");
    expect(JSON.stringify(guide)).not.toMatch(/70\/30/);
  });
});
