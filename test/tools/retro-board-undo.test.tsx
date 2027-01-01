import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { HistoryLogger } from "@/lib/history/use-history-logger";
import { retroFormats } from "@/lib/constants/retro-formats";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";

/**
 * Retro board: deleting a card offers Undo (its grouped cards come back
 * with it), a deleted card gives its votes back, and a confirmed Clear Board
 * can be undone too.
 */

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
  },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motionProps = new Set(["initial", "animate", "exit", "transition", "layout"]);
  const strip = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key)));
  const Div = React.forwardRef<HTMLDivElement, Record<string, unknown>>((props, ref) =>
    React.createElement("div", { ...strip(props), ref })
  );
  Div.displayName = "MotionDiv";
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
    motion: new Proxy({}, { get: () => Div }),
  };
});

import { Board } from "@/app/(tools)/retro/components/board";

const logger: HistoryLogger = { log: () => {}, toolRunId: "test-run" };
const format = retroFormats[0]; // Start / Stop / Continue

function card(id: string, columnKey: string, overrides: Partial<RetroCard> = {}): RetroCard {
  return {
    id,
    columnKey,
    text: `Card ${id}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...overrides,
  };
}

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  return {
    format,
    phase: "write",
    cards: [card("a", "start"), card("b", "start", { groupedWith: "a" }), card("c", "stop")],
    userVotes: 0,
    timerSeconds: 300,
    timerRunning: false,
    discussingIndex: 0,
    ...overrides,
  };
}

// The board as the harness last rendered it.
let latest: BoardState;
/** Group a card under another, as another edit of the board would. */
let groupUnder: (id: string, parent: string) => void;
/** Any other edit of the board. */
let update: (change: (prev: BoardState) => BoardState) => void;

function Harness({ initial }: { initial: BoardState }) {
  const [state, setState] = useState(initial);
  latest = state;
  update = (change) => setState(change);
  groupUnder = (id, parent) =>
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, groupedWith: parent } : c)),
    }));
  return (
    <Board
      state={state}
      onUpdate={(updater) => setState((prev) => updater(prev))}
      onReset={() => {}}
      logger={logger}
    />
  );
}

beforeEach(() => {
  undo.last = null;
});

describe("Retro card delete", () => {
  it("removes the card and its group, and Undo brings both back grouped", () => {
    const initial = makeBoard();
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Delete card" })[0]);

    // "Card a" also showed as b's group in b's "Group with" picker.
    expect(screen.queryAllByText("Card a")).toHaveLength(0);
    expect(screen.queryAllByText("Card b")).toHaveLength(0);
    expect(latest.cards.map((c) => c.id)).toEqual(["c"]);
    expect(undo.last!.label).toBe("Deleted “Card a”");

    act(() => undo.last!.revert());
    // Back in place, with b still grouped under a.
    expect(latest.cards).toEqual(initial.cards);
    expect(screen.getAllByRole("button", { name: "Delete card" })).toHaveLength(3);
  });
});

describe("the votes on a deleted card", () => {
  const voteOn = (text: string, times: number) => {
    for (let i = 0; i < times; i++) {
      // The card's box: its text and its vote button.
      let box = screen.getByText(text).parentElement!;
      while (!within(box).queryByRole("button", { name: /vote for this card/ })) {
        box = box.parentElement!;
      }
      fireEvent.click(within(box).getByRole("button", { name: /vote for this card/ }));
    }
  };
  const go = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const cards = [card("a", "start"), card("b", "stop"), card("c", "continue")];

  it("restores only votes that have not been spent since the delete", () => {
    render(<Harness initial={makeBoard({ phase: "vote", cards })} />);
    voteOn("Card a", 2);
    voteOn("Card b", 1);
    expect(screen.getByText("0 votes remaining")).toBeInTheDocument();
    go(/Previous phase/);
    fireEvent.click(screen.getAllByRole("button", { name: "Delete card" })[0]);
    go(/Next Phase/);
    // Card b's vote is still spent; the two on Card a came back.
    expect(screen.getByText("2 votes remaining")).toBeInTheDocument();
    voteOn("Card c", 1);
    expect(latest.cards.map((c) => [c.id, c.votes])).toEqual([
      ["b", 1],
      ["c", 1],
    ]);
    act(() => undo.last!.revert());
    expect(latest.cards.map((c) => [c.id, c.votes])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 1],
    ]);
    expect(latest.userVotes).toBe(3);
    // Mine to take back, as before the delete.
    expect(screen.getAllByRole("button", { name: "Take my vote back" })).toHaveLength(3);
  });

  it("keeps a re-spent round within three, including the private take-back controls", () => {
    render(<Harness initial={makeBoard({ phase: "vote", cards, votesBy: { Sam: 0 } })} />);
    voteOn("Card a", 3);
    go(/Previous phase/);
    goDelete();
    go(/Next Phase/);
    voteOn("Card b", 3);
    act(() => undo.last!.revert());
    expect(latest.cards.map((c) => c.votes)).toEqual([0, 3, 0]);
    expect(latest.userVotes).toBe(3);
    fireEvent.click(screen.getByRole("radio", { name: "Sam · 3 left" }));
    voteOn("Card a", 1);
    fireEvent.click(screen.getByRole("radio", { name: "Me (single voter)" }));
    expect(screen.getAllByRole("button", { name: "Take my vote back" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Take my vote back" }));
    expect(latest.cards.map((c) => c.votes)).toEqual([1, 2, 0]);
  });

  function goDelete() {
    fireEvent.click(screen.getAllByRole("button", { name: "Delete card" })[0]);
  }

  it("explains a counts-only tie after reload, supports Cancel and can restart the round", () => {
    const voted = [card("a", "start", { votes: 3 }), card("b", "stop", { votes: 3 })];
    render(<Harness initial={makeBoard({ cards: voted, votesBy: { Sami: 3, Nora: 3 } })} />);
    goDelete();
    const dialog = screen.getByRole("dialog", { name: "Delete and restart voting?" });
    expect(dialog).toHaveTextContent("keeps totals only");
    fireEvent.click(within(dialog).getByRole("button", { name: /Cancel/ }));
    expect(latest.cards).toEqual(voted);
    goDelete();
    go(/Delete and reset votes/);
    expect(latest.votesBy).toEqual({ Sami: 0, Nora: 0 });
    expect(latest.cards.map((c) => c.votes)).toEqual([0]);
    act(() => undo.last!.revert());
    expect(latest.cards).toEqual(voted);
    expect(latest.votesBy).toEqual({ Sami: 3, Nora: 3 });
  });

  it.each(["discuss", "actions"] as const)("shows only read-only counts in %s", (phase) => {
    render(<Harness initial={makeBoard({ phase, cards: [card("a", "start", { votes: 2 })] })} />);
    expect(screen.queryByRole("button", { name: /vote for this card/ })).toBeNull();
    expect(screen.getByText("2 votes")).toBeInTheDocument();
  });

  it("go back to the person who gave them, those on a card grouped under it too", () => {
    render(
      <Harness initial={makeBoard({ phase: "vote", cards, votesBy: { Mona: 0, Omar: 0 } })} />
    );
    const as = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
    as("Mona · 3 left");
    voteOn("Card a", 1);
    voteOn("Card b", 2);
    as("Omar · 3 left");
    voteOn("Card b", 1);
    voteOn("Card c", 1);
    go(/Previous phase/);
    act(() => groupUnder("b", "a"));
    fireEvent.click(screen.getAllByRole("button", { name: "Delete card" })[0]);
    expect(latest.cards.map((c) => c.id)).toEqual(["c"]);
    expect(latest.votesBy).toEqual({ Mona: 0, Omar: 1 });
    act(() => undo.last!.revert());
    expect(latest.votesBy).toEqual({ Mona: 3, Omar: 2 });
  });

  it("come back after a reload too, when nobody else voted", () => {
    // Cast on an earlier visit: the board has counts only.
    const voted = [card("a", "start", { votes: 2 }), card("b", "stop", { votes: 1 })];
    render(<Harness initial={makeBoard({ cards: voted, userVotes: 3 })} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Delete card" })[0]);
    expect(latest.userVotes).toBe(1);
    act(() => undo.last!.revert());
    expect(latest.userVotes).toBe(3);
  });
});

describe("Retro Clear Board undo", () => {
  it("restores the cards, votes and phase", () => {
    const initial = makeBoard({ phase: "vote", userVotes: 2 });
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: /Clear Board/ }));
    const dialog = screen.getByRole("dialog", { name: "Clear all cards?" });
    expect(dialog).toHaveTextContent(/3 cards/);
    expect(dialog).not.toHaveTextContent(/can't be undone/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear board" }));

    expect(screen.queryByText("Card a")).toBeNull();
    expect(undo.last!.label).toBe("Cleared 3 cards");

    act(() => undo.last!.revert());
    expect(latest.cards).toEqual(initial.cards);
    expect(latest).toMatchObject({ phase: "vote", userVotes: 2 });
    expect(screen.getByText("1 vote remaining")).toBeInTheDocument();
  });

  it("adds the votes given since the clear to the ones it brings back", () => {
    const initial = makeBoard({ phase: "vote", userVotes: 2 });
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: /Clear Board/ }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Clear board" })
    );
    act(() =>
      update((b) => ({
        ...b,
        cards: [{ ...initial.cards[0], id: "new", text: "Since", votes: 1 }],
        userVotes: 1,
      }))
    );
    act(() => undo.last!.revert());
    expect(latest.cards.map((c) => c.id)).toEqual([...initial.cards.map((c) => c.id), "new"]);
    expect(latest.userVotes).toBe(3);
  });
});
