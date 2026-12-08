/**
 * The Find bar beside the board's sheets. Find is a bar of its own, not
 * one of the sheets, so it stays open beside the AI insights, a comment
 * thread or Activity. Those are out in the board's portal host, a layer
 * over the whole page, and on wider screens they stand in the stage's
 * right-hand strip, the Find bar's corner: the bar was under the panel,
 * its count, its buttons and its results out of sight and reach. It now
 * sits left of a sheet beside the board, narrowed to the room there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  FIND_BAR_HOME,
  FIND_MIN_W,
  FindBar,
  findBarPlace,
} from "@/app/(tools)/canvas/components/find-bar";
import { CanvasSheet } from "@/app/(tools)/canvas/components/canvas-sheet";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useMascotStore } from "@/lib/agent/mascot/store";

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

// 1440 x 900: the stage 288-1408 across (the sidebar and the page's
// padding), 200 px down; the AI panel at right-3 top-20, 320 px wide.
const STAGE = rect(288, 200, 1120, 600);
const PANEL = rect(1108, 80, 320, 808);
/** The bar's own width (20rem). */
const BAR_W = 320;

describe("findBarPlace", () => {
  it("keeps the bar's own place with no sheet beside the board", () => {
    expect(findBarPlace(STAGE, [])).toBe(FIND_BAR_HOME);
    // A sheet clear of the stage (the page scrolled the board off) doesn't count.
    expect(findBarPlace(STAGE, [rect(1108, 820, 320, 60)])).toBe(FIND_BAR_HOME);
  });

  it("puts the bar left of a panel on the right", () => {
    // 1408 - (1108 - 8); the room from 300 to 1100.
    expect(findBarPlace(STAGE, [PANEL])).toEqual({ right: 308, maxWidth: 800 });
  });

  it("narrows it to the room left of the panel, down to its narrowest", () => {
    // 768 wide with the sidebar open: the stage 280-744, the panel 436-756.
    expect(findBarPlace(rect(280, 200, 464, 600), [rect(436, 80, 320, 808)])).toEqual({
      right: 316,
      maxWidth: FIND_MIN_W,
    });
    // A little wider: the room itself.
    expect(findBarPlace(rect(280, 200, 664, 600), [rect(636, 80, 320, 808)]).maxWidth).toBe(336);
  });

  it("keeps it right of a landscape phone's side sheet on the left", () => {
    // 812 x 375 with Amr on the right: the sheet opens on the left.
    expect(findBarPlace(rect(16, 60, 780, 300), [rect(0, 56, 352, 319)])).toEqual({
      right: 12,
      maxWidth: 424,
    });
  });
});

/** The AI insights as the board renders them: the board's one sheet, a panel here. */
function AiPanel() {
  const open = useBoardChromeStore((s) => s.sheet === "ai");
  return (
    <CanvasSheet
      open={open}
      onOpenChange={() => {}}
      title="AI Insights"
      closeLabel="Close AI insights"
      size="half"
      modal={false}
      autoFocus={false}
      data-testid="ai-insights-panel"
    >
      <p>Clusters</p>
    </CanvasSheet>
  );
}

function renderBoard() {
  return render(
    <>
      <div data-testid="stage">
        <FindBar
          objects={[]}
          viewportSize={{ w: STAGE.width, h: STAGE.height }}
          onPanToRect={vi.fn()}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      </div>
      <AiPanel />
    </>
  );
}

/** The bar's box on screen, from its place in the stage. */
function barBox(bar: HTMLElement): DOMRect {
  const right = STAGE.right - (bar.style.right ? parseFloat(bar.style.right) : 12);
  const width = Math.min(BAR_W, bar.style.maxWidth ? parseFloat(bar.style.maxWidth) : Infinity);
  // Its row and a results list (max 220 px).
  return rect(right - width, STAGE.top + 12, width, 260);
}

function meet(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

describe("the Find bar with the AI panel open", () => {
  let spy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    useMascotStore.setState({ corner: "bottomRight" });
    useBoardChromeStore.setState({ sheet: null, findOpen: false });
    spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.getAttribute("data-testid") === "stage") return STAGE;
      if (this.hasAttribute("data-sheet-placement")) return PANEL;
      return rect(0, 0, 0, 0);
    });
  });

  afterEach(() => {
    spy.mockRestore();
    cleanup();
    useBoardChromeStore.setState({ sheet: null });
  });

  it("opens beside the panel, not under it", () => {
    useBoardChromeStore.getState().openSheet("ai", { focus: false });
    renderBoard();
    const panel = screen.getByTestId("ai-insights-panel");
    expect(panel).toHaveAttribute("data-sheet-placement", "panel");
    const bar = screen.getByRole("search", { name: "Find on board" });
    expect(meet(barBox(bar), PANEL)).toBe(false);
    // Its count and buttons are in reach.
    expect(barBox(bar).right).toBeLessThanOrEqual(PANEL.left - 8);
  });

  it("moves aside as the panel opens, and back as it closes", () => {
    renderBoard();
    const bar = screen.getByRole("search", { name: "Find on board" });
    expect(bar.style.right).toBe("");
    act(() => useBoardChromeStore.getState().openSheet("ai", { focus: false }));
    expect(screen.getByTestId("ai-insights-panel")).toBeInTheDocument();
    expect(meet(barBox(bar), PANEL)).toBe(false);
    act(() => useBoardChromeStore.getState().closeSheet("ai"));
    expect(bar.style.right).toBe("");
    expect(bar.style.maxWidth).toBe("");
  });

  it("measures the sheet again once its slide-in ends", () => {
    // A side sheet slides in with a transform, which no ResizeObserver
    // sees: measured as it opens it's still off to the side, so the bar
    // stayed in its corner, under the sheet once it came to rest.
    let sliding = true;
    spy.mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("data-testid") === "stage") return STAGE;
      if (this.hasAttribute("data-sheet-placement")) {
        return sliding ? rect(STAGE.right + 40, PANEL.top, PANEL.width, PANEL.height) : PANEL;
      }
      return rect(0, 0, 0, 0);
    });
    renderBoard();
    const bar = screen.getByRole("search", { name: "Find on board" });
    act(() => useBoardChromeStore.getState().openSheet("ai", { focus: false }));
    const panel = screen.getByTestId("ai-insights-panel");
    // Off the board while it slides: the bar keeps its place.
    expect(bar.style.right).toBe("");
    sliding = false;
    // An animation inside the sheet isn't the sheet's own.
    act(() => {
      panel.firstElementChild?.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(bar.style.right).toBe("");
    act(() => {
      panel.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(meet(barBox(bar), PANEL)).toBe(false);
    expect(barBox(bar).right).toBeLessThanOrEqual(PANEL.left - 8);
  });

  it("wraps its count and buttons under the field when it's narrowed", () => {
    renderBoard();
    const field = screen.getByRole("combobox", { name: "Find on board query" });
    expect(field).toHaveClass("flex-1", "min-w-[4.5rem]");
    expect(field.parentElement).toHaveClass("flex", "flex-wrap");
  });
});
