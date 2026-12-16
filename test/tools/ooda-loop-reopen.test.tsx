import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OODACycle } from "@/lib/stores/workspace-types";

/**
 * T115: a cycle (blank stages included) was completed in one click, shown
 * only by the card's colour, and the page had no way back. Completing a
 * blank cycle stays allowed (an abandoned cycle is closed that way, as the
 * agent's complete_cycle documents); a completed cycle now says
 * "Completed <date>" in words and offers Reopen, which keeps the stages.
 */

const h = vi.hoisted(() => ({ logs: [] as { action: string; payload: unknown }[] }));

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
  useHistoryLogger: () => ({
    log: (action: string, payload: unknown) => h.logs.push({ action, payload }),
  }),
}));

import { OodaLoopClient } from "@/app/(tools)/ooda-loop/ooda-loop-client";

const cycle = (patch: Partial<OODACycle> = {}): OODACycle => ({
  id: "o1",
  topic: "Competitor price cut",
  startedAt: "2026-12-01T09:00:00.000Z",
  ...patch,
});

const stored = () => (useWorkspaceStore.getState().oodaCycles ?? []).find((c) => c.id === "o1");

beforeEach(() => {
  h.logs = [];
  useWorkspaceStore.setState({ oodaCycles: [cycle()] });
});

describe("OODA Loop: a completed cycle says so and can be reopened (T115)", () => {
  it("still completes a blank cycle, then says 'Completed' in words and offers Reopen", async () => {
    render(<OodaLoopClient />);
    fireEvent.click(
      screen.getByRole("button", { name: "Mark cycle complete: Competitor price cut" })
    );

    expect(stored()?.completedAt).toEqual(expect.any(String));
    expect(screen.getByText(/^Completed \w{3} \d{1,2}, \d{4}$/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mark cycle complete/ })).toBeNull();
    const reopen = screen.getByRole("button", { name: "Reopen cycle: Competitor price cut" });
    // Focus moves from the tick to the Reopen button that replaces it.
    await waitFor(() => expect(reopen).toHaveFocus());
  });

  it("Reopen clears the completion and keeps the stage texts", () => {
    useWorkspaceStore.setState({
      oodaCycles: [
        cycle({
          observe: "They cut list price 20%",
          orient: "Aimed at our mid-market tier",
          completedAt: "2026-12-05T12:00:00.000Z",
        }),
      ],
    });
    render(<OodaLoopClient />);
    expect(screen.getByText("Completed Dec 5, 2026")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reopen cycle: Competitor price cut" }));

    expect(stored()?.completedAt).toBeUndefined();
    expect(stored()).toMatchObject({
      observe: "They cut list price 20%",
      orient: "Aimed at our mid-market tier",
    });
    expect(screen.queryByText(/^Completed /)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Mark cycle complete: Competitor price cut" })
    ).toBeInTheDocument();
    expect(h.logs.map((l) => l.action)).toContain("cycle_reopened");
  });
});
