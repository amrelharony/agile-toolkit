import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { LoopRing, STAGES } from "@/app/(tools)/ooda-loop/loop-art";
import { OodaLoopClient } from "@/app/(tools)/ooda-loop/ooda-loop-client";
import type { OODACycle } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/** The loop's drawing: an arrow is painted once the stage it leaves has words, and says nothing. */

const cycle: OODACycle = {
  id: "o1",
  topic: "Payments outage",
  startedAt: "2026-12-01T09:00:00.000Z",
  observe: "Cards fail",
  orient: "   ",
  decide: "Roll back",
};
const states = (attr: string) =>
  Array.from(document.querySelectorAll(`[${attr}]`)).map((el) => el.getAttribute(attr));

beforeEach(() => useWorkspaceStore.setState({ oodaCycles: [cycle] }));

describe("the OODA loop", () => {
  it("keeps the four stages in order, each box under its own label", () => {
    render(<OodaLoopClient />);
    const boxes = Array.from(document.querySelectorAll("textarea"));
    expect(boxes.map((b) => b.labels?.[0].textContent)).toEqual([
      "Observe",
      "Orient",
      "Decide",
      "Act",
    ]);
    expect(boxes.map((b) => b.placeholder)).toEqual(STAGES.map((s) => s.placeholder));
  });

  it("paints an arrow once its stage has words: blanks are none", () => {
    render(<OodaLoopClient />);
    expect(states("data-arc")).toEqual(["painted", "open", "painted", "open"]);
    expect(states("data-on")).toEqual(["painted", "open", "painted", "open"]);
    act(() => useWorkspaceStore.setState({ oodaCycles: [{ ...cycle, act: "Done" }] }));
    expect(states("data-on")).toEqual(["painted", "open", "painted", "painted"]);
  });

  it("puts a tick in a completed cycle's ring only", () => {
    const written = [true, true, true, true];
    const { container, rerender } = render(<LoopRing written={written} />);
    const drawings = () => container.querySelectorAll("svg").length;
    expect(drawings()).toBe(1);
    rerender(<LoopRing written={written} completed />);
    expect(drawings()).toBe(2);
  });

  it("shows the empty loop until there is a cycle, for the eye alone", () => {
    useWorkspaceStore.setState({ oodaCycles: [] });
    render(<OodaLoopClient />);
    for (const { label } of STAGES)
      expect(screen.getByText(label).closest("[aria-hidden='true']")).not.toBeNull();
    act(() => useWorkspaceStore.setState({ oodaCycles: [cycle] }));
    for (const { label } of STAGES)
      expect(screen.getByText(label).closest("[aria-hidden='true']")).toBeNull();
  });
});
