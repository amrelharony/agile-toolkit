import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * The empty-board hint (mobile audit #67) said "Hold Space + drag to pan ·
 * wheel or pinch to zoom" on touch screens too, and sat centred under the zoom
 * bar, whose translucent fill garbled both. On touch it now gives the
 * touch gestures and sits above the bottom bar, past the tool rail. A
 * mouse keeps the keyboard's.
 */

import {
  BOARD_BOTTOM_NOTE_VAR,
  CONNECTOR_BANNER_PLACE,
  ConnectorBanner,
  EmptyCanvasHint,
  EMPTY_HINT_COMPACT,
  EMPTY_HINT_TOUCH_PLACE,
  TOUCH_NAV_HINT,
} from "@/app/(tools)/canvas/components/canvas-overlays";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";

describe("EmptyCanvasHint", () => {
  it("keeps the keyboard hint, centred at the bottom, for a mouse", () => {
    render(<EmptyCanvasHint objectCount={0} />);
    const kbd = screen.getByText("Space");
    const desktop = kbd.parentElement!;
    expect(desktop).toHaveClass("pointer-coarse:hidden");
    expect(desktop.textContent).toBe("Hold Space + drag to pan · wheel or pinch to zoom");
    const hint = desktop.parentElement!;
    expect(hint).toHaveClass(
      "absolute",
      // Over the page's note there, and the bottom-right bar where that is near.
      "bottom-[calc(0.75rem+var(--board-bottom-note,0px))]",
      "left-1/2",
      "-translate-x-1/2",
      "pointer-events-none"
    );
  });

  it("gives touch gestures on a touch screen, above the zoom controls", () => {
    render(<EmptyCanvasHint objectCount={0} />);
    const touch = screen.getByText(TOUCH_NAV_HINT);
    // One finger pans bare board now; two pinch; a hold opens its menu.
    expect(TOUCH_NAV_HINT).toBe("Drag to pan · pinch to zoom · long-press for more");
    expect(touch).toHaveClass("hidden", "pointer-coarse:inline");
    const hint = touch.parentElement!;
    for (const c of EMPTY_HINT_TOUCH_PLACE.split(" ")) expect(hint).toHaveClass(c);
    // Past the tool rail, above the bottom bar. Nothing below sm: a board that narrow is compact.
    expect(hint).toHaveClass(
      "pointer-coarse:left-[4.5rem]",
      "pointer-coarse:translate-x-0",
      "pointer-coarse:bottom-[4.75rem]"
    );
    expect(hint.className).not.toMatch(/sm:pointer-coarse:bottom-|bottom-\[8\.5rem\]/);
  });

  it("stands centred over a compact board's bottom row", () => {
    // Mobile-first Canvas PR 8: no rail or zoom bars there; the dock, the
    // pill and the status slot publish the room they take on the stage.
    render(<EmptyCanvasHint objectCount={0} />);
    const hint = screen.getByText(TOUCH_NAV_HINT).parentElement!;
    expect(hint).toHaveClass(...EMPTY_HINT_COMPACT.split(" "));
    // Over a page's note there too (the guest's local-only alert).
    expect(EMPTY_HINT_COMPACT).toContain(
      "compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+var(--board-bottom-note,0px)+0.5rem)]"
    );
    // No wider than the row, so a one-line row's hint keeps out of Amr's corner.
    expect(EMPTY_HINT_COMPACT).toContain("compact-board:!left-[var(--board-row-left,0.5rem)]");
    expect(EMPTY_HINT_COMPACT).toContain("compact-board:!right-[var(--board-row-right,0.5rem)]");
    for (const c of EMPTY_HINT_COMPACT.split(" "))
      expect(c.startsWith("compact-board:!")).toBe(true);
  });

  it("goes once the board has something on it", () => {
    const { container } = render(<EmptyCanvasHint objectCount={1} />);
    expect(container).toBeEmptyDOMElement();
  });
});

/**
 * The connector banner sat top-centre, the board toolbar's place. The board
 * viewport is its own stacking context now and the toolbar is out on the
 * stage, so the toolbar would cover it: it sits at the bottom instead, in
 * the hint's place on touch.
 */
describe("ConnectorBanner", () => {
  it("shows only while Connector is armed, and says what's next", () => {
    const { rerender, container } = render(
      <ConnectorBanner tool="select" pendingConnectorFromId={null} />
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<ConnectorBanner tool="connector" pendingConnectorFromId={null} />);
    expect(screen.getByText("Click the source object, then click the target")).toBeInTheDocument();
    rerender(<ConnectorBanner tool="connector" pendingConnectorFromId="s1" />);
    expect(screen.getByText("Now click the target object · Esc to cancel")).toBeInTheDocument();
  });

  it("sits bottom-centre, clear of the board toolbar's top-centre place", () => {
    render(<ConnectorBanner tool="connector" pendingConnectorFromId={null} />);
    const banner = screen.getByTestId("connector-banner");
    for (const c of CONNECTOR_BANNER_PLACE.split(" ")) expect(banner).toHaveClass(c);
    // 12 px up, over a note the page keeps there (the guest board's
    // local-only alert).
    expect(banner).toHaveClass(
      "absolute",
      "bottom-[calc(0.75rem+var(--board-bottom-note,0px))]",
      "left-1/2",
      BOARD_Z.connectorBanner
    );
    expect(BOARD_BOTTOM_NOTE_VAR).toBe("--board-bottom-note");
    expect(banner.className).not.toMatch(/(^|\s)top-/);
    // In the hint's place on touch, wrapping inside the board. Nothing
    // for a narrow window: a board under sm is compact, the banner hidden.
    expect(banner.className).not.toMatch(/max-width:639px|sm:pointer-coarse:/);
    expect(banner).toHaveClass(
      "pointer-coarse:bottom-[4.75rem]",
      "pointer-coarse:left-[4.5rem]",
      "pointer-coarse:right-3"
    );
    expect(banner.firstElementChild).toHaveClass("w-max", "max-w-full");
  });
});
