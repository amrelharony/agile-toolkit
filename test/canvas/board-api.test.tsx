/**
 * The board's edit API (PR 3 of the mobile-first Canvas plan): what the
 * open board lets controls outside it do, without a keyboard or a
 * gesture on it. It is the keymap's own handlers plus the board's edits
 * (useOpenCanvasActions), for editors only.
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
  useOpenCanvasActions,
  type BoardEditApi,
} from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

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

/** The published API, read the way a control outside the board reads it. */
function readApis() {
  const edit = renderHook(() => useOpenCanvasActions());
  return {
    edit: () => edit.result.current as BoardEditApi,
    editOrNull: () => edit.result.current,
  };
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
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
    expect(useCanvasStore.getState().selection.slice().sort()).toEqual(
      seed.map((o) => o.id).sort()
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

  it("isn't published for a read-only board", () => {
    const apis = readApis();
    render(<WhiteboardCanvas boardId={BOARD} readOnly canComment />);
    expect(apis.editOrNull()).toBeNull();
  });
});
