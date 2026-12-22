import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { FlakyTest } from "@/lib/stores/workspace-types";
import { FLAKY_BOARD_ID } from "@/lib/quality/flaky";

/**
 * Audit V3 E06: the failure-rate headline pools failures over runs (1 of
 * 10 and 9 of 990 read 1% over 1,000 runs), and lib tests pin which
 * statuses count. Nothing checked it on the page: a status changed there
 * takes a fixed test out of the headline and keeps a quarantined one in.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined }),
}));
vi.mock("@/app/(tools)/flaky-tests/charts", () => ({
  FlakiestTestsChart: () => null,
  WeeklyNewChart: () => null,
  WeeklyControlChart: () => null,
}));

import { FlakyTestsClient } from "@/app/(tools)/flaky-tests/flaky-tests-client";

const test = (id: string, name: string, failures: number, runs: number): FlakyTest => ({
  id,
  name,
  failureRate: failures / runs,
  status: "active",
  firstSeenAt: "2026-12-15",
  failures,
  runs,
});

beforeEach(() => {
  useWorkspaceStore.setState({
    flakyTestBoards: [
      {
        id: FLAKY_BOARD_ID,
        tests: [test("login", "Login", 1, 10), test("checkout", "Checkout", 9, 990)],
      },
    ],
  });
});

const setStatus = (name: string, status: string) =>
  fireEvent.change(screen.getByLabelText(`Status for ${name}`), { target: { value: status } });

describe("Flaky Test Scoreboard: a status change moves the headline (E06)", () => {
  it("takes a fixed test out of the runs and keeps a quarantined one in", async () => {
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <FlakyTestsClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    expect(screen.getByText("Over 1,000 runs")).toBeInTheDocument();
    setStatus("Login", "fixed");
    await waitFor(() => expect(screen.getByText("Over 990 runs")).toBeInTheDocument());
    setStatus("Login", "quarantined");
    await waitFor(() => expect(screen.getByText("Over 1,000 runs")).toBeInTheDocument());
    setStatus("Checkout", "fixed");
    await waitFor(() => expect(screen.getByText("Over 10 runs")).toBeInTheDocument());
  });
});
