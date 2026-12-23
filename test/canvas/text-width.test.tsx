/**
 * A text box as wide as its text (Canvas UX audit, Text's row). One placed
 * with a click starts at the pointer and takes the width of what's typed,
 * its centre or right edge staying put when it's aligned there; it wraps
 * past a limit, or once a side is pulled. A box drawn with a drag keeps
 * the width it was drawn.
 *
 * jsdom lays nothing out: a character is half the font size wide here, a
 * line 1.5 times the font size tall.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { textFixture } from "./object-fixtures";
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
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { askTextHeight, resetTextHeightAsksForTest } from "@/app/(tools)/canvas/lib/text-height";
import {
  alignedX,
  autoTextMax,
  clickedTextBox,
  measuredTextBox,
} from "@/app/(tools)/canvas/lib/text-width";
import { DEFAULT_TOOL_STYLES } from "@/app/(tools)/canvas/lib/tool-styles";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import type { WhiteboardObject, WhiteboardText } from "@/lib/stores/workspace-types";

const BOARD = "board-text-width";

let restore: (() => void)[] = [];
/** A text box's own size for its text, as the browser would lay it out. */
function modelLayout() {
  const size = (el: HTMLElement) => {
    const font = parseFloat(el.style.fontSize);
    const line = (el.textContent ?? "").length * font * 0.5;
    const auto = el.style.width === "max-content";
    const max = auto ? parseFloat(el.style.maxWidth) : parseFloat(el.style.width);
    const w = auto ? Math.max(parseFloat(el.style.minWidth) || 0, Math.min(line, max)) : max;
    return { w, h: Math.max(1, Math.ceil(line / max)) * font * 1.5 };
  };
  for (const [prop, side] of [
    ["offsetWidth", "w"],
    ["offsetHeight", "h"],
  ] as const) {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
    Object.defineProperty(HTMLElement.prototype, prop, {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.canvasObjectKind === "text" ? size(this)[side] : 0;
      },
    });
    restore.push(() => {
      if (own) Object.defineProperty(HTMLElement.prototype, prop, own);
      else Reflect.deleteProperty(HTMLElement.prototype, prop);
    });
  }
}

const board = () => screen.getByRole("application");
const texts = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardText => o.type === "text"
  );
const auto = (extra: Partial<WhiteboardText> = {}) =>
  textFixture({
    id: "t1",
    boardId: BOARD,
    x: 100,
    y: 100,
    w: 101,
    h: 30,
    fontSize: 20,
    content: "Ten chars.",
    autoWidth: true,
    ...extra,
  });

beforeEach(() => {
  restore = [stubBoardLayout()];
  modelLayout();
  localStorage.clear();
  resetTextHeightAsksForTest();
  useWorkspaceStore.setState({ whiteboardObjects: [] as WhiteboardObject[] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drawing: null,
    resize: null,
    drag: null,
    toolStyles: DEFAULT_TOOL_STYLES,
    tagFilter: [],
    presentationFrameIndex: null,
  });
});
afterEach(() => {
  cleanup();
  restore.forEach((r) => r());
  useCanvasStore.setState({ tool: "select" });
});

describe("the sums", () => {
  it("starts at the click, a caret wide, on its line", () => {
    expect(clickedTextBox({ x: 50, y: 80 }, 20)).toEqual({ x: 50, y: 65, w: 30, h: 30 });
  });

  it("wraps past a limit that a title's size stretches", () => {
    expect(autoTextMax(14)).toBe(640);
    expect(autoTextMax(40)).toBe(1120);
  });

  it("keeps the edge or the middle its text is set to", () => {
    expect(alignedX({ x: 100, w: 100 }, 200)).toBe(100);
    expect(alignedX({ x: 100, w: 100, align: "center" }, 200)).toBe(50);
    expect(alignedX({ x: 100, w: 100, align: "right" }, 200)).toBe(0);
  });

  it("writes only a size that moved, and a copy's only when it grew", () => {
    const o = { w: 100, h: 30 };
    expect(measuredTextBox(o, { w: 101, h: 30 }, "fit")).toBeNull();
    expect(measuredTextBox(o, { w: 60, h: 30 }, "fit")).toEqual({ w: 60, h: 30 });
    expect(measuredTextBox(o, { w: 60, h: 30 }, "grow")).toBeNull();
    expect(measuredTextBox(o, { w: 60, h: 60 }, "grow")).toEqual({ w: 100, h: 60 });
  });

  it("is a field a peer's validator takes, as a boolean only", () => {
    expect(isValidObject(auto())).toBe(true);
    expect(isValidObject({ ...auto(), autoWidth: "yes" } as never)).toBe(false);
  });
});

describe("an auto box, drawn", () => {
  it("is its text's width, never under the one saved, and measures itself when asked", () => {
    const onTextMeasured = vi.fn();
    const { container, rerender } = render(
      <ObjectRenderer object={auto()} selected={false} onTextMeasured={onTextMeasured} />
    );
    const el = container.querySelector('[data-canvas-object-id="t1"]') as HTMLElement;
    expect(el.style.width).toBe("max-content");
    expect(el.style.minWidth).toBe("101px");
    expect(el.style.maxWidth).toBe("640px");
    // A peer's version: nothing measured.
    rerender(
      <ObjectRenderer
        object={auto({ version: 2, content: "Twenty characters, ok" })}
        selected={false}
        onTextMeasured={onTextMeasured}
      />
    );
    expect(onTextMeasured).not.toHaveBeenCalled();
    askTextHeight("t1", 3);
    rerender(
      <ObjectRenderer
        object={auto({ version: 3, content: "Twenty characters ok" })}
        selected={false}
        onTextMeasured={onTextMeasured}
      />
    );
    expect(onTextMeasured).toHaveBeenCalledExactlyOnceWith("t1", 30, 201);
  });
});

describe("on the board", () => {
  it("a click's text is one, and a drag's keeps the width it was drawn", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ tool: "text" }));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 200, 200));
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 200));
    expect(texts()[0]).toMatchObject({ x: 200, y: 185, autoWidth: true });
    act(() => useCanvasStore.setState({ editingObjectId: null, tool: "text", selection: [] }));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 300, 300));
    fireEvent(board(), pointerAt("pointermove", "mouse", 420, 350));
    fireEvent(board(), pointerAt("pointerup", "mouse", 420, 350));
    const drawn = texts().find((t) => t.x === 300)!;
    expect(drawn).toMatchObject({ w: 120 });
    expect(drawn.autoWidth).toBeUndefined();
  });

  it("pulling its side gives it that width; pulling its foot leaves it auto", () => {
    useWorkspaceStore.setState({
      whiteboardObjects: [auto({ w: 201, content: "Twenty characters ok" })],
    });
    useCanvasStore.setState({ selection: ["t1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const pull = (side: "e" | "s", dx: number, dy: number) => {
      const handle = document.querySelector(`[data-resize-handle="${side}"]`)!;
      fireEvent(handle, pointerAt("pointerdown", "mouse", 200, 115));
      fireEvent(board(), pointerAt("pointermove", "mouse", 200 + dx, 115 + dy));
      fireEvent(board(), pointerAt("pointerup", "mouse", 200 + dx, 115 + dy));
    };
    pull("s", 0, 40);
    expect(texts()[0]).toMatchObject({ autoWidth: true, w: 201 });
    pull("e", -30, 0);
    expect(texts()[0].autoWidth).toBeUndefined();
    expect(texts()[0].w).toBe(171);
  });
});
