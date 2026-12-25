import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SM_AUDIT_ITEMS } from "@/lib/sm-growth/audit";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Scrum Master Growth, with the real answer form: the 32 statements of a
 * check, the lines of an audit and a step being written are still there
 * after a look at another tab, and only the open tab shows.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/sm-growth",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { SmGrowthClient } from "@/app/(tools)/sm-growth/sm-growth-client";

const LOADED = { timeout: 5000 };
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));
/** What is picked in the group at `at` of the open tab. */
const picked = (at: number) =>
  within(screen.getAllByRole("radiogroup")[at])
    .getAllByRole("radio")
    .findIndex((r) => r.getAttribute("aria-checked") === "true");
const pick = (at: number, option: number) =>
  fireEvent.click(within(screen.getAllByRole("radiogroup")[at]).getAllByRole("radio")[option]);

beforeAll(async () => {
  await import("@/components/assessments/run-panel");
  await import("@/lib/assessments/instruments/sm-competency");
});

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  window.history.replaceState(null, "", "/sm-growth");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    assessmentRounds: [],
    smAudits: [],
    smGrowthSteps: [],
    retroBoards: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Scrum Master Growth: a look at another tab", () => {
  it("keeps the check's answers, the audit's lines and a step being written", async () => {
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <SmGrowthClient />
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
    await screen.findAllByRole("radiogroup", {}, LOADED);
    pick(0, 3);
    pick(1, 1);

    openTab("Scrum audit");
    // The check is out of sight: the first group is the audit's first line.
    const first = await screen.findByRole("radiogroup", { name: SM_AUDIT_ITEMS[0].text }, LOADED);
    expect(screen.getAllByRole("radiogroup")[0]).toBe(first);
    pick(0, 2);

    openTab("Growth plan");
    fireEvent.change(await screen.findByRole("textbox", { name: /^Step/ }, LOADED), {
      target: { value: "Ask before I answer" },
    });
    expect(screen.queryByRole("radiogroup")).toBeNull();

    openTab("My check");
    expect(picked(0)).toBe(3);
    expect(picked(1)).toBe(1);
    expect(picked(2)).toBe(-1);

    openTab("Scrum audit");
    expect(picked(0)).toBe(2);

    openTab("Growth plan");
    expect(screen.getByRole("textbox", { name: /^Step/ })).toHaveValue("Ask before I answer");
  });
});
