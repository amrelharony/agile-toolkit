/**
 * The Highlighter (Canvas round 2, PR 12): a pen stroke drawn see-through
 * (`opacity` 0.35), 12, 20 or 32 px wide, so the text under it shows. The
 * new field is optional and checked by the validator (0.1 to 1), so a
 * client from before it takes the stroke and draws it opaque. Its colour
 * and width are its own remembered style, and a highlighter stroke's bar
 * shows its own widths and colours.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { freehandFixture, stickyFixture, tableFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BAR_BUDGET } from "@/app/(tools)/canvas/components/property-sections";
import { HIGHLIGHTER_WIDTHS } from "@/app/(tools)/canvas/components/property-sections/shared";
import { ERASING_OPACITY } from "@/app/(tools)/canvas/components/objects/freehand-object";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { makeHighlighterDraft } from "@/app/(tools)/canvas/lib/create-object";
import {
  DEFAULT_TOOL_STYLES,
  HIGHLIGHTER_DEFAULTS,
  HIGHLIGHTER_OPACITY,
  isHighlighterStroke,
  readToolStyles,
  rememberedStyle,
  styleKindOf,
} from "@/app/(tools)/canvas/lib/tool-styles";
import { selectToolStyles, useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardFreehand, WhiteboardObject } from "@/lib/stores/workspace-types";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { exportSvg } from "@/lib/whiteboard/export";

const BOARD = "board-highlighter";

const highlight = (extra: Partial<WhiteboardFreehand> = {}) =>
  freehandFixture({
    id: "hl",
    boardId: BOARD,
    points: [100, 100, 300, 100],
    x: 100,
    y: 100,
    w: 200,
    h: 0.5,
    stroke: HIGHLIGHTER_DEFAULTS.color,
    strokeWidth: 20,
    opacity: HIGHLIGHTER_OPACITY,
    ...extra,
  });

afterEach(() => cleanup());

describe("a highlighter stroke", () => {
  it("is a pen stroke at 35%, with no pressures, in the Highlighter's style", () => {
    const draft = makeHighlighterDraft(
      { boardId: BOARD, z: 4 },
      { x: 10, y: 20 },
      {
        color: "#34d399",
        width: 32,
      }
    );
    expect(draft).toMatchObject({
      type: "freehand",
      points: [10, 20],
      stroke: "#34d399",
      strokeWidth: 32,
      opacity: 0.35,
    });
    expect(draft).not.toHaveProperty("pressures");
    expect(isHighlighterStroke(draft)).toBe(true);
    expect(isHighlighterStroke(freehandFixture())).toBe(false);
    expect(styleKindOf(draft)).toBe("highlighter");
    expect(styleKindOf(freehandFixture())).toBe("pen");
    // The Highlighter's default: a marker yellow, 20 px.
    expect(DEFAULT_TOOL_STYLES.highlighter).toEqual({ color: "#facc15", width: 20 });
  });

  it("passes the validator with an opacity of 0.1 to 1, and fails with any other", () => {
    for (const opacity of [0.1, 0.35, 1, undefined]) {
      expect(isValidObject(highlight({ opacity })), String(opacity)).toBe(true);
    }
    for (const opacity of [0, 0.05, 1.5, Number.NaN, "0.35" as unknown as number]) {
      expect(isValidObject(highlight({ opacity })), String(opacity)).toBe(false);
    }
  });

  it("draws its ink at its opacity, and fades while the Eraser's drag crosses it", () => {
    const { container, rerender } = render(
      <ObjectRenderer object={highlight()} selected={false} />
    );
    const ink = () => container.querySelector("path:not([data-thin-hit])") as SVGPathElement;
    expect(ink()).toHaveAttribute("opacity", "0.35");
    const el = () => container.querySelector('[data-canvas-object-id="hl"]') as HTMLElement;
    expect(el().style.opacity).toBe("1");
    rerender(<ObjectRenderer object={highlight()} selected={false} erasing />);
    expect(el().style.opacity).toBe(String(ERASING_OPACITY));
    // A Pen stroke's ink has no opacity of its own.
    rerender(<ObjectRenderer object={freehandFixture({ id: "p" })} selected={false} />);
    expect(container.querySelector("path:not([data-thin-hit])")).not.toHaveAttribute("opacity");
  });

  it("exports at its opacity in an SVG", () => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    exportSvg({ id: BOARD, name: "Retro" } as never, [highlight(), freehandFixture({ id: "p" })]);
    click.mockRestore();
    const svg = decodeURIComponent(href);
    expect(svg.match(/opacity="0.35"/g)).toHaveLength(1);
  });

  it("teaches the Highlighter its colour and width, and a saved copy keeps them", () => {
    expect(
      rememberedStyle([highlight()], [{ id: "hl", patch: { strokeWidth: 32 } as never }])
    ).toEqual({ kind: "highlighter", style: { width: 32 } });
    // A pen stroke and a highlight together teach neither.
    expect(
      rememberedStyle(
        [highlight(), freehandFixture({ id: "p" })],
        [
          { id: "hl", patch: { stroke: "#34d399" } as never },
          { id: "p", patch: { stroke: "#34d399" } as never },
        ]
      )
    ).toBeNull();
    const saved = readToolStyles({ highlighter: { color: "#f472b6", width: 12 } }, {});
    expect(saved.highlighter).toEqual({ color: "#f472b6", width: 12 });
    // An older copy, with none: the default.
    expect(readToolStyles({ pen: { color: "#f87171", width: 5 } }, {}).highlighter).toEqual(
      DEFAULT_TOOL_STYLES.highlighter
    );
  });
});

describe("a highlighter stroke's bar", () => {
  it("offers the Highlighter's widths, its own pressed, within the pen stroke's budget", () => {
    const onPatch = vi.fn();
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={[highlight()]}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={onPatch}
        />
      </BoardPortalHost>
    );
    const widths = screen.getByRole("group", { name: "Stroke width" });
    const names = Array.from(widths.querySelectorAll("button")).map((b) =>
      b.getAttribute("aria-label")
    );
    expect(names).toEqual(HIGHLIGHTER_WIDTHS.map((w) => `Stroke width ${w}`));
    expect(screen.getByRole("button", { name: "Stroke width 20" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: "Stroke width 32" }));
    expect(onPatch).toHaveBeenCalledWith([{ id: "hl", patch: { strokeWidth: 32 } }]);
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    const stops = bar.querySelectorAll('button:not([tabindex="-1"]), [tabindex="0"]');
    expect(stops.length).toBeLessThanOrEqual(BAR_BUDGET.freehand);
  });
});

// ─── On the board ──────────────────────────────────────────────────────

const board = () => screen.getByRole("application");
const strokes = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardFreehand => o.boardId === BOARD && o.type === "freehand"
  );

function draw(pointerType: string, x: number, y: number, init: PointerEventInit = {}) {
  fireEvent(board(), pointerAt("pointerdown", pointerType, x, y, init));
  for (let i = 1; i <= 5; i++) {
    fireEvent(board(), pointerAt("pointermove", pointerType, x + i * 20, y + i * 4, init));
  }
  fireEvent(board(), pointerAt("pointerup", pointerType, x + 100, y + 20, init));
}

describe("the Highlighter on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
    useWorkspaceStore.setState({ whiteboardObjects: [] as WhiteboardObject[] });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drawing: null,
      toolStyles: DEFAULT_TOOL_STYLES,
      tagFilter: [],
      presentationFrameIndex: null,
    });
  });
  afterEach(() => {
    restoreLayout();
    useCanvasStore.setState({ tool: "select" });
  });

  it("is armed by I, and a mouse's stroke is see-through, selected, and back to Select", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "i" });
    expect(useCanvasStore.getState().tool).toBe("highlighter");
    draw("mouse", 100, 100);
    expect(strokes()).toHaveLength(1);
    expect(strokes()[0]).toMatchObject({
      opacity: 0.35,
      stroke: "#facc15",
      strokeWidth: 20,
    });
    expect(useCanvasStore.getState()).toMatchObject({
      tool: "select",
      selection: [strokes()[0].id],
    });
  });

  it("marks a sticky's text from a mouse's press on it, never selecting or moving the sticky", () => {
    const note = stickyFixture({ id: "note", boardId: BOARD, x: 80, y: 80, w: 200, h: 120, z: 2 });
    useWorkspaceStore.setState({ whiteboardObjects: [note] as WhiteboardObject[] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "i" });
    const el = document.querySelector('[data-canvas-object-id="note"]') as HTMLElement;
    fireEvent(el, pointerAt("pointerdown", "mouse", 100, 120));
    for (let i = 1; i <= 5; i++) {
      fireEvent(board(), pointerAt("pointermove", "mouse", 100 + i * 30, 122));
    }
    fireEvent(board(), pointerAt("pointerup", "mouse", 250, 122));
    expect(strokes()).toHaveLength(1);
    expect(strokes()[0]).toMatchObject({ opacity: 0.35, strokeWidth: 20 });
    const after = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "note")!;
    expect({ x: after.x, y: after.y }).toEqual({ x: 80, y: 80 });
    // A mouse's Highlighter is one-shot, as the Pen is: back on Select,
    // with the new mark (not the sticky) selected.
    expect(useCanvasStore.getState()).toMatchObject({
      tool: "select",
      selection: [strokes()[0].id],
    });
  });

  it("marks a table row from a mouse's or a stylus's press on a cell, never selecting or opening it", () => {
    const table = tableFixture({ id: "tbl", boardId: BOARD, x: 80, y: 80, w: 300, h: 120, z: 2 });
    useWorkspaceStore.setState({ whiteboardObjects: [table] as WhiteboardObject[] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "i" });
    const cell = () => document.querySelector('[data-canvas-object-id="tbl"] td') as HTMLElement;
    const across = (pointerType: string, y: number) => {
      fireEvent(cell(), pointerAt("pointerdown", pointerType, 100, y));
      for (let i = 1; i <= 5; i++) {
        fireEvent(board(), pointerAt("pointermove", pointerType, 100 + i * 50, y + 2));
      }
      fireEvent(board(), pointerAt("pointerup", pointerType, 350, y + 2));
    };
    across("mouse", 150);
    expect(strokes()).toHaveLength(1);
    expect(strokes()[0]).toMatchObject({ opacity: 0.35, strokeWidth: 20 });
    // The mouse's is one-shot: back on Select, with its mark selected.
    expect(useCanvasStore.getState()).toMatchObject({
      tool: "select",
      selection: [strokes()[0].id],
    });
    // A stylus's stays on, and marks the next row the same way.
    act(() => useCanvasStore.setState({ tool: "highlighter", selection: [] }));
    across("pen", 170);
    expect(strokes()).toHaveLength(2);
    expect(useCanvasStore.getState()).toMatchObject({ tool: "highlighter", selection: [] });
    // The table never moved, and no cell of it opened.
    const after = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "tbl")!;
    expect({ x: after.x, y: after.y }).toEqual({ x: 80, y: 80 });
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("stays on for a finger, takes its remembered style, and a pen's stroke has no pressures", () => {
    act(() =>
      useCanvasStore.getState().rememberStyle("highlighter", { color: "#f472b6", width: 32 })
    );
    expect(selectToolStyles(useCanvasStore.getState()).highlighter).toEqual({
      color: "#f472b6",
      width: 32,
    });
    useCanvasStore.setState({ tool: "highlighter" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    draw("touch", 100, 100);
    draw("pen", 100, 300, { pressure: 0.8 });
    expect(strokes()).toHaveLength(2);
    for (const s of strokes()) {
      expect(s).toMatchObject({ opacity: 0.35, stroke: "#f472b6", strokeWidth: 32 });
      expect(s).not.toHaveProperty("pressures");
    }
    expect(useCanvasStore.getState()).toMatchObject({ tool: "highlighter", selection: [] });
  });
});
