import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

/**
 * The board's bottom-right bar: the zoom, with the page's View menu before
 * it and Help and Amr after it on /canvas (the guest board has the zoom
 * alone). On touch its controls are 44 px, a commenter gets a Comment
 * toggle beside it, and a board with no bar for them gets Undo and Redo.
 */

const h = vi.hoisted(() => ({
  history: null as null | { undo: () => void; redo: () => void },
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", () => ({
  useOpenCanvasActions: () => h.history,
}));

import { ZoomControls, ZOOM_CONTROLS_COMPACT } from "@/app/(tools)/canvas/components/zoom-controls";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";

function stackOf(zoomBar: HTMLElement) {
  return zoomBar.parentElement as HTMLElement;
}

beforeEach(() => {
  h.history = null;
  useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 } });
});

describe("ZoomControls", () => {
  it("stands bottom right for every pointer, letting presses through around it", () => {
    render(<ZoomControls onFit={() => {}} />);
    const stack = stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }));
    expect(stack).toHaveClass("absolute", "right-3", "bottom-3", "flex", "pointer-events-none");
    // Nothing moves it on touch: Amr's figure isn't in that corner there.
    expect(stack.className).not.toMatch(/pointer-coarse:/);
    expect(screen.getByRole("toolbar", { name: "Zoom controls" })).toHaveClass(
      "pointer-events-auto"
    );
  });

  it("gives every control 44 px on touch", () => {
    render(<ZoomControls onFit={() => {}} />);
    const bar = screen.getByRole("toolbar", { name: "Zoom controls" });
    const names = within(bar)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Zoom out", "Reset zoom (currently 100%)", "Zoom in", "Fit to content"]);
    for (const b of within(bar).getAllByRole("button")) {
      expect(b).toHaveClass("pointer-coarse:h-11", "pointer-coarse:min-w-11");
    }
  });

  it("zooms, goes back to 100% and fits", () => {
    const onFit = vi.fn();
    render(<ZoomControls onFit={onFit} viewportSize={{ w: 800, h: 600 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(useCanvasStore.getState().camera.zoom).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole("button", { name: /^Reset zoom/ }));
    expect(useCanvasStore.getState().camera.zoom).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(useCanvasStore.getState().camera.zoom).toBeLessThan(1);
    fireEvent.click(screen.getByRole("button", { name: "Fit to content" }));
    expect(onFit).toHaveBeenCalledTimes(1);
  });

  it("holds the page's View menu before the zoom, and Help and Amr after it", () => {
    render(
      <ZoomControls
        onFit={() => {}}
        start={<button type="button">View</button>}
        end={<button type="button">Help</button>}
      />
    );
    const bar = screen.getByRole("toolbar", { name: "Zoom controls" });
    const buttons = within(bar).getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("View");
    expect(buttons.at(-1)).toHaveTextContent("Help");
    // A tick of the pen between each part and the zoom.
    expect(bar.querySelectorAll("[data-bar-divider]")).toHaveLength(2);
  });

  it("has Undo and Redo on touch only where the board has no bar with them", () => {
    h.history = { undo: vi.fn(), redo: vi.fn() };
    const { rerender } = render(<ZoomControls />);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    rerender(<ZoomControls undoRedo />);
    const row = screen.getByRole("toolbar", { name: "Undo and redo" });
    expect(row).toHaveClass("hidden", "pointer-coarse:flex");
    fireEvent.click(within(row).getByRole("button", { name: "Undo" }));
    fireEvent.click(within(row).getByRole("button", { name: "Redo" }));
    expect(h.history.undo).toHaveBeenCalledTimes(1);
    expect(h.history.redo).toHaveBeenCalledTimes(1);
    // A read-only board (no edit actions) has none.
    h.history = null;
    rerender(<ZoomControls undoRedo onFit={() => {}} />);
    expect(screen.queryByRole("toolbar", { name: "Undo and redo" })).toBeNull();
  });

  it("hides on a compact board, where the bottom row takes over", () => {
    // Mobile-first Canvas PR 8: the phone's own bars have Undo, Redo and the
    // zoom menu there, and a commenter's dock has Comment. Important, so a
    // pointer or width variant's display can't bring it back.
    render(<ZoomControls onFit={() => {}} commenter />);
    expect(ZOOM_CONTROLS_COMPACT).toBe("compact-board:!hidden");
    expect(stackOf(screen.getByRole("toolbar", { name: "Zoom controls" }))).toHaveClass(
      ZOOM_CONTROLS_COMPACT
    );
  });

  it("is bottom chrome, which a small selection's handles and the fits keep clear of", () => {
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
    expect(toggle).toHaveClass("pointer-coarse:h-11", "pointer-coarse:min-w-11");
    // Touch only: with a mouse a click comments anyway.
    expect(toggle.parentElement).toHaveClass("hidden", "pointer-coarse:flex");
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
