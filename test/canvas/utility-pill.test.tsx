import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * A compact board's utility pill (mobile-first Canvas PR 8), at the end
 * of its bottom row by Amr: Undo and Redo, greyed out with nothing to undo
 * or redo, and the zoom, whose menu (Zoom in, Zoom out, Fit, 100%) opens
 * in the board's portal host. Anyone who can't edit gets the zoom alone.
 */

const h = vi.hoisted(() => ({
  history: null as null | { undo: () => void; redo: () => void },
  canUndo: false,
  canRedo: false,
  view: {
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetZoom: vi.fn(),
    fitToContent: vi.fn(),
    fitRect: vi.fn(),
  },
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => h.history,
  useBoardViewApi: () => h.view,
}));
vi.mock("@/app/(tools)/canvas/use-undo-stack", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/use-undo-stack")>()),
  useUndoAvailability: () => ({ canUndo: h.canUndo, canRedo: h.canRedo }),
}));

import { PILL_UNDER_BOTTOM_SHEET, UtilityPill } from "@/app/(tools)/canvas/components/utility-pill";
import {
  BOARD_PORTAL_HOST_ATTR,
  BoardPortalHost,
} from "@/app/(tools)/canvas/components/board-portal-host";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";

beforeEach(() => {
  h.history = { undo: vi.fn(), redo: vi.fn() };
  h.canUndo = false;
  h.canRedo = false;
  Object.values(h.view).forEach((fn) => fn.mockClear());
  useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1.5 } });
});

afterEach(() => {
  cleanup();
  useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 } });
});

function renderPill() {
  return render(
    <BoardPortalHost>
      <UtilityPill boardId="b1" />
    </BoardPortalHost>
  );
}

describe("UtilityPill", () => {
  it("is a roving toolbar on the bottom row, with 44 px buttons", () => {
    renderPill();
    const pill = screen.getByRole("toolbar", { name: "Undo, redo and zoom" });
    expect(pill).toHaveAttribute("data-roving-toolbar");
    expect(pill).toHaveAttribute("data-board-chrome", "bottom");
    const buttons = within(pill).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Undo",
      "Redo",
      "Zoom, 150%",
    ]);
    for (const b of buttons) expect(b).toHaveClass("h-11");
    expect(buttons[2]).toHaveTextContent("150%");
  });

  it("greys out Undo and Redo with nothing to undo or redo", () => {
    const { rerender } = renderPill();
    const undo = screen.getByRole("button", { name: "Undo" });
    const redo = screen.getByRole("button", { name: "Redo" });
    expect(undo).toBeDisabled();
    expect(redo).toBeDisabled();
    h.canUndo = true;
    rerender(
      <BoardPortalHost>
        <UtilityPill boardId="b1" />
      </BoardPortalHost>
    );
    expect(undo).toBeEnabled();
    expect(redo).toBeDisabled();
    fireEvent.click(undo);
    expect(h.history!.undo).toHaveBeenCalledTimes(1);
  });

  it("opens the zoom menu in the board's portal host, with 44 px rows", () => {
    renderPill();
    fireEvent.click(screen.getByRole("button", { name: "Zoom, 150%" }));
    const menu = screen.getByTestId("utility-pill-zoom-menu");
    const host = document.querySelector(`[${BOARD_PORTAL_HOST_ATTR}]`);
    expect(host).toContainElement(menu);
    // Over the board's sheets, as its other menus are.
    expect(menu.style.zIndex).toBe(String(BOARD_Z.chromeMenu));
    const rows = within(menu).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual(["Zoom in", "Zoom out", "Fit", "100%"]);
    for (const r of rows) expect(r).toHaveClass("min-h-11");
  });

  it("zooms and stays open; Fit (into the safe rect) and 100% close it", () => {
    renderPill();
    const open = () => fireEvent.click(screen.getByRole("button", { name: /^Zoom, / }));
    const menu = () => screen.queryByTestId("utility-pill-zoom-menu");
    open();
    fireEvent.click(within(menu()!).getByRole("button", { name: "Zoom in" }));
    fireEvent.click(within(menu()!).getByRole("button", { name: "Zoom out" }));
    expect(h.view.zoomIn).toHaveBeenCalledTimes(1);
    expect(h.view.zoomOut).toHaveBeenCalledTimes(1);
    expect(menu()).not.toBeNull();
    // The board's own fit, as Cmd+1: into its safe rect.
    fireEvent.click(within(menu()!).getByRole("button", { name: "Fit" }));
    expect(h.view.fitToContent).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
    open();
    fireEvent.click(within(menu()!).getByRole("button", { name: "100%" }));
    expect(h.view.resetZoom).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
  });

  it("goes out of view, its box kept, while a bottom sheet is open", () => {
    renderPill();
    const pill = screen.getByTestId("utility-pill");
    expect(pill.className).toContain(PILL_UNDER_BOTTOM_SHEET);
    expect(PILL_UNDER_BOTTOM_SHEET).toBe("[html:has([data-sheet-placement=bottom])_&]:invisible");
  });

  it("is the zoom alone for anyone who can't edit", () => {
    h.history = null;
    renderPill();
    const pill = screen.getByRole("toolbar", { name: "Zoom" });
    expect(
      within(pill)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual(["Zoom, 150%"]);
  });
});
