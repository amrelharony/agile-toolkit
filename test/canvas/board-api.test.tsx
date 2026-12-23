/**
 * The board API (PR 3 of the mobile-first Canvas plan): what the open
 * board lets controls outside it do, without a keyboard or a gesture on
 * it. The edit API (useOpenCanvasActions) is the keymap's own handlers
 * plus the board's edits, for editors only; the view API
 * (useBoardViewApi) is the zoom bar's camera moves and fitting a rect,
 * for viewers too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import {
  cardFixture,
  frameFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
} from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  useBoardViewApi,
  useOpenCanvasActions,
  type BoardEditApi,
  type BoardViewApi,
} from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";

const BOARD = "board-1";
const s1 = stickyFixture({ id: "s1", x: 0, y: 0, w: 100, h: 100, color: "#ffd166" });
const r1 = shapeFixture("rect", { id: "r1", x: 200, y: 0, w: 100, h: 100 });
const locked = stickyFixture({ id: "locked", x: 400, y: 0, locked: true });
const c1 = cardFixture({ id: "c1", x: 0, y: 300 });
const f1 = frameFixture({ id: "f1", x: 900, y: 900, w: 300, h: 200, label: "Retro" });
const m1 = mindMapNodeFixture({ id: "m1", x: 0, y: 600, text: "Root", mindMapId: "m1" });
const seed: WhiteboardObject[] = [s1, r1, locked, c1, f1, m1];

class NoResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const objects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const find = (id: string) => objects().find((o) => o.id === id);

/** The published APIs, read the way a control outside the board reads them. */
function readApis() {
  const edit = renderHook(() => useOpenCanvasActions());
  const view = renderHook(() => useBoardViewApi());
  return {
    edit: () => edit.result.current as BoardEditApi,
    editOrNull: () => edit.result.current,
    view: () => view.result.current as BoardViewApi,
    viewOrNull: () => view.result.current,
  };
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  // jsdom measures nothing: give the board a size to fit against.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 800,
    bottom: 600,
    width: 800,
    height: 600,
    toJSON: () => ({}),
  } as DOMRect);
  useWorkspaceStore.setState({ whiteboardObjects: seed });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    frameBookmarks: {},
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useCanvasStore.setState({ selection: [], editingObjectId: null });
});

describe("the board's edit API", () => {
  it("is published with every action while an editable board is open, and cleared when it closes", () => {
    const apis = readApis();
    expect(apis.editOrNull()).toBeNull();
    const { unmount } = render(<WhiteboardCanvas boardId={BOARD} />);
    expect(Object.keys(apis.edit()).sort()).toEqual(
      [
        "deleteSelected",
        "duplicate",
        "copy",
        "bringToFront",
        "sendToBack",
        "toggleLock",
        "undo",
        "redo",
        "selectAll",
        "cut",
        "paste",
        "group",
        "ungroup",
        "cancel",
        "patchStyles",
        "openCardDetail",
        "editObject",
        "mindMapStructural",
        "toggleFrameBookmark",
        // The Board menu's Photo or image (mobile-first PR 7).
        "importImages",
        // The Align menu's and the More sheet's Tidy up (canvas round 2 PR 4).
        "tidyUp",
        // The object menu's row of stamps.
        "stamp",
        // The object menu's and the More sheet's own rows (canvas round 2 PR 7).
        "forwardOne",
        "addStickies",
        "backOne",
        "copyStyle",
        "crop",
        "pasteStyle",
        "zoomToSelection",
        "openLink",
        "unlockObjects",
        // A frame's menu rows (canvas round 2 PR 10).
        "tidyContents",
        "selectContents",
        "setFrameStickyColor",
        "toggleFrameAlone",
        "deleteWithContents",
        // Earlier versions: Go back to this.
        "putBack",
        // The board as a list, and sorting notes into groups.
        "addTo",
        "moveTo",
        "moveToNewFrame",
        "groupBy",
        "sorts",
      ].sort()
    );
    unmount();
    expect(apis.editOrNull()).toBeNull();
  });

  it("keeps one identity while the board re-renders", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    const first = apis.edit();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    act(() => useCanvasStore.getState().setCamera({ x: 5, y: 5, zoom: 2 }));
    expect(apis.edit()).toBe(first);
  });

  it("Select all, Group, Ungroup and Cancel are the keymap's handlers", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => apis.edit().selectAll());
    // Locked objects are the board's background: Select all passes them by.
    expect(useCanvasStore.getState().selection.slice().sort()).toEqual(
      seed
        .filter((o) => o !== locked)
        .map((o) => o.id)
        .sort()
    );

    act(() => useCanvasStore.getState().setSelection(["s1", "r1"]));
    act(() => apis.edit().group());
    const groupId = find("s1")?.groupId;
    expect(groupId).toBeTruthy();
    expect(find("r1")?.groupId).toBe(groupId);
    act(() => apis.edit().ungroup());
    expect(find("s1")?.groupId).toBeUndefined();
    expect(find("r1")?.groupId).toBeUndefined();

    act(() => apis.edit().cancel());
    expect(useCanvasStore.getState().selection).toEqual([]);
  });

  it("Cut takes the selection away and Paste brings it back as a copy", async () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    act(() => apis.edit().cut());
    expect(find("s1")).toBeUndefined();
    expect(useCanvasStore.getState().selection).toEqual([]);
    act(() => apis.edit().paste());
    await waitFor(() => expect(objects()).toHaveLength(seed.length));
    const pasted = objects().find((o) => !seed.some((s) => s.id === o.id));
    expect(pasted?.type).toBe("sticky");
    expect(useCanvasStore.getState().selection).toEqual([pasted?.id]);
  });

  it("Paste at a board point centres the copy there", async () => {
    // The board menu's Paste, where a finger was held: in view, not by
    // the original (which may be a screen away).
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    act(() => apis.edit().copy());
    act(() => apis.edit().paste({ x: 2000, y: 1500 }));
    await waitFor(() => expect(objects()).toHaveLength(seed.length + 1));
    const pasted = objects().find((o) => !seed.some((s) => s.id === o.id))!;
    expect(pasted.x + pasted.w / 2).toBe(2000);
    expect(pasted.y + pasted.h / 2).toBe(1500);
    expect(useCanvasStore.getState().selection).toEqual([pasted.id]);
  });

  it("patchStyles patches in one undo step", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() =>
      apis.edit().patchStyles([
        { id: "s1", patch: { color: "#06d6a0" } },
        { id: "locked", patch: { color: "#06d6a0" } },
      ])
    );
    expect((find("s1") as { color?: string }).color).toBe("#06d6a0");
    // Locked objects keep their style, as in the property panel.
    expect((find("locked") as { color?: string }).color).toBe("#ffd166");
    act(() => apis.edit().undo());
    expect((find("s1") as { color?: string }).color).toBe("#ffd166");
  });

  it("openCardDetail opens a card's details, and nothing for other objects", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => apis.edit().openCardDetail("s1"));
    expect(screen.queryByRole("dialog", { name: "Card details" })).toBeNull();
    act(() => apis.edit().openCardDetail("c1"));
    expect(screen.getByRole("dialog", { name: "Card details" })).toBeInTheDocument();
  });

  it("editObject opens the inline editor for what Enter edits, and selects it", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    let opened = false;
    act(() => {
      opened = apis.edit().editObject("s1");
    });
    expect(opened).toBe(true);
    expect(useCanvasStore.getState().editingObjectId).toBe("s1");
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);

    act(() => useCanvasStore.getState().setEditingObjectId(null));
    // Locked, no inline editor (a frame's label has its own), or gone.
    for (const id of ["locked", "f1", "missing"]) {
      act(() => {
        opened = apis.edit().editObject(id);
      });
      expect(opened).toBe(false);
    }
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
  });

  it("mindMapStructural adds a child, keeping the node's saved text when no editor is open", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => apis.edit().mindMapStructural("m1", "child"));
    const child = objects().find(
      (o) => o.type === "mindMapNode" && o.id !== "m1" && o.parentNodeId === "m1"
    );
    expect(child).toBeDefined();
    expect((find("m1") as { text?: string }).text).toBe("Root");
    // The new node is selected and being edited, as after Tab.
    expect(useCanvasStore.getState().selection).toEqual([child?.id]);
    expect(useCanvasStore.getState().editingObjectId).toBe(child?.id);

    // From an open editor, the text typed so far is committed with it.
    act(() => apis.edit().mindMapStructural("m1", "child", "Root idea"));
    expect((find("m1") as { text?: string }).text).toBe("Root idea");
    // Not a mind-map node: nothing.
    const count = objects().length;
    act(() => apis.edit().mindMapStructural("s1", "child"));
    expect(objects()).toHaveLength(count);
  });

  it("mindMapStructural with no editor open does nothing when the tree wouldn't change", () => {
    const m2 = mindMapNodeFixture({
      id: "m2",
      x: 200,
      y: 600,
      mindMapId: "m1",
      parentNodeId: "m1",
    });
    const m3 = mindMapNodeFixture({
      id: "m3",
      x: 400,
      y: 600,
      mindMapId: "m1",
      parentNodeId: "m2",
    });
    useWorkspaceStore.setState({ whiteboardObjects: [...seed, m2, m3] });
    const apis = readApis();
    const undo = renderHook(() => useUndoAvailability(BOARD));
    render(<WhiteboardCanvas boardId={BOARD} />);
    const versions = () => ["m1", "m2"].map((id) => find(id)?.version);
    const before = versions();
    // The root has no siblings; neither it nor a first-level node can be
    // promoted. No undo step, no version bump, no new node.
    act(() => apis.edit().mindMapStructural("m1", "sibling"));
    act(() => apis.edit().mindMapStructural("m1", "promote"));
    act(() => apis.edit().mindMapStructural("m2", "promote"));
    expect(versions()).toEqual(before);
    expect(objects()).toHaveLength(seed.length + 2);
    expect(undo.result.current.canUndo).toBe(false);

    // From an open editor the text typed so far is still committed.
    act(() => apis.edit().mindMapStructural("m1", "sibling", "Root idea"));
    expect((find("m1") as { text?: string }).text).toBe("Root idea");
    expect(undo.result.current.canUndo).toBe(true);
    // Two levels down, Promote moves the node up a level.
    act(() => apis.edit().mindMapStructural("m3", "promote"));
    expect((find("m3") as { parentNodeId?: string }).parentNodeId).toBe("m1");
  });

  it("toggleFrameBookmark bookmarks a frame, and nothing else", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => apis.edit().toggleFrameBookmark("f1"));
    expect(useCanvasStore.getState().frameBookmarks[BOARD]).toEqual(["f1"]);
    act(() => apis.edit().toggleFrameBookmark("s1"));
    expect(useCanvasStore.getState().frameBookmarks[BOARD]).toEqual(["f1"]);
    act(() => apis.edit().toggleFrameBookmark("f1"));
    expect(useCanvasStore.getState().frameBookmarks[BOARD] ?? []).toEqual([]);
  });

  it("isn't published for a read-only board, which still gets the view API", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} readOnly canComment />);
    expect(apis.editOrNull()).toBeNull();
    expect(apis.viewOrNull()).not.toBeNull();
  });
});

describe("the board's view API", () => {
  it("zooms about the board's centre, resets, and fits the board or a rect against its size", () => {
    const apis = readApis();
    const { unmount } = render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    const view = apis.view();
    act(() => view.zoomIn());
    const zoomed = useCanvasStore.getState().camera;
    expect(zoomed.zoom).toBeCloseTo(1.2);
    // About the centre of the 800 x 600 board: (400, 300) stays put.
    expect(zoomed.x + 400 / zoomed.zoom).toBeCloseTo(400);
    expect(zoomed.y + 300 / zoomed.zoom).toBeCloseTo(300);
    act(() => view.zoomOut());
    expect(useCanvasStore.getState().camera.zoom).toBeCloseTo(1);

    act(() => useCanvasStore.getState().setCamera({ x: 50, y: 60, zoom: 3 }));
    act(() => view.resetZoom());
    expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });

    const rect = { x: 900, y: 900, w: 300, h: 200 };
    act(() => view.fitRect(rect));
    expect(useCanvasStore.getState().camera).toEqual(fitToRects([rect], 800, 600, 0.1));
    act(() => view.fitRect(rect, 0.6));
    expect(useCanvasStore.getState().camera).toEqual(fitToRects([rect], 800, 600, 0.6));

    act(() => view.fitToContent());
    expect(useCanvasStore.getState().camera).toEqual(
      fitToRects(
        seed.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h })),
        800,
        600,
        0.1
      )
    );
    // Same functions throughout, and gone with the board.
    expect(apis.view()).toBe(view);
    unmount();
    expect(apis.viewOrNull()).toBeNull();
  });
});
