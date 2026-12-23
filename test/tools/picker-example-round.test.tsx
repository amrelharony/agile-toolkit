import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 T120: the example lists Ben's spin an hour ago in Recent picks,
 * so the Aurora squad's round has Ben in it already (a first spin can't land
 * on him again), and the example's rows say they are the example.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/picker",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: vi.fn() }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn(), toolRunId: "run" }),
}));
vi.mock("@/components/collab/show-room", () => ({
  ShowRoomHost: () => <button type="button">Show on everyone&apos;s phones</button>,
}));

import { PickerClient } from "@/app/(tools)/picker/picker-client";
import { EXAMPLE_LIST_ID, buildExample } from "@/app/(tools)/picker/example";
import { PICKER_INITIAL } from "@/lib/picker/model";
import { readPicker, usePickerStore } from "@/lib/picker/store";

beforeEach(() => {
  localStorage.clear();
  usePickerStore.setState({ ...PICKER_INITIAL });
  useWorkspaceStore.setState({ teamMembers: [] });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
});

describe("Picker example", () => {
  it("counts Ben's example spin in the squad's round", () => {
    const ex = buildExample(new Date("2026-11-12T10:00:00Z"));
    expect(ex.recent[0]).toMatchObject({ kind: "wheel", result: "Ben" });
    expect(ex.progress).toEqual({
      source: EXAMPLE_LIST_ID,
      drawn: ["ben"],
      removed: [],
      round: 1,
      last: "ben",
    });
  });

  it("loads with Ben already up this round, and marks the example's picks", async () => {
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <PickerClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(readPicker().progress).toMatchObject({ source: EXAMPLE_LIST_ID, drawn: ["ben"] });
    expect(screen.getByText("Round 1: 6 of 7 still to come up.")).toBeInTheDocument();
    expect(screen.getByText("Had a turn: Ben.")).toBeInTheDocument();
    const picks = within(
      screen.getByRole("region", { name: "Recent picks" }) as HTMLElement
    ).getAllByRole("listitem");
    expect(picks).toHaveLength(2);
    for (const row of picks) expect(within(row).getByText("Example")).toBeInTheDocument();

    // Clear example takes the round with the squad.
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(readPicker().progress.source).toBe("team");
    expect(readPicker().parked).toEqual([]);
  });
});
