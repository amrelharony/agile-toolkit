import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Audit V3 T085: the first tile was labelled "Live" but counts every flag
 * not retired, Off ones included (its hint splits them into on and off).
 * It is now labelled "Not retired", and the no-owner note, the by-age
 * chart, the AI prompt and the agent's summary say the same.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

import { FeatureFlagTrackerClient } from "@/app/(tools)/feature-flag-tracker/feature-flag-tracker-client";
import { ageBuckets, ageChartText } from "@/app/(tools)/feature-flag-tracker/analysis";
import { generateFeatureFlagPrompts } from "@/lib/ai-prompts/feature-flag-tracker";
import { flagSummary } from "@/lib/flags/model";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/feature-flag-tracker";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { FeatureFlag } from "@/lib/stores/workspace-types";

const flag = (id: string, status: FeatureFlag["status"], extra: Partial<FeatureFlag> = {}) =>
  ({
    id,
    name: id,
    status,
    createdAt: "2026-09-01",
    environment: "prod",
    purpose: "kill_switch",
    ...extra,
  }) as FeatureFlag;

beforeEach(() => {
  useWorkspaceStore.setState({
    featureFlags: [
      flag("on-1", "on"),
      flag("off-1", "off"),
      flag("gone", "retired", { retiredAt: "2026-10-01" }),
    ],
  });
});

describe("Feature Flag Tracker: the tile of flags not retired (T085)", () => {
  it("says what it counts: on and off flags, not retired ones", () => {
    render(
      <TooltipProvider>
        <FeatureFlagTrackerClient />
      </TooltipProvider>
    );
    expect(screen.queryByText("Live")).toBeNull();
    const label = screen.getByText("Not retired");
    const tile = label.parentElement!.parentElement!;
    expect(tile).toHaveTextContent("2");
    expect(tile).toHaveTextContent("1 on · 1 off");
  });

  it("calls on and off flags not retired, not live, wherever the tile's count shows", () => {
    render(
      <TooltipProvider>
        <FeatureFlagTrackerClient />
      </TooltipProvider>
    );
    expect(
      screen.getByText(
        "2 flags not retired have no owner. Somebody has to remove them: pick an owner with Edit."
      )
    ).toBeInTheDocument();
    expect(screen.getAllByText("Flags not retired, by age").length).toBeGreaterThan(0);
    expect(screen.queryByText("Live flags by age")).toBeNull();

    const TODAY = "2026-12-22";
    const flags = useWorkspaceStore.getState().featureFlags ?? [];
    const age = ageChartText(ageBuckets(flags, TODAY), flags, TODAY);
    expect(age.summary).toMatch(/^2 flags not retired; /);
    expect(age.table.columns[1]).toBe("Flags not retired");

    const prompts = generateFeatureFlagPrompts({
      flags,
      today: TODAY,
      summary: flagSummary(flags, TODAY),
    })
      .map((p) => p.prompt)
      .join("\n");
    expect(prompts).toContain("2 flag(s) not retired (1 on, 1 off)");
    expect(prompts).toContain("2 of them have no owner.");
    expect(prompts).toContain("Flags not retired, by purpose:");
    expect(prompts).not.toMatch(/live flag/i);

    expect(registry.get("tool.feature_flag_tracker.list_state")!.description).toContain(
      "live (not retired: on + off)"
    );
  });
});
