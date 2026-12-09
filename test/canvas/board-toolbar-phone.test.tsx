import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { setScroll } from "./scroll-metrics";

/**
 * The board toolbar on phones (mobile audit #19, #20, #66, #71). It keeps
 * clear of the corner mic at every width and of the tool rail from `sm`
 * up (below `sm` the rail starts under it); its board picker controls
 * are 44 px on touch with a pencil for rename; its strip fades at the end
 * that still hides controls.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));

import { ToolbarTop } from "@/app/(tools)/canvas/components/toolbar-top";
import { COARSE_SCROLL_FADE, scrollFadeMask } from "@/app/(tools)/canvas/hooks/use-scroll-edges";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "wb_toolbar_test";

beforeEach(() => {
  const now = new Date().toISOString();
  useWorkspaceStore
    .getState()
    .upsertWhiteboard({ id: BOARD, name: "My first board", createdAt: now, updatedAt: now });
  useCanvasStore.getState().setActiveBoard(BOARD);
});
afterEach(() => {
  useWorkspaceStore.getState().removeWhiteboard(BOARD);
  useCanvasStore.getState().setActiveBoard(null);
});

/** The scrolling strip of controls, and the bar framing it. */
const strip = () =>
  screen.getByRole("combobox", { name: "Active board" }).closest(".overflow-x-auto") as HTMLElement;
const bar = () => strip().parentElement as HTMLElement;

describe("ToolbarTop layout", () => {
  it("stops short of the corner mic below sm, from the stage's left edge", () => {
    render(<ToolbarTop />);
    // The mic's corner (top-2 right-2, up to 50 px wide on touch) stays
    // clear; the rail starts under the bar, so it can start at left-2.
    // With no presence chips that's 100% - 4.5rem, as before.
    expect(bar()).toHaveClass(
      "left-2",
      "top-2",
      "w-max",
      "max-w-[max(8rem,calc(100%-0.5rem-max(4rem,var(--board-presence-room,0px))))]"
    );
    expect(bar()).not.toHaveClass("inset-x-0", "mx-auto");
  });

  it("keeps clear of the rail and the corner mic from sm up, centred as before", () => {
    render(<ToolbarTop />);
    // 4.5rem in from each side with no presence chips: the same centre
    // and width cap (100% - 9rem) as before.
    expect(bar()).toHaveClass(
      "sm:left-[4.5rem]",
      "sm:right-[max(4.5rem,var(--board-presence-room,0px))]",
      "sm:mx-auto",
      "sm:top-3",
      "sm:max-w-[max(10rem,calc(100%-4.5rem-max(4.5rem,var(--board-presence-room,0px))))]"
    );
    expect(bar()).not.toHaveClass("sm:inset-x-0");
    // The controls are the bar's only content: the mic is never inside it.
    expect(bar().children).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /voice input/i })).toBeNull();
  });
});

describe("ToolbarTop board picker", () => {
  it("gives the board picker touch sizes and a pencil for rename", () => {
    render(<ToolbarTop />);
    const select = screen.getByRole("combobox", { name: "Active board" });
    expect(select).toHaveClass("pointer-coarse:min-h-11", "max-w-[160px]");
    expect(select.className).not.toMatch(/max-w-\[120px\]/);

    const rename = screen.getByRole("button", { name: "Rename board My first board" });
    expect(rename).toHaveClass("min-touch-coarse", "w-7", "h-7");
    expect(rename).not.toHaveTextContent(/edit/i);
    expect(rename.querySelector("svg")).not.toBeNull();

    expect(screen.getByRole("button", { name: "New" })).toHaveClass("min-touch-coarse");
    expect(screen.getByRole("button", { name: "Enter presentation mode" })).toHaveClass(
      "min-touch-coarse"
    );

    fireEvent.click(rename);
    expect(screen.getByRole("textbox", { name: "Board name" })).toHaveValue("My first board");
  });
});

describe("ToolbarTop scroll cue", () => {
  it("fades the strip's hidden end on touch", () => {
    render(<ToolbarTop />);
    const s = strip();
    expect(s).toHaveClass(...COARSE_SCROLL_FADE.split(" "));
    expect(s.style.getPropertyValue("--scroll-fade")).toBe("none");
    setScroll(s, { scrollLeft: 0, clientWidth: 316, scrollWidth: 527 });
    fireEvent.scroll(s);
    expect(s.style.getPropertyValue("--scroll-fade")).toBe(
      scrollFadeMask("x", { before: false, after: true })
    );
  });
});
