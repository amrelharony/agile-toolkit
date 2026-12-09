/**
 * A compact board held sideways (mobile-first Canvas PR 14): 812 x 375 and
 * 667 x 375, the board under the 56 px header.
 *
 * - The thumb dock is a column down the side away from Amr, standing on
 *   the board's bottom edge and stopping under the top bar: its slots drop
 *   into Tools by the board's own height (the stage is the `board` size
 *   container its height queries read), and on a board this short they're
 *   44 px squares, named by their aria-labels.
 * - The utility pill keeps the bottom row, by Amr; what keeps to the row's
 *   box (the status slot, the tips) moves past the column.
 * - Side sheets open away from Amr, past the column, so it stays in reach.
 * - The app's sidebar stays off while the board is compact.
 * - The edit bar stays on the board, under its top bar, however tall the
 *   keyboard.
 *
 * jsdom lays nothing out: the board's size and the column's box are given
 * by hand, and the rest is the classes, checked against the numbers they
 * stand for (lib/thumb-dock-layout).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

const h = vi.hoisted(() => ({
  // The board's edit API, which the stubbed board doesn't publish.
  edit: null as unknown,
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => h.edit,
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", () => ({
  WhiteboardCanvas: () => <div data-testid="whiteboard" />,
}));
vi.mock("@/app/(tools)/canvas/components/toolbar-left", () => ({ ToolbarLeft: () => null }));
vi.mock("@/app/(tools)/canvas/components/toolbar-top", () => ({ ToolbarTop: () => null }));
vi.mock("@/app/(tools)/canvas/components/zoom-controls", () => ({ ZoomControls: () => null }));
vi.mock("@/app/(tools)/canvas/components/template-gallery", () => ({
  TemplateGallery: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/import-modal", () => ({ ImportModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/find-bar", () => ({ FindBar: () => null }));
vi.mock("@/app/(tools)/canvas/components/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/activity-stream", () => ({
  ActivityStream: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/tag-filter-row", () => ({ TagFilterRow: () => null }));
vi.mock("@/app/(tools)/canvas/components/voice-input-button", () => ({
  VoiceTrigger: () => null,
  VoiceStatus: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/board-top-bar", () => ({ BoardTopBar: () => null }));

import { BOARD_COMPACT_ATTR, CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import {
  BOARD_SIZE_CONTAINER,
  BoardBottomRow,
  DOCK_COLUMN,
  DOCK_COLUMN_SHOW,
  ThumbDock,
} from "@/app/(tools)/canvas/components/thumb-dock";
import {
  BOARD_SHORT_REM,
  DOCK_COLUMN_SHOW_FROM,
  DOCK_COLUMN_TOP_REM,
  DOCK_DROP_ORDER,
  DOCK_EDGE_REM,
  DOCK_SLOT_REM,
  dockColumnHeightRem,
  dockColumnSlotsFor,
  isDockColumn,
} from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import {
  DOCK_COLUMN_ATTR,
  DOCK_SHEET_LEFT_VAR,
  DOCK_SHEET_RIGHT_VAR,
  dockColumnRoomVar,
  useBoardBottomRow,
} from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import {
  sheetPlacement,
  sideSheetEdge,
  sideSheetWidth,
} from "@/app/(tools)/canvas/components/canvas-sheet";
import { SelectionActionBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyFixture } from "./object-fixtures";
import {
  EditAccessoryBar,
  editBarMaxLift,
} from "@/app/(tools)/canvas/components/edit-accessory-bar";
import { amrReservePx } from "@/app/(tools)/canvas/lib/amr-reserve";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import type { AmrCorner } from "@/components/agent/mascot/amr-geometry";

const HEADER = 56;
const REM = 16;
/** The landscape phones, and the board each has under the header. */
const PHONES = [
  { w: 812, h: 375 },
  { w: 667, h: 375 },
] as const;
const stageOf = (h: number) => h - HEADER;

/** The column's box on the board, px from its top-left, with the slots a `stageH` board shows. */
function columnBox(stageW: number, stageH: number, side: "left" | "right", remPx = REM) {
  const slots = dockColumnSlotsFor(stageH, remPx);
  const named = stageH / remPx > BOARD_SHORT_REM;
  const height = dockColumnHeightRem(slots.length, named) * remPx;
  const width = (DOCK_SLOT_REM + 0.625) * remPx;
  const edge = DOCK_EDGE_REM * remPx;
  const left = side === "left" ? edge : stageW - edge - width;
  return { slots, left, right: left + width, top: stageH - edge - height, bottom: stageH - edge };
}

describe("the column's numbers", () => {
  it("drops slots by the board's height, from the same heights its classes query", () => {
    // Written out for the content scan; they must say what the numbers say.
    for (const id of DOCK_DROP_ORDER) {
      expect(DOCK_COLUMN_SHOW[id]).toBe(`hidden board-from-[${DOCK_COLUMN_SHOW_FROM[id]}rem]:flex`);
    }
    expect(DOCK_COLUMN_SHOW_FROM).toEqual({ text: 19.125, freehand: 16.25, sticky: 13.375 });
    // The top bar (top-2, h-11) and a gap under it.
    expect(DOCK_COLUMN_TOP_REM).toBe(3.75);
    // Over a short board's height the names come back, and all five fit.
    const named = DOCK_COLUMN_TOP_REM + dockColumnHeightRem(5, true) + DOCK_EDGE_REM;
    expect(named).toBeLessThanOrEqual(BOARD_SHORT_REM);
  });

  it("is a column only once the board is wider than it is tall", () => {
    expect(isDockColumn(812, stageOf(375))).toBe(true);
    expect(isDockColumn(375, 812 - HEADER)).toBe(false);
    // Not laid out yet: a row, as before.
    expect(isDockColumn(812, 0)).toBe(false);
  });

  for (const { w, h } of PHONES) {
    it(`stays inside the board at ${w} x ${h}, under the top bar and clear of Amr`, () => {
      const H = stageOf(h);
      for (const corner of ["bottomRight", "bottomLeft", "topRight", "topLeft"] as AmrCorner[]) {
        const amrSide = corner.endsWith("Left") ? "left" : "right";
        const side = amrSide === "left" ? "right" : "left";
        const box = columnBox(w, H, side);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(w);
        expect(box.bottom).toBeLessThanOrEqual(H);
        expect(box.top).toBeGreaterThanOrEqual(DOCK_COLUMN_TOP_REM * REM);
        // Amr's reserve, at his side's edge (a short screen keeps it at
        // a top corner too), is nowhere near.
        const reserve = amrReservePx(
          { width: w, height: h, compact: true, corner, mounted: true },
          REM
        );
        expect(reserve).toBeGreaterThan(0);
        if (amrSide === "right") expect(box.right).toBeLessThan(w - reserve);
        else expect(box.left).toBeGreaterThan(reserve);
      }
      // A 319 px board: all five, squares, unnamed.
      expect(columnBox(w, H, "left").slots).toHaveLength(5);
      expect(H / REM).toBeLessThanOrEqual(BOARD_SHORT_REM);
      // With the browser's bars (a 298 px board), Text goes into Tools.
      expect(columnBox(w, 298, "left").slots).toEqual(["select", "sticky", "freehand", "tools"]);
    });
  }

  it("keeps fitting with the browser's bars (a 298 px board) and larger text", () => {
    for (const H of [298, 319]) {
      // Up to 150% text, under the top bar; at 200%, still on the board.
      for (const remPx of [16, 20, 24]) {
        const box = columnBox(812, H, "left", remPx);
        expect(box.top).toBeGreaterThanOrEqual(DOCK_COLUMN_TOP_REM * remPx);
      }
      expect(columnBox(812, H, "left", 32).top).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("the bottom row's shape", () => {
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  afterEach(() => {
    window.innerWidth = realW;
    window.innerHeight = realH;
  });
  function rowOn(w: number, h: number, corner: AmrCorner, mounted = true) {
    window.innerWidth = w;
    window.innerHeight = h;
    const stage = document.createElement("div");
    Object.defineProperty(stage, "clientWidth", { value: w });
    Object.defineProperty(stage, "clientHeight", { value: stageOf(h) });
    document.body.appendChild(stage);
    const { result, unmount } = renderHook(() =>
      useBoardBottomRow({ current: stage }, { compact: true, active: false, corner, mounted })
    );
    const row = result.current;
    unmount();
    stage.remove();
    return row;
  }

  it("makes the dock a column on a landscape board, the row the pill's, past the column", () => {
    for (const { w, h } of PHONES) {
      const right = rowOn(w, h, "bottomRight");
      expect(right).toMatchObject({ column: true, lifted: false, side: "right" });
      expect(right.vars).toMatchObject({
        "--board-row-left": `calc(0.5rem + var(${dockColumnRoomVar("left")}, 0px))`,
        "--board-row-right": "var(--board-amr-reserve)",
        "--board-row-bottom": "0.5rem",
      });
      // Mirrored with Amr on the left.
      const left = rowOn(w, h, "bottomLeft");
      expect(left).toMatchObject({ column: true, side: "left" });
      expect(left.vars).toMatchObject({
        "--board-row-left": "var(--board-amr-reserve)",
        "--board-row-right": `calc(0.5rem + var(${dockColumnRoomVar("right")}, 0px))`,
      });
    }
  });

  it("puts the column on the left with no Amr (the guest board)", () => {
    const guest = rowOn(812, 375, "bottomRight", false);
    expect(guest).toMatchObject({ column: true, side: null });
    expect(guest.vars).toMatchObject({
      "--board-row-left": `calc(0.5rem + var(${dockColumnRoomVar("left")}, 0px))`,
      "--board-row-right": "0.5rem",
    });
  });

  it("keeps the row on a phone held upright", () => {
    const row = rowOn(375, 812, "bottomRight");
    expect(row.column).toBe(false);
    expect(row.vars).toMatchObject({ "--board-row-left": "0.5rem" });
  });
});

describe("the dock as a column", () => {
  const dock = () => screen.getByTestId("thumb-dock");
  afterEach(cleanup);

  it("stands on the board's edge on the side away from Amr, a vertical toolbar", () => {
    const { rerender } = render(
      <BoardBottomRow side="right" column>
        <ThumbDock />
      </BoardBottomRow>
    );
    expect(dock()).toHaveClass(...DOCK_COLUMN.split(" "));
    expect(DOCK_COLUMN).toBe("absolute bottom-0 flex-col items-stretch");
    expect(dock()).toHaveAttribute("aria-orientation", "vertical");
    expect(dock()).toHaveAttribute(DOCK_COLUMN_ATTR, "left");
    // Fits keep beside it, not above it (board-safe-rect).
    expect(dock()).toHaveAttribute("data-board-chrome", "left");
    // Back out to the board's edge, past the room the row keeps for it.
    expect(dock().style.left).toBe(`calc(-1 * var(${dockColumnRoomVar("left")}, 0px))`);
    const slot = (name: string) => within(dock()).getByRole("button", { name });
    expect(slot("Text")).toHaveClass("hidden", "board-from-[19.125rem]:flex");
    expect(slot("Pen")).toHaveClass("hidden", "board-from-[16.25rem]:flex");
    expect(slot("Sticky")).toHaveClass("hidden", "board-from-[13.375rem]:flex");
    expect(slot("Text")).not.toHaveClass("@[14.875rem]:flex");
    // Squares on a short board, named by their aria-labels.
    for (const b of within(dock()).getAllByRole("button")) {
      expect(b).toHaveClass("w-11", "board-short:h-11");
      expect(b.querySelector("span")).toHaveClass("board-short:hidden");
    }
    rerender(
      <BoardBottomRow side="left" column>
        <ThumbDock />
      </BoardBottomRow>
    );
    expect(dock()).toHaveAttribute(DOCK_COLUMN_ATTR, "right");
    expect(dock()).toHaveAttribute("data-board-chrome", "right");
    expect(dock().style.right).toBe(`calc(-1 * var(${dockColumnRoomVar("right")}, 0px))`);
  });

  it("is a commenter's column too", () => {
    render(
      <BoardBottomRow side={null} column>
        <ThumbDock commenter />
      </BoardBottomRow>
    );
    expect(dock()).toHaveAccessibleName("Commenting");
    expect(dock()).toHaveAttribute("aria-orientation", "vertical");
    expect(dock()).toHaveAttribute(DOCK_COLUMN_ATTR, "left");
  });

  it("is the row it was otherwise", () => {
    render(
      <BoardBottomRow side="right">
        <ThumbDock />
      </BoardBottomRow>
    );
    expect(dock()).not.toHaveAttribute("aria-orientation");
    expect(dock()).not.toHaveAttribute(DOCK_COLUMN_ATTR);
    expect(dock()).toHaveAttribute("data-board-chrome", "bottom");
    expect(dock()).not.toHaveClass("absolute", "flex-col");
    expect(dock().getAttribute("style")).toBeNull();
  });
});

describe("CanvasClient held sideways", () => {
  const realMatchMedia = window.matchMedia;
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  const realScrollTo = window.scrollTo;
  const restores: Array<() => void> = [];
  let corner: AmrCorner;

  /** Whether the screen itself says it is held sideways (most tests: yes). */
  let screenLandscape = true;

  /** A matching media list: a compact board on a touch screen, held sideways. */
  function list(media: string): MediaQueryList {
    const matches =
      media === COMPACT_BOARD_MEDIA ||
      media === "(pointer: coarse)" ||
      (media === "(orientation: landscape)" && screenLandscape);
    return {
      matches,
      media,
      // Nothing changes while a test runs.
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    } as unknown as MediaQueryList;
  }

  /** Gives the stage a `w` x `h` phone's board, and the column the box it would have. */
  function layOut(w: number, h: number) {
    window.innerWidth = w;
    window.innerHeight = h;
    const stageW = w;
    const stageH = stageOf(h);
    const isStage = (el: Element) =>
      el.classList.contains("board-stage") && !el.hasAttribute("data-board-portal-host");
    const size = (name: "clientWidth" | "clientHeight", value: number) => {
      const real = Object.getOwnPropertyDescriptor(Element.prototype, name)!;
      Object.defineProperty(Element.prototype, name, {
        configurable: true,
        get(this: Element) {
          return isStage(this) ? value : real.get!.call(this);
        },
      });
      restores.push(() => Object.defineProperty(Element.prototype, name, real));
    };
    size("clientWidth", stageW);
    size("clientHeight", stageH);
    const realRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const at = (left: number, top: number, width: number, height: number) =>
        ({
          x: left,
          y: top,
          left,
          top,
          width,
          height,
          right: left + width,
          bottom: top + height,
          toJSON: () => ({}),
        }) as DOMRect;
      if (isStage(this)) return at(0, HEADER, stageW, stageH);
      const side = this.getAttribute(DOCK_COLUMN_ATTR);
      if (side === "left" || side === "right") {
        const box = columnBox(stageW, stageH, side);
        return at(box.left, HEADER + box.top, box.right - box.left, box.bottom - box.top);
      }
      return realRect.call(this);
    };
    restores.push(() => {
      Element.prototype.getBoundingClientRect = realRect;
    });
  }

  beforeEach(() => {
    corner = useMascotStore.getState().corner;
    window.matchMedia = list as typeof window.matchMedia;
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });
  afterEach(() => {
    cleanup();
    screenLandscape = true;
    while (restores.length) restores.pop()!();
    window.matchMedia = realMatchMedia;
    window.innerWidth = realW;
    window.innerHeight = realH;
    window.scrollTo = realScrollTo;
    useMascotStore.setState({ corner });
    const root = document.documentElement;
    root.removeAttribute(BOARD_COMPACT_ATTR);
    root.style.overflow = "";
    root.style.overscrollBehavior = "";
  });

  async function stage() {
    return (await screen.findByTestId("whiteboard")).parentElement as HTMLElement;
  }

  for (const { w, h } of PHONES) {
    it(`at ${w} x ${h}: the dock's column stays inside the board, the pill keeps the row`, async () => {
      useMascotStore.setState({ corner: "bottomRight" });
      layOut(w, h);
      render(<CanvasClient />);
      const board = await stage();
      // The board is the size container the column's height queries read.
      expect(board).toHaveClass(...BOARD_SIZE_CONTAINER.split(" "));
      const dock = within(board).getByRole("toolbar", { name: "Board tools" });
      expect(dock).toHaveAttribute(DOCK_COLUMN_ATTR, "left");
      expect(dock).toHaveAttribute("aria-orientation", "vertical");
      expect(dock).toHaveAttribute("data-board-chrome", "left");
      expect(dock).toHaveClass("absolute", "bottom-0", "flex-col");
      // The pill keeps the bottom row, by Amr.
      const pill = within(board).getByTestId("utility-pill");
      expect(pill).toHaveAttribute("data-board-chrome", "bottom");
      const row = pill.parentElement!;
      expect(row).toHaveAttribute("data-board-dock-row");
      expect(dock.parentElement).toBe(row);
      expect(board.style.getPropertyValue("--board-row-right")).toBe("var(--board-amr-reserve)");
      expect(board.style.getPropertyValue("--board-row-left")).toBe(
        `calc(0.5rem + var(${dockColumnRoomVar("left")}, 0px))`
      );
      // The column's room, measured: the row (and the status slot and
      // tips, which keep to its box) start past it, and the column steps
      // back out by as much, to the board's edge.
      const box = columnBox(w, stageOf(h), "left");
      expect(board.style.getPropertyValue(dockColumnRoomVar("left"))).toBe(
        `calc(${box.right - box.left}px + 0.5rem)`
      );
      expect(dock.style.left).toBe(`calc(-1 * var(${dockColumnRoomVar("left")}, 0px))`);
      // A side sheet on its side starts 8 px past it.
      const root = document.documentElement;
      expect(root.style.getPropertyValue(DOCK_SHEET_LEFT_VAR)).toBe(`${box.right + 8}px`);
      expect(root.style.getPropertyValue(DOCK_SHEET_RIGHT_VAR)).toBe("");
      // The app's sidebar stays off while the board is compact.
      expect(root).toHaveAttribute(BOARD_COMPACT_ATTR);
    });
  }

  it("mirrors the column to the right with Amr parked bottom-left", async () => {
    useMascotStore.setState({ corner: "bottomLeft" });
    layOut(812, 375);
    render(<CanvasClient />);
    const board = await stage();
    const dock = within(board).getByRole("toolbar", { name: "Board tools" });
    expect(dock).toHaveAttribute(DOCK_COLUMN_ATTR, "right");
    expect(board.style.getPropertyValue("--board-row-left")).toBe("var(--board-amr-reserve)");
    const box = columnBox(812, stageOf(375), "right");
    expect(document.documentElement.style.getPropertyValue(DOCK_SHEET_RIGHT_VAR)).toBe(
      `${812 - box.left + 8}px`
    );
  });

  it("opens its sheets beside the column where the screen is a little taller than wide", async () => {
    // A split screen's top half: 360 x 372 says portrait, but the board
    // under the header is 360 x 316, wider than tall, so the dock is a
    // column. A bottom sheet would cover the column's slots.
    useMascotStore.setState({ corner: "bottomRight" });
    screenLandscape = false;
    layOut(360, 372);
    render(<CanvasClient />);
    const board = await stage();
    const dock = within(board).getByRole("toolbar", { name: "Board tools" });
    expect(dock).toHaveAttribute(DOCK_COLUMN_ATTR, "left");
    expect(useBoardChromeStore.getState().dockColumn).toBe(true);
    act(() => useBoardChromeStore.getState().openSheet("tools"));
    const sheet = await screen.findByRole("dialog", { name: "Tools" });
    expect(sheet.closest("[data-sheet-placement]")).toHaveAttribute("data-sheet-placement", "left");
  });

  it("takes the column's room back off when the board goes", async () => {
    layOut(812, 375);
    const { unmount } = render(<CanvasClient />);
    await stage();
    unmount();
    const root = document.documentElement;
    expect(root.style.getPropertyValue(DOCK_SHEET_LEFT_VAR)).toBe("");
    expect(root.style.getPropertyValue(DOCK_SHEET_RIGHT_VAR)).toBe("");
  });
});

describe("the selection bar held sideways", () => {
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  afterEach(() => {
    cleanup();
    h.edit = null;
    useCanvasStore.setState({ selection: [] });
    window.innerWidth = realW;
    window.innerHeight = realH;
  });

  it("keeps the bottom row, in its flow, clear of Amr as the dock's row is", () => {
    // Something selected, and a board to act on it (every action a no-op).
    h.edit = new Proxy({}, { get: () => () => {} });
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "s1", boardId: "b-landscape" })],
    });
    useCanvasStore.setState({ selection: ["s1"] });
    render(
      <BoardBottomRow side="right" column>
        <SelectionActionBar />
      </BoardBottomRow>
    );
    const bar = screen.getByRole("toolbar", { name: "Selection" });
    const row = bar.parentElement!;
    expect(row).toHaveAttribute("data-board-dock-row");
    // Not a column: a row along the board's bottom edge, its box the row's
    // (the stage's --board-row-*, Amr's reserve on his side).
    expect(bar).not.toHaveAttribute(DOCK_COLUMN_ATTR);
    expect(bar).not.toHaveClass("absolute", "flex-col");
    expect(bar).toHaveAttribute("data-board-chrome", "bottom");
    expect(row.style.right).toBe("var(--board-row-right, 0.5rem)");
    expect(row.style.left).toBe("var(--board-row-left, 0.5rem)");
  });

  it("gets the column's room back: none is kept while the dock isn't there", () => {
    window.innerWidth = 812;
    window.innerHeight = 375;
    const stage = document.createElement("div");
    Object.defineProperty(stage, "clientWidth", { value: 812 });
    Object.defineProperty(stage, "clientHeight", { value: stageOf(375) });
    stage.style.setProperty(dockColumnRoomVar("left"), "calc(54px + 0.5rem)");
    document.documentElement.style.setProperty(DOCK_SHEET_LEFT_VAR, "70px");
    document.body.appendChild(stage);
    const { unmount } = renderHook(() =>
      useBoardBottomRow(
        { current: stage },
        { compact: true, active: true, corner: "bottomRight", mounted: true }
      )
    );
    try {
      expect(stage.style.getPropertyValue(dockColumnRoomVar("left"))).toBe("");
      expect(document.documentElement.style.getPropertyValue(DOCK_SHEET_LEFT_VAR)).toBe("");
    } finally {
      unmount();
      stage.remove();
    }
  });
});

describe("the row put away held sideways", () => {
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  afterEach(() => {
    window.innerWidth = realW;
    window.innerHeight = realH;
    document.documentElement.style.removeProperty(DOCK_SHEET_LEFT_VAR);
  });

  it("gives the column's room back while the row is hidden, and keeps what stands on the row", async () => {
    // A sticky placed from the column opens to be edited: the row (the
    // column in it) is hidden for the edit bar in the same commit, so the
    // column is never measured gone.
    window.innerWidth = 812;
    window.innerHeight = 375;
    const stage = document.createElement("div");
    Object.defineProperty(stage, "clientWidth", { value: 812 });
    Object.defineProperty(stage, "clientHeight", { value: stageOf(375) });
    const row = document.createElement("div");
    row.setAttribute("data-board-dock-row", "");
    const column = document.createElement("div");
    column.setAttribute(DOCK_COLUMN_ATTR, "left");
    // Laid out until the row is hidden, then no box.
    const box = columnBox(812, stageOf(375), "left");
    column.getBoundingClientRect = () =>
      (row.hasAttribute("data-row-hidden")
        ? { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }
        : {
            left: box.left,
            right: box.right,
            top: box.top,
            bottom: box.bottom,
            width: box.right - box.left,
            height: box.bottom - box.top,
          }) as DOMRect;
    row.append(column);
    stage.append(row);
    document.body.appendChild(stage);
    const root = document.documentElement;
    const { unmount } = renderHook(() =>
      useBoardBottomRow(
        { current: stage },
        { compact: true, active: true, corner: "bottomRight", mounted: true }
      )
    );
    try {
      expect(stage.style.getPropertyValue(dockColumnRoomVar("left"))).not.toBe("");
      expect(root.style.getPropertyValue(DOCK_SHEET_LEFT_VAR)).toBe(`${box.right + 8}px`);
      const room = stage.style.getPropertyValue("--board-dock-room");
      const chrome = stage.style.getPropertyValue("--board-chrome-bottom");
      await act(async () => {
        row.setAttribute("data-row-hidden", "");
        await new Promise((r) => setTimeout(r, 50));
      });
      // The edit bar and a side sheet take the board's edge back...
      expect(stage.style.getPropertyValue(dockColumnRoomVar("left"))).toBe("");
      expect(root.style.getPropertyValue(DOCK_SHEET_LEFT_VAR)).toBe("");
      // ...while the status slot keeps the room it stood on.
      expect(stage.style.getPropertyValue("--board-dock-room")).toBe(room);
      expect(stage.style.getPropertyValue("--board-chrome-bottom")).toBe(chrome);
    } finally {
      unmount();
      stage.remove();
    }
  });
});

describe("side sheets held sideways", () => {
  it("open away from Amr, past the dock's column", () => {
    expect(sheetPlacement(true, true, "bottomRight")).toBe("left");
    expect(sheetPlacement(true, true, "topRight")).toBe("left");
    expect(sheetPlacement(true, true, "bottomLeft")).toBe("right");
    expect(sideSheetEdge("left")).toEqual({
      left: `max(var(--app-rail, 0px), var(${DOCK_SHEET_LEFT_VAR}, 0px))`,
      // Off the screen's edge, the border and corners of its inner side.
      borderLeftWidth: `min(1px, var(${DOCK_SHEET_LEFT_VAR}, 0px))`,
      borderTopLeftRadius: `min(0.75rem, var(${DOCK_SHEET_LEFT_VAR}, 0px))`,
      borderBottomLeftRadius: `min(0.75rem, var(${DOCK_SHEET_LEFT_VAR}, 0px))`,
      // Clear of the notch only by what the column doesn't already clear.
      paddingLeft: `max(0px, calc(env(safe-area-inset-left, 0px) - var(${DOCK_SHEET_LEFT_VAR}, 0px)))`,
    });
    expect(sideSheetEdge("right")).toMatchObject({
      right: `var(${DOCK_SHEET_RIGHT_VAR}, 0px)`,
      borderRightWidth: `min(1px, var(${DOCK_SHEET_RIGHT_VAR}, 0px))`,
      paddingRight: `max(0px, calc(env(safe-area-inset-right, 0px) - var(${DOCK_SHEET_RIGHT_VAR}, 0px)))`,
    });
  });

  it("are narrower by the room they keep past the column, so they reach no nearer Amr", () => {
    expect(sideSheetWidth("left", "full")).toBe(
      `min(28rem, calc(70vw - var(${DOCK_SHEET_LEFT_VAR}, 0px)))`
    );
    expect(sideSheetWidth("right", "half")).toBe(
      `min(22rem, calc(50vw - var(${DOCK_SHEET_RIGHT_VAR}, 0px)))`
    );
    expect(sideSheetWidth("left", "peek")).toBe(
      `min(18rem, calc(45vw - var(${DOCK_SHEET_LEFT_VAR}, 0px)))`
    );
    // The far edge, px, of a sheet `room` px off the edge on a w-wide
    // screen at a `rem` root: its width as the CSS above lays out.
    const farEdge = (w: number, room: number, capRem: number, share: number, rem = REM) =>
      room + Math.min(capRem * rem, share * w - room);
    // 640 x 360, the column ending about 62 px in: the full sheet ends at
    // 448 px, as a flush one did, clear of Amr's figure from 500 px.
    const amrLeft = (w: number) => w - 8 - 132;
    expect(farEdge(640, 70, 28, 0.7)).toBe(448);
    expect(farEdge(640, 70, 28, 0.7)).toBeLessThan(amrLeft(640));
    // 667 x 375 at 110% and 125% text: still clear of him.
    expect(farEdge(667, 76, 28, 0.7, 17.6)).toBeLessThan(amrLeft(667));
    expect(farEdge(667, 80, 28, 0.7, 20)).toBeLessThan(amrLeft(667));
    // And no sheet reaches past its share of the screen, the furthest a
    // flush one could (which, at 70% of it, is clear of Amr from 640 px).
    for (const [w, room] of [
      [640, 70],
      [667, 76],
      [812, 114],
    ]) {
      for (const [cap, share] of [
        [28, 0.7],
        [22, 0.5],
        [18, 0.45],
      ]) {
        expect(farEdge(w, room, cap, share)).toBeLessThanOrEqual(share * w + 0.001);
        expect(share * w).toBeLessThan(amrLeft(w));
      }
    }
  });
});

describe("the edit bar held sideways", () => {
  it("is lifted no higher than the board's top bar allows", () => {
    // A 319 px board, its top bar reaching 52 px in, a 56 px bar.
    expect(editBarMaxLift(319, 52, 56)).toBe(207);
    // No room at all: it stands on the board's edge.
    expect(editBarMaxLift(100, 52, 56)).toBe(0);
  });

  it("stays on the board, under its top bar, over a keyboard taller than the board's visible part", () => {
    const restore: Array<() => void> = [];
    const define = (target: object, name: string, desc: PropertyDescriptor) => {
      const real = Object.getOwnPropertyDescriptor(target, name);
      Object.defineProperty(target, name, { configurable: true, ...desc });
      restore.push(() =>
        real ? Object.defineProperty(target, name, real) : Reflect.deleteProperty(target, name)
      );
    };
    const rect = (top: number, bottom: number, width = 812) =>
      ({
        x: 0,
        y: top,
        left: 0,
        top,
        right: width,
        bottom,
        width,
        height: bottom - top,
      }) as DOMRect;
    try {
      // An 812 x 375 page, its board from 56 down; 255 px of keyboard.
      define(document.documentElement, "clientHeight", { value: 375 });
      define(window, "visualViewport", {
        value: {
          height: 120,
          offsetTop: 0,
          scale: 1,
          addEventListener: () => {},
          removeEventListener: () => {},
        },
      });
      // The bar, laid out 56 px tall.
      define(HTMLElement.prototype, "offsetHeight", {
        get(this: HTMLElement) {
          return this.getAttribute("aria-label") === "Editing" ? 56 : 0;
        },
      });
      const viewport = document.createElement("div");
      viewport.getBoundingClientRect = () => rect(56, 375);
      Object.defineProperty(viewport, "clientHeight", { value: 319 });
      // The top bar, reaching 52 px into the board.
      const topBar = document.createElement("div");
      topBar.setAttribute("data-board-chrome", "top");
      topBar.getBoundingClientRect = () => rect(64, 108, 796);
      viewport.append(topBar);
      document.body.append(viewport);
      restore.push(() => viewport.remove());
      render(
        <EditAccessoryBar
          viewportRef={{ current: viewport }}
          onDone={() => {}}
          onStyle={() => {}}
        />
      );
      const box = screen.getByRole("toolbar", { name: "Editing" }).parentElement!;
      // 8 px over the keyboard would be 263 px up, out past the top bar:
      // it stops under it instead (319 - 52 - 56 - 4).
      expect(box.style.bottom).toBe("max(var(--board-row-bottom, 0.5rem), 207px)");
      // Clear of Amr as the row is.
      expect(box.style.right).toBe("var(--board-row-right, 0.5rem)");
    } finally {
      cleanup();
      while (restore.length) restore.pop()!();
    }
  });
});
