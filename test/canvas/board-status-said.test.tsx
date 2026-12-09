/**
 * When the board says its status (mobile-first Canvas PR 7): once as it
 * appears, again when it comes back, whatever came between, and from the
 * board, not the slot: a compact board's edit bar swaps the slot out while
 * text is edited, and the status it shows stands meanwhile. A new board
 * says it afresh.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import {
  BoardStatusSlot,
  useSayBoardStatus,
} from "@/app/(tools)/canvas/components/board-status-slot";
import { useBoardAnnouncer } from "@/app/(tools)/canvas/hooks/use-board-announcer";
import type { BoardStatus } from "@/app/(tools)/canvas/lib/pick-status";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const NO_OBJECTS = new Map<string, WhiteboardObject>();
const NO_SELECTION: string[] = [];

const pen: BoardStatus = {
  id: "tool",
  text: "Pen on",
  action: { label: "Done", name: "Done, put Pen away" },
  announce: "Pen on",
};
const filtered: BoardStatus = {
  id: "tagFilter",
  text: "Filtered by Ideas",
  action: { label: "Clear", name: "Clear the tag filter" },
  announce: "Filtered by Ideas",
};
/** The selection's count: its own live region speaks, so it says nothing. */
const selected: BoardStatus = {
  id: "selection",
  text: "1 selected",
  action: { label: "Done", name: "Done, clear the selection" },
  announce: null,
};

/** The board: its live region, its status said, and the slot unless the
 *  edit bar has it swapped out. */
function Board({ status, slot = true }: { status: BoardStatus | null; slot?: boolean }) {
  const text = useBoardAnnouncer(NO_SELECTION, NO_OBJECTS);
  useSayBoardStatus(status);
  return (
    <>
      <div role="status" aria-label="Board announcements">
        {text}
      </div>
      {slot && <BoardStatusSlot status={status} onAction={() => {}} />}
    </>
  );
}

const region = () => screen.getByRole("status", { name: "Board announcements" });

afterEach(() => {
  cleanup();
});

describe("the board's status, said", () => {
  it("isn't said again as the slot comes back with its status still standing", () => {
    const { rerender } = render(<Board status={pen} />);
    expect(region().textContent).toBe("Pen on");
    // The edit bar takes the slot's place while text is edited...
    rerender(<Board status={pen} slot={false} />);
    expect(region().textContent).toBe("Pen on");
    // ...and gives it back: Pen never went, so the region doesn't change
    // and a screen reader says nothing.
    rerender(<Board status={pen} />);
    expect(region().textContent).toBe("Pen on");
  });

  it("is said as it comes back while the slot is away, after one with nothing to say", () => {
    const { rerender } = render(<Board status={filtered} />);
    const first = region().textContent;
    expect(first).toBe("Filtered by Ideas");
    // A sticky tapped ("1 selected"), then edited: the slot goes.
    rerender(<Board status={selected} />);
    rerender(<Board status={selected} slot={false} />);
    // A tap on bare board ends the selection before the edit: the filter
    // is back, and heard, while the edit bar still stands.
    rerender(<Board status={filtered} slot={false} />);
    const back = region().textContent;
    expect(back).not.toBe(first);
    expect(back).toContain("Filtered by Ideas");
    // The slot returns with it: nothing more is said.
    rerender(<Board status={filtered} />);
    expect(region().textContent).toBe(back);
  });

  it("is said afresh on a new board", () => {
    const first = render(<Board status={pen} />);
    expect(region().textContent).toBe("Pen on");
    first.unmount();
    render(<Board status={pen} />);
    expect(region()).toHaveTextContent("Pen on");
  });

  it("is said on a board React mounts twice (its development check)", () => {
    render(
      <StrictMode>
        <Board status={pen} />
      </StrictMode>
    );
    expect(region()).toHaveTextContent("Pen on");
  });
});
