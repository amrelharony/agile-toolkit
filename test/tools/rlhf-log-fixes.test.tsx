import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RlhfPair } from "@/lib/stores/workspace-types";

/**
 * RLHF Log:
 * - The Pairs list shows the latest 30 and now says so.
 * - Audit E03/T097: the winner started (and reset) at "A wins", so an
 *   untouched pair, even with identical responses, was logged as an A win.
 *   The winner now starts unchosen and Log pair asks for it.
 */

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
  useHistoryLogger: () => ({ log: () => {} }),
}));

beforeAll(() => {
  // Radix Select calls these; jsdom doesn't implement them.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";

const pair = (i: number): RlhfPair => ({
  id: `p${i}`,
  prompt: `Prompt ${i}`,
  responseA: "A",
  responseB: "B",
  winner: i % 2 === 0 ? "A" : "B",
  loggedAt: new Date(Date.UTC(2026, 8, 1, 0, i)).toISOString(),
});

const stored = () => useWorkspaceStore.getState().rlhfPairs ?? [];
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const winnerTrigger = () => screen.getByRole("combobox", { name: "Winner" });
const logPair = () => fireEvent.click(screen.getByRole("button", { name: "Log pair" }));

function chooseWinner(name: string) {
  fireEvent.pointerDown(winnerTrigger(), { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name }));
}

function fillPair(responseA: string, responseB: string) {
  type("Prompt", "Which reply is better?");
  type("Response A", responseA);
  type("Response B", responseB);
}

beforeEach(() => {
  useWorkspaceStore.setState({ rlhfPairs: [] });
});

describe("RLHF Log: truncated Pairs list", () => {
  it("says it shows the latest 30 of N", () => {
    useWorkspaceStore.setState({ rlhfPairs: Array.from({ length: 35 }, (_, i) => pair(i)) });
    render(<RlhfLogClient />);
    expect(screen.getByText(/Showing the latest 30 of 35 pairs/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Remove pair" })).toHaveLength(30);
    // The newest pair is listed, the oldest isn't.
    expect(screen.getByText("Prompt: Prompt 34")).toBeInTheDocument();
    expect(screen.queryByText("Prompt: Prompt 0")).not.toBeInTheDocument();
  });

  it("says nothing when every pair fits", () => {
    useWorkspaceStore.setState({ rlhfPairs: Array.from({ length: 30 }, (_, i) => pair(i)) });
    render(<RlhfLogClient />);
    expect(screen.queryByText(/Showing the latest/)).not.toBeInTheDocument();
  });
});

describe("RLHF Log: no winner nobody chose (E03/T097)", () => {
  it("an untouched winner logs nothing and asks for one", () => {
    render(<RlhfLogClient />);
    fillPair("same", "same");
    logPair();
    expect(stored()).toEqual([]);
    expect(winnerTrigger()).toHaveTextContent("Choose the winner");
    expect(screen.getByText("A and B are the same text; Tie fits.")).toBeInTheDocument();
    expect(screen.getByText("Choose the winner.")).toBeInTheDocument();
    expect(winnerTrigger()).toHaveAttribute("aria-invalid", "true");
    expect(winnerTrigger()).toHaveFocus();
  });

  it("logs the winner the reviewer picked, then starts the next pair unchosen", () => {
    render(<RlhfLogClient />);
    fillPair("same", "same");
    chooseWinner("Tie");
    logPair();
    expect(stored().map((p) => p.winner)).toEqual(["tie"]);
    expect(screen.queryByText("Choose the winner.")).not.toBeInTheDocument();
    expect(winnerTrigger()).toHaveTextContent("Choose the winner");

    fillPair("Short answer", "Longer, sourced answer");
    chooseWinner("B wins");
    logPair();
    expect(
      stored()
        .map((p) => p.winner)
        .sort()
    ).toEqual(["B", "tie"]);
  });
});
