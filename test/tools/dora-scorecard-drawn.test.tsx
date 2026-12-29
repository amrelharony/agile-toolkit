import type { ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DoraSample } from "@/lib/stores/workspace-types";

/** What the DORA Scorecard draws from its numbers: a tooth on the key for each band earned. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/app/(tools)/dora-scorecard/charts", () => ({ MetricTrendChart: () => null }));

import { BandKey, teethOf } from "@/app/(tools)/dora-scorecard/band-key";
import { DoraScorecardClient } from "@/app/(tools)/dora-scorecard/dora-scorecard-client";
import { DORA_DOC_ID } from "@/lib/dora/samples";

const sample = (quarter: string, over: Partial<DoraSample> = {}): DoraSample => ({
  id: quarter,
  quarter,
  deployFreqPerWeek: 8, // Elite
  leadTimeHours: 60, // High
  changeFailRate: 0.4, // Low
  mttrHours: null, // not measured
  ...over,
});
const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <DoraScorecardClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const teeth = (root: ParentNode) =>
  Array.from(root.querySelectorAll<SVGElement>("svg[data-teeth]"), (key) => key.dataset.teeth);

beforeEach(() => {
  useWorkspaceStore.setState({
    doraScorecards: [
      { id: DORA_DOC_ID, samples: [sample("2026-Q2"), sample("2026-Q1", { leadTimeHours: 300 })] },
    ],
  });
});

describe("the key", () => {
  it.each([
    ["Low", 1],
    ["Medium", 2],
    ["High", 3],
    ["Elite", 4],
    [null, 0],
  ] as const)("fills the teeth %s has earned: %i", (band, count) => {
    expect(teethOf(band)).toBe(count);
    const { container } = render(<BandKey band={band} metric="leadTimeHours" />);
    expect(container.querySelectorAll("[data-filled]")).toHaveLength(count);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the scorecard's keys", () => {
  it("shows the latest quarter's four, a number not measured as an outline", () => {
    renderPage();
    const latest = screen.getByRole("region", { name: /^2026-Q2/ });
    // The four tiles, then the bands' own keys in the table behind the disclosure.
    expect(teeth(latest)).toEqual(["4", "3", "1", "0", "4", "3", "2", "1"]);
  });

  it("gives each logged quarter its own, and none to a number not measured", () => {
    renderPage();
    const rows = screen.getByRole("list", { name: "Quarters, newest first" });
    const row = (name: string) => within(rows).getByRole("listitem", { name });
    expect(teeth(row("2026-Q2"))).toEqual(["4", "3", "1"]);
    expect(teeth(row("2026-Q1"))).toEqual(["4", "2", "1"]);
  });

  it("rings the range each measured number falls in, one to a column", () => {
    const { container } = renderPage();
    const ringed = Array.from(container.querySelectorAll("td [data-own-band]"), (ring) => {
      const cell = ring.closest("td")!;
      return [cell.cellIndex, cell.closest("tr")!.cells[0].textContent];
    });
    expect(ringed.sort()).toEqual([
      [1, "Elite"],
      [2, "High"],
      [3, "Low"],
    ]);
  });
});
