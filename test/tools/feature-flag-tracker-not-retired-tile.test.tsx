import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Audit V3 T085: the first tile was labelled "Live" but counts every flag
 * not retired, Off ones included (its hint splits them into on and off).
 * It is now labelled "Not retired".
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
});
