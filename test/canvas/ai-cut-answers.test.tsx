/**
 * The board's AI helpers act on a finished answer. One that was cut short
 * stays in the run panel, which says why, and changes nothing on the board.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ answer: { text: "", note: undefined as string | undefined } }));

vi.mock("@/components/shared/ai-run-panel", () => ({
  default: ({ onResult }: { onResult: (r: unknown) => void }) => (
    <button onClick={() => onResult({ ...h.answer, usage: { inputTokens: 1, outputTokens: 1 } })}>
      Finish the run
    </button>
  ),
}));

import { AiCatchupSection } from "@/app/(tools)/canvas/components/ai-catchup-section";
import { AiClusterSummarize } from "@/app/(tools)/canvas/components/ai-cluster-summarize";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

// The panel loads on the first run (next/dynamic): warm it so the wait is short.
beforeAll(async () => {
  await import("@/components/shared/ai-run-panel");
});

const cluster = {
  id: 0,
  objectIds: ["s1"],
  bbox: { x: 0, y: 0, w: 10, h: 10 },
  centerX: 5,
  centerY: 5,
};

const members = [
  { id: "s1", type: "sticky", boardId: "b1", x: 0, y: 0, content: "Reviews take days" },
] as unknown as WhiteboardObject[];

beforeEach(() => {
  window.localStorage.clear();
  h.answer = { text: "Reviews are slow.", note: undefined };
  useLlmStore.setState({
    activeProvider: "openai",
    providers: { openai: { apiKey: "placeholder-not-a-key", model: "test-model" } },
  });
  useWorkspaceStore.setState({
    whiteboardActivityLog: [
      {
        id: "e1",
        boardId: "b1",
        at: Date.now() - 60_000,
        author: "A teammate",
        kind: "added",
        summary: "2 stickies added",
      },
    ],
  });
});
afterEach(() => {
  cleanup();
  useLlmStore.setState({ activeProvider: null, providers: {} });
  useWorkspaceStore.setState({ whiteboardActivityLog: [] });
});

describe("a cut answer on the board", () => {
  it("doesn't put half a cluster summary on the board", async () => {
    const onApply = vi.fn();
    render(
      <AiClusterSummarize cluster={cluster} memberObjects={members} onApplySummary={onApply} />
    );
    fireEvent.click(screen.getByRole("button", { name: /summari[sz]e/i }));
    const finish = await screen.findByText("Finish the run");
    h.answer = { text: "Reviews are", note: "The answer stopped early." };
    fireEvent.click(finish);
    expect(onApply).not.toHaveBeenCalled();
    h.answer = { text: "Reviews are slow.", note: undefined };
    fireEvent.click(finish);
    expect(onApply).toHaveBeenCalledWith(cluster, "Reviews are slow.");
  });

  it("keeps the events new until a whole summary covered them", async () => {
    render(<AiCatchupSection boardId="b1" />);
    expect(screen.getByText(/since your last visit/)).toHaveTextContent("1 event since");
    fireEvent.click(screen.getByRole("button", { name: "Catch me up" }));
    const finish = await screen.findByText("Finish the run");
    h.answer = { text: "Two stickies", note: "The answer stopped early." };
    fireEvent.click(finish);
    expect(screen.getByText(/since your last visit/)).toBeInTheDocument();
    h.answer = { text: "Two stickies were added.", note: undefined };
    fireEvent.click(finish);
    expect(screen.getByText(/No new activity since your last catch-up/)).toBeInTheDocument();
  });

  it("leaves a finished catch-up on screen until it is dismissed", async () => {
    render(<AiCatchupSection boardId="b1" />);
    fireEvent.click(screen.getByRole("button", { name: "Catch me up" }));
    const panel = await screen.findByText("Finish the run");
    fireEvent.click(panel);
    expect(screen.getByText(/No new activity since your last catch-up/)).toBeInTheDocument();
    // The same panel, with the summary it holds: not a fresh one.
    expect(screen.getByText("Finish the run")).toBe(panel);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Finish the run")).toBeNull();
  });

  it("an event that comes in while the summary is written or read is still new", async () => {
    const arrives = (id: string) =>
      act(() =>
        useWorkspaceStore.setState((s) => ({
          whiteboardActivityLog: [
            ...(s.whiteboardActivityLog ?? []),
            { ...s.whiteboardActivityLog![0], id, at: Date.now() - 1000 },
          ],
        }))
      );
    render(<AiCatchupSection boardId="b1" />);
    fireEvent.click(screen.getByRole("button", { name: "Catch me up" }));
    const panel = await screen.findByText("Finish the run");
    arrives("e2");
    fireEvent.click(panel);
    expect(screen.getByText(/since your last visit/)).toHaveTextContent("1 event since");
    arrives("e3");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.getByText(/since your last visit/)).toHaveTextContent("2 events since");
  });
});
