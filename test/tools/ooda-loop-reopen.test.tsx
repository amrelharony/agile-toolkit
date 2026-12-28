import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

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
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

const cycle = (patch: Partial<OODACycle> = {}): OODACycle => ({
  id: "o1",
  topic: "Competitor price cut",
  startedAt: new Date(2026, 11, 1, 9).toISOString(),
  ...patch,
});

const stored = () => (useWorkspaceStore.getState().oodaCycles ?? []).find((c) => c.id === "o1");

beforeEach(() => {
  h.logs = [];
  toastSpy.mockReset();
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

/**
 * On a phone a completed cycle's start time, "Completed <date>" badge,
 * Reopen and trash need about 400 px on a touch screen (two 44 px targets
 * among them), and the card leaves about 265 px at 375 px wide. The cluster
 * was `shrink-0` with no wrap, so it ran past the card's edge. jsdom has no
 * layout, so these pin the classes that keep it inside the card (as
 * test/ui/section-card-wrap.test.tsx does for SectionCard's actions).
 */
describe("OODA Loop: a cycle's header stays inside its card on a phone", () => {
  const completed = () =>
    useWorkspaceStore.setState({
      oodaCycles: [cycle({ completedAt: "2026-12-05T12:00:00.000Z" })],
    });
  /** The start time's parent: the cluster beside the topic. */
  const cluster = () => screen.getByText("2026-12-01 09:00").parentElement!;

  it("caps the completed cycle's cluster at the card's width and lets it wrap", () => {
    completed();
    render(<OodaLoopClient />);
    const row = cluster();
    // `shrink-0` with a max-content width ran past the card; `max-w-full`
    // caps it (a capped flex item still sizes to its content otherwise).
    expect(row).toHaveClass("flex", "flex-wrap", "max-w-full", "min-w-0");
    expect(row).toContainElement(screen.getByText("Completed Dec 5, 2026"));
    expect(row.parentElement).toHaveClass("flex-wrap");
  });

  it("wraps Reopen and the trash as one unit, so the trash never sits alone", () => {
    completed();
    render(<OodaLoopClient />);
    const reopen = screen.getByRole("button", { name: "Reopen cycle: Competitor price cut" });
    const trash = screen.getByRole("button", { name: "Remove cycle: Competitor price cut" });
    const buttons = reopen.parentElement!;
    expect(trash.parentElement).toBe(buttons);
    expect(buttons.parentElement).toBe(cluster());
    expect(buttons).not.toHaveClass("flex-wrap");
    // The badge wraps on its own, apart from the buttons.
    expect(screen.getByText("Completed Dec 5, 2026").parentElement).toBe(cluster());
  });

  it("keeps an open cycle's tick and trash together in the same wrapping cluster", () => {
    render(<OodaLoopClient />);
    const tick = screen.getByRole("button", {
      name: "Mark cycle complete: Competitor price cut",
    });
    const trash = screen.getByRole("button", { name: "Remove cycle: Competitor price cut" });
    expect(trash.parentElement).toBe(tick.parentElement);
    expect(tick.parentElement!.parentElement).toBe(cluster());
    expect(cluster()).toHaveClass("flex-wrap", "max-w-full");
  });
});

describe("OODA Loop: a cycle's start is in the reader's own time", () => {
  it("matches the day on its Completed badge, east and west of UTC", async () => {
    const start = (at: string) => {
      useWorkspaceStore.setState({ oodaCycles: [cycle({ startedAt: at, completedAt: at })] });
      return render(<OodaLoopClient />);
    };
    await inZone("Africa/Cairo", () => {
      const { unmount } = start(CAIRO_NEW_YEAR);
      expect(screen.getByText("2027-01-01 00:30")).toBeInTheDocument();
      expect(screen.getByText("Completed Jan 1, 2027")).toBeInTheDocument();
      unmount();
    });
    await inZone("America/New_York", () => {
      start(NEW_YORK_EVENING);
      expect(screen.getByText("2026-12-24 20:30")).toBeInTheDocument();
      expect(screen.getByText("Completed Dec 24, 2026")).toBeInTheDocument();
    });
  });

  it("shows a start Amr saved as a plain day without inventing a time", async () => {
    await inZone("Africa/Cairo", () => {
      useWorkspaceStore.setState({ oodaCycles: [cycle({ startedAt: "2026-12-25" })] });
      render(<OodaLoopClient />);
      expect(screen.getByText("2026-12-25")).toBeInTheDocument();
    });
  });

  it("shows no start for a cycle that has none", () => {
    useWorkspaceStore.setState({
      oodaCycles: [cycle({ startedAt: undefined as unknown as string })],
    });
    render(<OodaLoopClient />);
    expect(screen.getByText("Competitor price cut")).toBeInTheDocument();
    expect(screen.queryByText(/NaN|Invalid/)).toBeNull();
  });
});

describe("OODA Loop: a blank start, and a delete", () => {
  it("asks for the topic instead of doing nothing", () => {
    render(<OodaLoopClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(useWorkspaceStore.getState().oodaCycles).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Name the topic or situation.");
    const topic = screen.getByLabelText("Topic / situation");
    expect(topic).toHaveFocus();
    expect(topic).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(topic, { target: { value: "Outage" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Undo puts a deleted cycle back with its stages, in its place", async () => {
    useWorkspaceStore.setState({
      oodaCycles: [
        cycle({ observe: "They cut list price 20%" }),
        cycle({ id: "o2", topic: "Second" }),
      ],
    });
    render(<OodaLoopClient />);
    const ids = () => (useWorkspaceStore.getState().oodaCycles ?? []).map((c) => c.id);
    fireEvent.click(screen.getByRole("button", { name: "Remove cycle: Competitor price cut" }));
    expect(ids()).toEqual(["o2"]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove cycle: Second" })).toHaveFocus()
    );
    const opts = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    act(() => opts.action.onClick());
    expect(ids()).toEqual(["o1", "o2"]);
    expect(stored()?.observe).toBe("They cut list price 20%");
  });

  it("keeps the words being typed in a stage when another device fills the same one", () => {
    render(<OodaLoopClient />);
    const observe = screen.getByLabelText("Observe");
    act(() => observe.focus());
    fireEvent.change(observe, { target: { value: "Our own notes" } });
    act(() =>
      useWorkspaceStore.setState({ oodaCycles: [cycle({ observe: "Theirs", act: "Match it" })] })
    );
    expect(observe).toHaveValue("Our own notes");
    // A stage nobody is typing in shows theirs.
    expect(screen.getByLabelText("Act")).toHaveValue("Match it");
    act(() => observe.blur());
    expect(stored()).toMatchObject({ observe: "Our own notes", act: "Match it" });
  });
});

describe("OODA Loop: Enter starts the cycle", () => {
  it("as Start does, but not on the Enter that ends a composed word", () => {
    useWorkspaceStore.setState({ oodaCycles: [] });
    render(<OodaLoopClient />);
    const topic = screen.getByLabelText("Topic / situation");
    fireEvent.change(topic, { target: { value: "انقطاع الخدمة" } });
    fireEvent.keyDown(topic, { key: "Enter", isComposing: true });
    expect(useWorkspaceStore.getState().oodaCycles).toEqual([]);
    fireEvent.keyDown(topic, { key: "Enter" });
    expect(useWorkspaceStore.getState().oodaCycles).toMatchObject([{ topic: "انقطاع الخدمة" }]);
    expect(topic).toHaveValue("");
    fireEvent.keyDown(topic, { key: "Enter" });
    expect(screen.getByText("Name the topic or situation.")).toBeInTheDocument();
  });
});
