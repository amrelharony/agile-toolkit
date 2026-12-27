import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { HistoryLogger } from "@/lib/history/use-history-logger";
import { retroFormats } from "@/lib/constants/retro-formats";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";
import type { RetroBoard } from "@/lib/stores/workspace-types";

/**
 * Retro: a press that takes its own button away (the last vote, taking it
 * back, a deleted or grouped card, the last phase, a format picked, New
 * Retro, a Lean Coffee topic started or finished) dropped keyboard focus on
 * the page's body. It goes to the nearest thing that stays.
 */

vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => a.apply(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test-run" }),
}));

import { TooltipProvider } from "@/components/ui/tooltip";
import { Board } from "@/app/(tools)/retro/components/board";
import { LeanCoffeeRunner } from "@/app/(tools)/retro/components/lean-coffee-runner";
import { focusGroupedCard } from "@/app/(tools)/retro/focus";
import { RetroClient } from "@/app/(tools)/retro/retro-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const logger: HistoryLogger = { log: () => {}, toolRunId: "test-run" };

const card = (id: string, over: Partial<RetroCard> = {}): RetroCard => ({
  id,
  columnKey: "start",
  text: `Card ${id}`,
  votes: 0,
  groupedWith: null,
  isActionItem: false,
  assignee: "",
  discussing: false,
  ...over,
});

const makeBoard = (over: Partial<BoardState> = {}): BoardState => ({
  format: retroFormats[0],
  phase: "write",
  cards: [card("a"), card("b"), card("c")],
  userVotes: 0,
  timerSeconds: 300,
  timerRunning: false,
  discussingIndex: 0,
  ...over,
});

function Harness({ initial, lean = false }: { initial: BoardState; lean?: boolean }) {
  const [state, setState] = useState(initial);
  const onUpdate = (updater: (prev: BoardState) => BoardState) => setState((p) => updater(p));
  return (
    <TooltipProvider>
      {lean ? (
        <LeanCoffeeRunner
          state={state}
          shownCards={state.cards}
          onUpdate={onUpdate}
          timeUp={false}
          thumbs={null}
          log={() => {}}
        />
      ) : (
        <Board state={state} onUpdate={onUpdate} onReset={() => {}} logger={logger} />
      )}
    </TooltipProvider>
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** Press as the keyboard does: focus first. */
function press(el: HTMLElement) {
  el.focus();
  fireEvent.click(el);
}
/** The Delete button of the card with this text. */
const deleteOf = (text: string) => {
  const el = button(text).closest<HTMLElement>("[data-card-id]")!;
  return within(el).getByRole("button", { name: "Delete card" });
};

beforeEach(() => {
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ teamMembers: [], retroBoards: [], sprints: [] });
});

describe("Retro keeps keyboard focus", () => {
  it("goes to the next card's Delete, the one before, then the column's Add", async () => {
    render(<Harness initial={makeBoard()} />);
    press(deleteOf("Card b"));
    await waitFor(() => expect(deleteOf("Card c")).toHaveFocus());
    press(deleteOf("Card c"));
    await waitFor(() => expect(deleteOf("Card a")).toHaveFocus());
    press(deleteOf("Card a"));
    await waitFor(() => expect(button("Add card to Start")).toHaveFocus());
  });

  it("doesn't go to a card that leaves with the one it is grouped under", async () => {
    const cards = [card("a"), card("b"), card("b2", { groupedWith: "b" }), card("c")];
    render(<Harness initial={makeBoard({ cards })} />);
    press(deleteOf("Card b"));
    await waitFor(() => expect(deleteOf("Card c")).toHaveFocus());
  });

  it("stays on the group select of a card that moved under another", async () => {
    const cards = [card("a"), card("b", { groupedWith: "a" })];
    render(<Harness initial={makeBoard({ cards })} />);
    focusGroupedCard("b", "a");
    const grouped = screen.getByText("Card b").closest<HTMLElement>("[data-card-id]")!;
    await waitFor(() => expect(within(grouped).getByRole("combobox")).toHaveFocus());
  });

  it("goes to taking a vote back after the last vote, and to the heart after that", async () => {
    render(<Harness initial={makeBoard({ phase: "vote", userVotes: 2, cards: [card("a")] })} />);
    expect(screen.getByText("1 vote remaining")).toBeInTheDocument();
    press(button(/vote for this card/));
    await waitFor(() => expect(button("Take my vote back")).toHaveFocus());
    press(button("Take my vote back"));
    await waitFor(() => expect(button(/vote for this card/)).toHaveFocus());
  });

  it("goes to the phase reached when Next Phase or Previous phase leaves", async () => {
    render(<Harness initial={makeBoard({ phase: "discuss" })} />);
    press(button("Next Phase"));
    await waitFor(() => expect(screen.getByText("4. Actions")).toHaveFocus());
    expect(screen.getByText("4. Actions")).toHaveAttribute("aria-current", "step");
    press(button("Previous phase"));
    press(button("Previous phase"));
    expect(button("Previous phase")).toHaveFocus();
    press(button("Previous phase"));
    await waitFor(() => expect(screen.getByText("1. Write")).toHaveFocus());
  });

  it("goes to the new page's heading when a retro starts and when it's put away", async () => {
    render(
      <TooltipProvider>
        <RetroClient />
      </TooltipProvider>
    );
    press(button("Quick Start: Start / Stop / Continue"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: /Start/ })).toHaveFocus()
    );
    press(button("New Retro"));
    await waitFor(() => expect(button("Load an example")).toHaveFocus());
  });

  it("goes to “Carried over”, and to the next past retro's line once one is deleted", async () => {
    const past = (day: string) =>
      ({
        ...makeBoard({ phase: "actions", cards: [card(`act-${day}`, { isActionItem: true })] }),
        id: `retro:${day}`,
        archivedAt: day,
      }) as RetroBoard;
    const [older, newer] = [past("2026-11-01T09:00:00.000Z"), past("2026-12-01T09:00:00.000Z")];
    const current = { ...makeBoard({ cards: [] }), id: "retro:current", previousRetroId: newer.id };
    useWorkspaceStore.setState({ retroBoards: [current as RetroBoard, older, newer] });
    const { unmount } = render(
      <TooltipProvider>
        <RetroClient />
      </TooltipProvider>
    );
    press(button(/^Carry over/));
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Carried over$/));
    unmount();

    useWorkspaceStore.setState({ retroBoards: [older, newer] });
    render(
      <TooltipProvider>
        <RetroClient />
      </TooltipProvider>
    );
    const removes = () =>
      screen.getAllByRole("button", { name: /^Delete the .* retro$/, hidden: true });
    expect(removes()).toHaveLength(2);
    press(removes()[0]);
    await waitFor(() => expect(document.activeElement?.tagName).toBe("SUMMARY"));
    press(removes()[0]);
    await waitFor(() => expect(button("Load an example")).toHaveFocus());
  });

  it("goes to the topic a Lean Coffee press starts, and to the last line after the last", async () => {
    const lean = retroFormats.find((f) => f.id === "lean-coffee")!;
    const cards = [card("t", { text: "Standups", columnKey: "to-discuss", votes: 2 })];
    render(<Harness lean initial={makeBoard({ format: lean, phase: "discuss", cards })} />);
    press(button(/Start the first topic/));
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Now: Standups/));
    press(button("Done with this topic"));
    await waitFor(() =>
      expect(document.activeElement).toHaveTextContent(/^Every topic has been discussed/)
    );
  });
});
