import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  applyCanvasSnapshot,
  canvasSnapshot,
  selectToolStyles,
  useCanvasStore,
} from "@/app/(tools)/canvas/use-canvas-store";
import { useStylePatch } from "@/app/(tools)/canvas/hooks/use-style-patch";
import { useAddObjectAt } from "@/app/(tools)/canvas/hooks/use-add-object-at";
import {
  DEFAULT_TOOL_STYLES,
  readToolStyles,
  rememberedStyle,
} from "@/app/(tools)/canvas/lib/tool-styles";
import type { CanvasTool } from "@/app/(tools)/canvas/use-canvas-store";
import { setCanvasAuthorForTest } from "@/app/(tools)/canvas/lib/canvas-author";
import {
  freehandFixture,
  lineFixture,
  shapeFixture,
  stickyFixture,
  textFixture,
  timerFixture,
} from "./object-fixtures";

/**
 * Last style wins, per tool: a style picked for a selection of one kind
 * becomes that tool's next object's (use-style-patch → the canvas store's
 * toolStyles → lib/create-object). The store keeps the older single fields
 * (stickyColor, penColor, penWidth) beside it, so a canvas saved or synced
 * by an older client still loads, and an older client still reads ours.
 */

const initial = useCanvasStore.getState();
beforeEach(() => {
  useCanvasStore.setState(initial, true);
  setCanvasAuthorForTest(null);
});
afterEach(() => setCanvasAuthorForTest(null));

type Updates = { id: string; patch: Partial<WhiteboardObject> }[];

/** A patch through the property bar's onPatch, for `selection`. */
function patchThroughBar(selection: WhiteboardObject[], updates: Updates) {
  const onPatch = vi.fn<(u: Updates) => void>();
  const { result } = renderHook(() => useStylePatch(selection, onPatch));
  act(() => result.current(updates));
  expect(onPatch).toHaveBeenCalledWith(updates);
}

/** What a click with `tool` places now. */
function place(tool: CanvasTool): WhiteboardObject {
  const upsert = vi.fn<(obj: WhiteboardObject) => void>();
  const { result } = renderHook(() =>
    useAddObjectAt({
      boardId: "b1",
      tool,
      topZRef: { current: 0 },
      pickedDiagramShape: "",
      upsert,
      setTool: vi.fn(),
      setSelection: vi.fn(),
      setEditingObjectId: vi.fn(),
      pushSnapshot: vi.fn(),
      logActivity: vi.fn(),
    })
  );
  act(() => result.current(100, 100));
  expect(upsert).toHaveBeenCalledTimes(1);
  return upsert.mock.calls[0][0];
}

describe("a style picked on the bar", () => {
  it("is the next sticky's colour, size and font", () => {
    const a = stickyFixture({ id: "a" });
    patchThroughBar([a], [{ id: "a", patch: { color: "#a5f3fc" } }]);
    patchThroughBar([a], [{ id: "a", patch: { fontSize: 28 } }]);
    patchThroughBar([a], [{ id: "a", patch: { fontFamily: "Georgia, serif" } }]);
    expect(useCanvasStore.getState().stickyColor).toBe("#a5f3fc");
    expect(place("sticky")).toMatchObject({
      color: "#a5f3fc",
      fontSize: 28,
      fontFamily: "Georgia, serif",
    });
    // Auto and the default font are remembered too.
    patchThroughBar([a], [{ id: "a", patch: { fontSize: undefined, fontFamily: undefined } }]);
    const next = place("sticky");
    expect(next).not.toHaveProperty("fontSize");
    expect(next).not.toHaveProperty("fontFamily");
  });

  it("is the next shape's fill (or none), stroke and dash, whatever its kind", () => {
    const r = shapeFixture("rect", { id: "r" });
    const e = shapeFixture("ellipse", { id: "e" });
    patchThroughBar(
      [r, e],
      [
        { id: "r", patch: { fill: undefined, stroke: "#fca5a5" } },
        { id: "e", patch: { fill: undefined, stroke: "#fca5a5" } },
      ]
    );
    patchThroughBar([r], [{ id: "r", patch: { dashed: true, strokeWidth: 4 } }]);
    const made = place("diamond");
    expect(made).not.toHaveProperty("fill");
    expect(made).toMatchObject({ stroke: "#fca5a5", strokeWidth: 4, dashed: true });
  });

  it("is the next text's colour and size", () => {
    const t = textFixture({ id: "t" });
    patchThroughBar([t], [{ id: "t", patch: { color: "#00f0ff", fontSize: 40 } }]);
    expect(place("text")).toMatchObject({ color: "#00f0ff", fontSize: 40 });
  });

  it("is the line's and arrow's, and the Pen's (its stroke is the Pen's colour)", () => {
    const l = lineFixture("line", { id: "l" });
    patchThroughBar([l], [{ id: "l", patch: { stroke: "#fbbf24", dashed: true } }]);
    expect(selectToolStyles(useCanvasStore.getState()).line).toMatchObject({
      stroke: "#fbbf24",
      dashed: true,
    });
    const f = freehandFixture({ id: "f" });
    patchThroughBar([f], [{ id: "f", patch: { stroke: "#fca5a5", strokeWidth: 8 } }]);
    const s = useCanvasStore.getState();
    expect([s.penColor, s.penWidth]).toEqual(["#fca5a5", 8]);
    expect(s.toolStyles.pen).toEqual({ color: "#fca5a5", width: 8 });
  });

  it("isn't remembered for a mixed selection, a widget or an edit that isn't a style", () => {
    const before = selectToolStyles(useCanvasStore.getState());
    const sticky = stickyFixture({ id: "s" });
    const shape = shapeFixture("rect", { id: "r" });
    patchThroughBar(
      [sticky, shape],
      [
        { id: "s", patch: { color: "#fca5a5" } },
        { id: "r", patch: { stroke: "#fca5a5" } },
      ]
    );
    const timer = timerFixture({ id: "t" });
    patchThroughBar(
      [timer],
      [{ id: "t", patch: { durationSec: 60 } as Partial<WhiteboardObject> }]
    );
    patchThroughBar([sticky], [{ id: "s", patch: { tags: ["risk"] } }]);
    expect(selectToolStyles(useCanvasStore.getState())).toEqual(before);
  });

  it("isn't remembered where the objects were given different values (a size stepped per object)", () => {
    const a = stickyFixture({ id: "a" });
    const b = stickyFixture({ id: "b" });
    expect(
      rememberedStyle(
        [a, b],
        [
          { id: "a", patch: { fontSize: 20, color: "#bef264" } },
          { id: "b", patch: { fontSize: 28, color: "#bef264" } },
        ]
      )
    ).toEqual({ kind: "sticky", style: { color: "#bef264" } });
  });

  it("refuses a colour no peer would take", () => {
    const a = stickyFixture({ id: "a" });
    patchThroughBar([a], [{ id: "a", patch: { color: "url(javascript:x)" } }]);
    expect(useCanvasStore.getState().stickyColor).toBe(DEFAULT_TOOL_STYLES.sticky.color);
  });
});

describe("the older single fields", () => {
  it("still set the sticky's colour and the Pen's, mirrored into toolStyles", () => {
    act(() => {
      useCanvasStore.getState().setStickyColor("#c4b5fd");
      useCanvasStore.getState().setPenColor("#00f0ff");
      useCanvasStore.getState().setPenWidth(5);
    });
    const s = useCanvasStore.getState();
    expect(s.toolStyles.sticky.color).toBe("#c4b5fd");
    expect(s.toolStyles.pen).toEqual({ color: "#00f0ff", width: 5 });
  });

  it("win when set on their own (a test, or code that predates toolStyles)", () => {
    useCanvasStore.setState({ stickyColor: "#fbcfe8" });
    expect(place("sticky")).toMatchObject({ color: "#fbcfe8" });
  });
});

describe("a saved or synced copy", () => {
  it("from an older client (stickyColor only) sets the sticky's colour and keeps the rest", () => {
    act(() => {
      useCanvasStore.getState().rememberStyle("sticky", { fontSize: 28 });
      useCanvasStore.getState().setPenColor("#00f0ff");
    });
    act(() => applyCanvasSnapshot({ activeBoardId: "b1", stickyColor: "#bef264" }));
    const s = useCanvasStore.getState();
    expect(s.stickyColor).toBe("#bef264");
    expect(s.toolStyles.sticky).toEqual({ color: "#bef264", fontSize: 28 });
    expect(s.penColor).toBe("#00f0ff");
    expect(place("sticky")).toMatchObject({ color: "#bef264", fontSize: 28 });
  });

  it("is written in both shapes, and read back whole", () => {
    act(() => {
      useCanvasStore.getState().rememberStyle("shape", { fill: null, dashed: true });
      useCanvasStore.getState().setStickyColor("#fca5a5");
      useCanvasStore.getState().setPenWidth(8);
    });
    const snap = canvasSnapshot();
    expect(snap).toMatchObject({ stickyColor: "#fca5a5", penWidth: 8 });
    expect(snap.toolStyles.shape).toMatchObject({ fill: null, dashed: true });
    const wire = JSON.parse(JSON.stringify(snap));
    useCanvasStore.setState(initial, true);
    act(() => applyCanvasSnapshot(wire));
    expect(selectToolStyles(useCanvasStore.getState())).toEqual(snap.toolStyles);
  });

  it("keeps only the values a peer would take", () => {
    const styles = readToolStyles(
      { sticky: { color: "red; background:url(x)" }, line: { strokeWidth: -3, stroke: "#fbbf24" } },
      { stickyColor: 42, penColor: "#e5e7eb", penWidth: "wide" }
    );
    expect(styles.sticky.color).toBe(DEFAULT_TOOL_STYLES.sticky.color);
    expect(styles.line).toEqual({ ...DEFAULT_TOOL_STYLES.line, stroke: "#fbbf24" });
    expect(styles.pen).toEqual(DEFAULT_TOOL_STYLES.pen);
  });

  it("saved on this device before toolStyles (stickyColor only) loads", () => {
    const merge = useCanvasStore.persist.getOptions().merge!;
    const loaded = merge({ stickyColor: "#a5f3fc", tool: "select" }, useCanvasStore.getState());
    expect(loaded.stickyColor).toBe("#a5f3fc");
    expect(loaded.toolStyles.sticky.color).toBe("#a5f3fc");
    expect(loaded.toolStyles.pen).toEqual(DEFAULT_TOOL_STYLES.pen);
  });
});

describe("a placed object's maker", () => {
  it("is the board's author", () => {
    setCanvasAuthorForTest({ id: "u1", name: "Mona" });
    expect(place("rect")).toMatchObject({ createdBy: "u1", createdByName: "Mona" });
  });
});
