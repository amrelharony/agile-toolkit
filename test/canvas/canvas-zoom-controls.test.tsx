import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

/**
 * The board's zoom controls on touch screens.
 *
 * - Mobile audit #69: Amr stands in the screen's bottom-right corner, over
 *   the zoom bar's Fit to content when the board's bottom edge is on
 *   screen. On touch the controls move bottom-left, past the tool rail,
 *   and the bar is tightened so Fit stops short of him even at 360 px.
 * - Mobile audit #23: the touch row carries the page's full-screen board
 *   switch (the board is capped below the screen's height otherwise): a
 *   labelled Focus board toggle since mobile-first Canvas PR 14.
 * - The touch model (mobile-first Canvas PR 5): a finger on the board pans,
 *   so a commenter's tap no longer drops a comment. The touch row gives
 *   them a Comment toggle for the Comment tool instead.
 */

import {
  FOCUS_BOARD_NAME,
  ZoomControls,
  ZOOM_CONTROLS_COMPACT,
  ZOOM_CONTROLS_TOUCH_LEFT,
} from "@/app/(tools)/canvas/components/zoom-controls";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";

function stackOf(zoomBar: HTMLElement) {
  return zoomBar.parentElement as HTMLElement;
}

describe("ZoomControls on touch", () => {
  it("moves bottom-left, past the tool rail, on touch only", () => {
    render(<ZoomControls onFit={() => {}} />);
    const stack = stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }));
    // Mouse: unchanged bottom-right corner.
    expect(stack).toHaveClass("absolute", "right-3", "bottom-3");
    // Touch: out of Amr's corner, 72 px in (the rail ends 59 px in). Its
    // box runs on to right-3, a width container (the bars at its left,
    // flex-start, the rest letting taps through).
    expect(ZOOM_CONTROLS_TOUCH_LEFT).toBe(
      "pointer-coarse:left-[4.5rem] pointer-coarse:[container-type:inline-size]"
    );
    expect(stack).toHaveClass(
      "pointer-coarse:left-[4.5rem]",
      "pointer-coarse:[container-type:inline-size]",
      "pointer-events-none"
    );
    expect(stack.className).not.toMatch(/right-auto|justify-(end|center|between)/);
  });

  it("tightens the zoom bar on touch so Fit stops short of Amr", () => {
    render(<ZoomControls onFit={() => {}} />);
    const bar = screen.getByRole("toolbar", { name: "Zoom controls" });
    expect(bar).toHaveClass("gap-1", "px-2", "pointer-coarse:gap-0.5", "pointer-coarse:px-1");
    // 44 px targets: the % reset joins the icon buttons.
    const reset = within(bar).getByRole("button", { name: /Reset zoom/ });
    expect(reset).toHaveClass(
      "min-w-[50px]",
      "pointer-coarse:min-w-11",
      "pointer-coarse:min-h-11",
      "pointer-coarse:px-1"
    );
    for (const name of ["Zoom out", "Zoom in", "Fit to content"]) {
      expect(within(bar).getByRole("button", { name })).toHaveClass("min-touch-coarse");
    }
    // The divider goes on touch (mouse keeps it).
    const fit = within(bar).getByRole("button", { name: "Fit to content" });
    expect(fit.previousElementSibling).toHaveClass("w-px", "pointer-coarse:hidden");
    // Fit stays the bar's last control in the DOM (and for a mouse)...
    expect(bar.lastElementChild).toBe(fit);
  });

  it("leads the touch bar with Fit, the control Amr covered", () => {
    // The bar is rem-sized and Amr isn't: with a larger root font its
    // right end grows toward him at 360 px, so Fit goes furthest away.
    render(<ZoomControls onFit={() => {}} />);
    const bar = screen.getByRole("toolbar", { name: "Zoom controls" });
    const fit = within(bar).getByRole("button", { name: "Fit to content" });
    expect(fit).toHaveClass("pointer-coarse:order-first");
    // Only Fit moves; a mouse keeps the old order.
    for (const el of Array.from(bar.children)) {
      if (el !== fit) expect(el.className).not.toMatch(/(^|\s)(\S+:)?order-/);
    }
    expect(fit.className).not.toMatch(/(^|\s)order-/);
  });

  it("offers a labelled Focus board toggle in the touch row when the page has one", () => {
    const toggle = vi.fn();
    const { rerender } = render(
      <ZoomControls onFit={() => {}} fillScreen={{ on: false, toggle }} />
    );
    // Its name is its visible label, the same pressed or not.
    const button = screen.getByRole("button", { name: "Focus board" });
    expect(button).toHaveTextContent("Focus board");
    expect(button).not.toHaveAttribute("aria-label");
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveAttribute("title", "Board fills the screen");
    expect(button).toHaveClass("h-11", "min-w-11", "text-sub");
    // Touch only: its row renders nothing for a mouse.
    const row = button.parentElement!.parentElement!;
    expect(row).toHaveClass("hidden", "pointer-coarse:flex");
    expect(row.parentElement).toBe(stackOf(screen.getByRole("toolbar", { name: "Zoom controls" })));
    fireEvent.click(button);
    expect(toggle).toHaveBeenCalledTimes(1);

    rerender(<ZoomControls onFit={() => {}} fillScreen={{ on: true, toggle }} />);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAccessibleName("Focus board");
    expect(button).toHaveAttribute("title", "Show the page around the board");
    expect(button).toHaveClass("text-accent", "bg-accent/10");
  });

  it("shows Focus board's name only where the stack has room for it, its name always its own", () => {
    render(<ZoomControls onFit={() => {}} fillScreen={{ on: false, toggle: () => {} }} />);
    const button = screen.getByRole("button", { name: "Focus board" });
    const name = within(button).getByText("Focus board");
    expect(FOCUS_BOARD_NAME).toBe("sr-only @[28rem]:not-sr-only");
    expect(name).toHaveClass("sr-only", "@[28rem]:not-sr-only");
    // The stack (the board less left-[4.5rem] and right-3) is the
    // container it reads.
    const stack = stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }));
    expect(stack).toHaveClass("pointer-coarse:[container-type:inline-size]");
    const REM = 16;
    // The touch row and the zoom bar, rem and their 1 px borders: Undo /
    // Redo (6.25rem), Focus board with its name allowed 5.25rem (8.375rem),
    // the zoom bar (11.875rem), two 0.5rem gaps.
    const named = (6.25 + 8.375 + 11.875 + 1) * REM + 6;
    const bare = (6.25 + 3.25 + 11.875 + 1) * REM + 6;
    expect(named).toBeLessThanOrEqual(28 * REM);
    // The board the name shows from: the stack's 28rem and its insets.
    const namedFrom = (4.5 + 28 + 0.75) * REM;
    expect(namedFrom).toBe(532);
    // A 768 px tablet with the sidebar open (about 462 px of board) keeps
    // the icon: the stack still fits, as it did.
    expect(462).toBeLessThan(namedFrom);
    expect(4.5 * REM + bare).toBeLessThanOrEqual(462 - 12);
    // An iPad held upright (about 700 px of board): named, and it fits.
    expect(4.5 * REM + named).toBeLessThanOrEqual(700 - 12);
  });

  it("has no Focus board toggle where the board already fills its page", () => {
    // The guest board passes no fillScreen (and has no history here).
    render(<ZoomControls />);
    expect(screen.queryByRole("button", { name: "Focus board" })).not.toBeInTheDocument();
    const stack = stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }));
    expect(stack.children).toHaveLength(1);
  });

  it("drops the switch on a compact board, which is the whole screen already", () => {
    // Mobile-first Canvas PR 7: there the board is the page, with no page
    // to give back; hidden by CSS from the first paint.
    render(<ZoomControls onFit={() => {}} fillScreen={{ on: true, toggle: () => {} }} />);
    const button = screen.getByRole("button", { name: "Focus board" });
    expect(button.parentElement).toHaveClass("compact-board:hidden");
  });

  it("hides the whole stack on a compact board, where the bottom row takes over", () => {
    // Mobile-first Canvas PR 8: the utility pill has Undo, Redo and the
    // zoom menu there, and a commenter's dock has Comment. Important, so a
    // pointer or width variant's display can't bring it back.
    render(
      <ZoomControls onFit={() => {}} fillScreen={{ on: false, toggle: () => {} }} commenter />
    );
    expect(ZOOM_CONTROLS_COMPACT).toBe("compact-board:!hidden");
    const stack = stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }));
    expect(stack).toHaveClass(ZOOM_CONTROLS_COMPACT);
    // Desktop and tablets are as they were.
    expect(stack).toHaveClass("absolute", "right-3", "bottom-3", "flex");
  });

  it("is bottom chrome, which a small selection's handles keep clear of", () => {
    render(<ZoomControls onFit={() => {}} />);
    const stack = stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }));
    expect(stack).toHaveAttribute("data-board-chrome", "bottom");
  });
});

describe("the commenter's Comment toggle", () => {
  it("is a 44 px switch for the Comment tool, in the touch row", () => {
    useCanvasStore.setState({ tool: "select" });
    render(<ZoomControls commenter />);
    const toggle = screen.getByRole("button", { name: "Comment" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveClass("h-11", "min-w-11");
    // Touch only, like the rest of its row.
    expect(toggle.parentElement!.parentElement).toHaveClass("hidden", "pointer-coarse:flex");
    fireEvent.click(toggle);
    expect(useCanvasStore.getState().tool).toBe("comment");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(useCanvasStore.getState().tool).toBe("select");
  });

  it("isn't there for anyone else", () => {
    render(<ZoomControls />);
    expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
  });
});
