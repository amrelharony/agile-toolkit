import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { HistoryLogger } from "@/lib/history/use-history-logger";
import { retroFormats } from "@/lib/constants/retro-formats";
import { retroCardCounts } from "@/lib/retro/cards";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";
import { buildExample } from "@/app/(tools)/retro/example";

import "@/lib/actions/tools/retro";

/**
 * The Retro page's header count is the number tool.retro.list_state calls
 * topLevelCards (one helper, lib/retro/cards), so what Amr says is what the
 * reader sees: the cards drawn at the top of a column, a card written
 * without groupedWith among them, a card in a column the format doesn't
 * have left out. "Group with…" on a card that has grouped cards takes them
 * along, so none ends up drawn nowhere.
 */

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
const format = retroFormats.find((f) => f.id === "start-stop-continue")!;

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

function makeBoard(cards: RetroCard[], phase: BoardState["phase"] = "write"): BoardState {
  return {
    format,
    phase,
    cards,
    userVotes: 0,
    timerSeconds: 300,
    timerRunning: false,
    discussingIndex: 0,
  };
}

let latest: BoardState;

function Harness({ initial }: { initial: BoardState }) {
  const [state, setState] = useState(initial);
  latest = state;
  return (
    <Board
      state={state}
      onUpdate={(updater) => setState((prev) => updater(prev))}
      onReset={() => {}}
      logger={logger}
    />
  );
}

/** What list_state says of `board` stored as the current one. */
async function amrReads(board: BoardState) {
  useWorkspaceStore.setState({ retroBoards: [{ ...board, id: "retro:current" }] });
  return (await registry
    .get("tool.retro.list_state")!
    .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
    topLevelCards: number;
    totalCards: number;
  };
}

describe("Retro header count", () => {
  it("says 7 cards on the example, the number list_state gives Amr", async () => {
    const example = buildExample();
    render(<Harness initial={example} />);
    expect(screen.getByText("7 cards")).toBeInTheDocument();
    expect(retroCardCounts(example).topLevel).toBe(7);
    expect(await amrReads(example)).toMatchObject({ topLevelCards: 7, totalCards: 8 });
  });

  it("says 1 card, not 1 cards", () => {
    render(<Harness initial={makeBoard([card("a", "start")])} />);
    expect(screen.getByText("1 card")).toBeInTheDocument();
    expect(screen.queryByText("1 cards")).toBeNull();
  });

  it("draws and counts a card written without groupedWith, and leaves out a column the format lacks", async () => {
    const loose = { ...card("loose", "stop") } as Partial<RetroCard>;
    delete loose.groupedWith;
    const board = makeBoard([card("a", "start"), loose as RetroCard, card("orphan", "kudos")]);
    render(<Harness initial={board} />);
    expect(screen.getByText("Card loose")).toBeInTheDocument();
    expect(screen.queryByText("Card orphan")).toBeNull();
    expect(screen.getByText("2 cards")).toBeInTheDocument();
    expect(await amrReads(board)).toMatchObject({ topLevelCards: 2, totalCards: 3 });
  });

  it("draws a card written without groupedWith as a top-level card, not an indented one", () => {
    const loose = { ...card("loose", "stop") } as Partial<RetroCard>;
    delete loose.groupedWith;
    render(<Harness initial={makeBoard([card("a", "start"), loose as RetroCard], "actions")} />);
    // Counted at the top, so drawn at the top: not indented and faded as a
    // grouped card, and it gets its own action-item toggle in Actions.
    const item = screen.getByText("Card loose").closest(".group");
    expect(item).not.toBeNull();
    expect(item!.className).not.toContain("ml-6");
    expect(screen.getAllByRole("button", { name: "Action item" })).toHaveLength(2);
    expect(screen.getByText("2 cards")).toBeInTheDocument();
  });

  it("counts a card written without votes as 0, so a vote on it stores 1, never NaN", async () => {
    const bare = { ...card("bare", "start") } as Partial<RetroCard>;
    delete bare.groupedWith;
    delete bare.votes;
    render(<Harness initial={makeBoard([bare as RetroCard], "vote")} />);
    const vote = screen.getByRole("button", { name: "0 votes, vote for this card" });
    fireEvent.click(vote);
    expect(latest.cards[0].votes).toBe(1);
    expect(screen.getByRole("button", { name: "1 vote, vote for this card" })).toBeInTheDocument();
    expect(await amrReads(latest)).toMatchObject({ totalVotes: 1 });
  });

  it("gives the Write verdict the header's number", () => {
    // A card written without groupedWith counts in both.
    const loose = { ...card("loose", "stop") } as Partial<RetroCard>;
    delete loose.groupedWith;
    const first = render(<Harness initial={makeBoard([card("a", "start"), loose as RetroCard])} />);
    expect(screen.getByText("2 cards")).toBeInTheDocument();
    expect(screen.getByText("2 cards in 2 columns.")).toBeInTheDocument();
    first.unmount();

    // A card in a column the format doesn't have is drawn nowhere, so neither counts it.
    render(
      <Harness
        initial={makeBoard([
          card("a", "start"),
          card("b", "start"),
          card("c", "stop"),
          card("orphan", "kudos"),
        ])}
      />
    );
    expect(screen.getByText("3 cards")).toBeInTheDocument();
    expect(screen.getByText("3 cards in 2 columns.")).toBeInTheDocument();
  });
});

describe("Retro Group with…", () => {
  // jsdom has no pointer capture or scrolling, which the picker's menu uses.
  const methods = [
    "setPointerCapture",
    "releasePointerCapture",
    "hasPointerCapture",
    "scrollIntoView",
  ] as const;
  beforeAll(() => {
    for (const name of methods) {
      Object.defineProperty(Element.prototype, name, {
        configurable: true,
        value: name === "hasPointerCapture" ? () => false : () => {},
      });
    }
  });
  afterAll(() => {
    for (const name of methods) Reflect.deleteProperty(Element.prototype, name);
  });

  it("takes a card's grouped cards along, so every card stays drawn", () => {
    render(
      <Harness
        initial={makeBoard([
          card("a", "start"),
          card("b", "start", { groupedWith: "a" }),
          card("c", "start"),
        ])}
      />
    );
    expect(screen.getByText("2 cards")).toBeInTheDocument();
    // a's picker: the first card in Start.
    const picker = screen.getAllByRole("combobox", { name: "Group with another card" })[0];
    fireEvent.pointerDown(picker, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("option", { name: "Card c" }));

    expect(latest.cards.map((c) => [c.id, c.groupedWith])).toEqual([
      ["a", "c"],
      ["b", "c"],
      ["c", null],
    ]);
    expect(screen.getByText("1 card")).toBeInTheDocument();
    for (const text of ["Card a", "Card b", "Card c"]) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(retroCardCounts(latest)).toMatchObject({ topLevel: 1, grouped: 2, undrawn: 0 });
  });
});
