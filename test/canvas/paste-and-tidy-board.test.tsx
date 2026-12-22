/**
 * Paste and Tidy up on the whole board (canvas round 2 PR 4).
 *
 * Paste: text copied from elsewhere is read for what it is, never taken
 * for the last canvas copy. A list becomes a sticky a line in the
 * remembered colour, as a grid at the pointer (Cmd+V), where a finger was
 * held (the board menu's Paste) or the middle of the view (the More
 * sheet's Paste), the paster's, selected, one undo step with an Undo
 * toast. A spreadsheet's copy becomes a table.
 *
 * Tidy up: in the property bar's Align menu (an editor's: a viewer's bar has
 * no Align), one undo step; the edit API has it too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { stickyFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { STICKY_DEFAULT } from "@/app/(tools)/canvas/constants";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";

const BOARD = "board-paste";
const copied: WhiteboardObject = stickyFixture({
  id: "s1",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 100,
  h: 100,
  content: "On the board",
});

const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let clip: { text: string };
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  localStorage.setItem("agile-toolkit:user", JSON.stringify({ id: "device-1", name: "Player 1" }));
  const system = {
    text: "",
    readText: vi.fn(async () => system.text),
    writeText: vi.fn(async (next: string) => {
      system.text = next;
    }),
  };
  clip = system;
  Object.defineProperty(navigator, "clipboard", { value: system, configurable: true });
  useBoardChromeStore.setState({ keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [copied] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    resize: null,
    rotation: null,
    drawing: null,
    marquee: null,
    presentationFrameIndex: null,
  });
  useCanvasStore.getState().rememberStyle("sticky", { color: "#bbf7d0" });
  vi.mocked(toast).mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
  useCanvasStore.getState().rememberStyle("sticky", { color: "#fde68a" });
});

const board = () => screen.getByRole("application");
const objects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const added = () => objects().filter((o) => o.id !== "s1");
const cmd = (key: string, shiftKey = false) =>
  fireEvent.keyDown(board(), { key, ctrlKey: true, shiftKey });

function editApi() {
  let api: ReturnType<typeof useOpenCanvasActions> = null;
  function Probe() {
    api = useOpenCanvasActions();
    return null;
  }
  render(<Probe />);
  return () => api!;
}

/** The bounding box's middle of `list`. */
function middle(list: readonly WhiteboardObject[]) {
  const left = Math.min(...list.map((o) => o.x));
  const top = Math.min(...list.map((o) => o.y));
  const right = Math.max(...list.map((o) => o.x + o.w));
  const bottom = Math.max(...list.map((o) => o.y + o.h));
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

describe("pasting text", () => {
  it("makes a sticky a line at the mouse, in the remembered colour, as one undo step", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    clip.text = "- Standups ran long\n- Deploys failed\n- Pairing helped";
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 200));
    cmd("v");
    await waitFor(() => expect(added()).toHaveLength(3));
    const notes = added();
    expect(notes.map((o) => (o.type === "sticky" ? o.content : null)).sort()).toEqual([
      "Deploys failed",
      "Pairing helped",
      "Standups ran long",
    ]);
    for (const o of notes) {
      expect(o).toMatchObject({
        type: "sticky",
        color: "#bbf7d0",
        createdBy: "device-1",
        ...STICKY_DEFAULT,
      });
    }
    // A grid of 2 columns, 16 px apart, centred on the pointer.
    expect(middle(notes)).toEqual({ x: 300, y: 200 });
    const xs = Array.from(new Set(notes.map((o) => o.x))).sort((a, b) => a - b);
    expect(xs[1] - xs[0]).toBe(STICKY_DEFAULT.w + 16);
    expect(useCanvasStore.getState().selection.slice().sort()).toEqual(
      notes.map((o) => o.id).sort()
    );
    expect(toast).toHaveBeenCalledWith("Added 3 stickies", expect.anything());

    // One step takes them all back (an undo restores the board as it was,
    // its versions bumped).
    cmd("z");
    expect(objects().map((o) => o.id)).toEqual(["s1"]);
  });

  it("never brings back the last canvas copy once other text was copied", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    cmd("c");
    await waitFor(() => expect(clip.text).toContain("agile-toolkit/canvas-clipboard"));
    // Copied from a chat afterwards.
    clip.text = "Ship it";
    cmd("v");
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0]).toMatchObject({ type: "sticky", content: "Ship it" });
  });

  it("still pastes a copy of the board's objects as copies", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    cmd("c");
    await waitFor(() => expect(clip.text).toContain("agile-toolkit/canvas-clipboard"));
    cmd("v");
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0]).toMatchObject({ type: "sticky", content: "On the board", x: 124 });
  });

  it("lands where a finger was held (the board menu), or mid-view without a pointer", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const api = editApi();
    clip.text = "one\ntwo";
    act(() => api().paste({ x: 2000, y: 1500 }));
    await waitFor(() => expect(added()).toHaveLength(2));
    expect(middle(added())).toEqual({ x: 2000, y: 1500 });

    useWorkspaceStore.setState({ whiteboardObjects: [copied] });
    // The More sheet's Paste: no point, and no mouse over the board.
    act(() => api().paste());
    await waitFor(() => expect(added()).toHaveLength(2));
    expect(middle(added())).toEqual({ x: 400, y: 300 });
  });

  it("makes a table of a spreadsheet's copy", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    clip.text = "Story\tPoints\nLogin\t3\nSignup\t5";
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 200));
    cmd("v");
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0]).toMatchObject({
      type: "table",
      rows: [
        ["Story", "Points"],
        ["Login", "3"],
        ["Signup", "5"],
      ],
      createdBy: "device-1",
    });
    expect(toast).toHaveBeenCalledWith("Added a table", expect.anything());
  });

  it("makes nothing of text pasted behind an open dialog, but still from a button beside the board", async () => {
    render(
      <>
        <WhiteboardCanvas boardId={BOARD} />
        <button type="button">Sticky</button>
        <div role="dialog" aria-modal="true" aria-label="Import">
          <button type="button">Close import dialog</button>
        </div>
      </>
    );
    clip.text = "Story,Points\nLogin,3";
    // Focus on the dialog's close button: the paste was meant for its field.
    fireEvent.keyDown(screen.getByRole("button", { name: "Close import dialog" }), {
      key: "v",
      ctrlKey: true,
    });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(added()).toEqual([]);
    expect(toast).not.toHaveBeenCalled();

    // The dialog closed: a tool button beside the board (the rail) pastes.
    cleanup();
    render(
      <>
        <WhiteboardCanvas boardId={BOARD} />
        <button type="button">Sticky</button>
      </>
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Sticky" }), { key: "v", ctrlKey: true });
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0].type).toBe("table");
  });

  it("does nothing on a viewer's board", async () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    clip.text = "one\ntwo";
    cmd("v");
    await new Promise((r) => setTimeout(r, 0));
    expect(objects()).toEqual([copied]);
  });
});

describe("Tidy up", () => {
  const pile = (): WhiteboardObject[] => [
    stickyFixture({ id: "a", boardId: BOARD, x: 10, y: 5, w: 200, h: 160 }),
    stickyFixture({ id: "b", boardId: BOARD, x: 25, y: 20, w: 200, h: 160 }),
    stickyFixture({ id: "c", boardId: BOARD, x: 40, y: 30, w: 200, h: 160 }),
  ];

  it("is in the bar's Align menu, and tidies the selection as one undo step", () => {
    useWorkspaceStore.setState({ whiteboardObjects: pile() });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["a", "b", "c"]));
    fireEvent.click(screen.getByRole("button", { name: "Align" }));
    fireEvent.click(screen.getByRole("button", { name: "Tidy up" }));
    // It does it all, so the menu closes.
    expect(screen.queryByRole("dialog", { name: "Align" })).toBeNull();
    const at = (id: string) => objects().find((o) => o.id === id)!;
    expect([at("a").x, at("a").y]).toEqual([10, 5]);
    expect([at("b").x, at("b").y]).toEqual([226, 5]);
    expect([at("c").x, at("c").y]).toEqual([10, 181]);
    expect(toast).toHaveBeenCalledWith("Tidied 3 objects", expect.anything());

    cmd("z");
    expect([at("b").x, at("b").y]).toEqual([25, 20]);
    expect([at("c").x, at("c").y]).toEqual([40, 30]);
  });

  it("is the edit API's tidyUp", () => {
    useWorkspaceStore.setState({ whiteboardObjects: pile() });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const api = editApi();
    act(() => useCanvasStore.getState().setSelection(["a", "b", "c"]));
    act(() => api().tidyUp());
    expect(objects().find((o) => o.id === "c")).toMatchObject({ x: 10, y: 181 });
  });

  it("isn't offered on a viewer's board, whose bar has no Align", () => {
    useWorkspaceStore.setState({ whiteboardObjects: pile() });
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    act(() => useCanvasStore.getState().setSelection(["a", "b", "c"]));
    expect(screen.queryByRole("button", { name: "Align" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tidy up" })).toBeNull();
  });
});
