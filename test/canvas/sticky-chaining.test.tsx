/**
 * Sticky chaining (Canvas round 2, PR 3).
 *
 * - Typing in a sticky: Tab commits it and opens the next sticky to the
 *   right, the same colour and size, 16 px off; Shift+Tab or Mod+Enter
 *   one below. A key that's part of an IME composition does nothing.
 * - Where the next one goes (lib/next-sticky): past spots already taken,
 *   in rows of six.
 * - A new sticky or text box that ends its first edit empty goes again,
 *   and the step that made it with it: Cmd+Z reaches the edit before.
 * - A mouse's new sticky opens for its text at once (as a finger's did);
 *   a kept Sticky tool places one after another, each click ending the
 *   edit before. A mouse's new text box opens for its text too.
 * - A stray one left blank goes as its edit ends, before the next object
 *   is made (a paste's and a connector's too), so one Undo takes that.
 * - The + buttons beside one selected sticky.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { shapeFixture, stickyFixture, frameFixture, textFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
// jsdom decodes no images: a pasted picture reads as a small PNG.
vi.mock("@/lib/whiteboard/image-import", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/image-import")>()),
  fileToImage: vi.fn(async (_file: Blob, name = "image") => ({
    ok: true,
    image: { src: "data:image/png;base64,AAAA", w: 40, h: 30, alt: name, bytes: 3 },
  })),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { ZoomControls } from "@/app/(tools)/canvas/components/zoom-controls";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import {
  NEXT_STICKY_GAP,
  NEXT_STICKY_MAX_STEPS,
  nextStickyRect,
} from "@/app/(tools)/canvas/lib/next-sticky";
import { createFreshEdits, isBlankText } from "@/app/(tools)/canvas/lib/fresh-edits";
import {
  MIN_TEXT_CONTRAST,
  contrastRatio,
  parseHexColor,
} from "@/app/(tools)/canvas/lib/color-contrast";
import { STICKY_COLORS } from "@/app/(tools)/canvas/components/property-sections/shared";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-chain";
const s1 = stickyFixture({
  id: "s1",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 120,
  h: 100,
  z: 1,
  content: "Idea",
  color: "#fbcfe8",
  fontSize: 14,
  textColor: "#1e293b",
});
const r1 = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 500, y: 400, w: 80, h: 60, z: 2 });
const ALL: WhiteboardObject[] = [s1, r1];

let restoreLayout: () => void;

function reset(objects: WhiteboardObject[] = ALL) {
  localStorage.clear();
  useBoardChromeStore.setState({
    selectMore: false,
    keepToolLocked: false,
    keepProportions: null,
    boardPointer: null,
    sheet: null,
  });
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    editPoint: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
  });
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  reset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  restoreLayout();
});

/** Whether the board has a step to undo, as its Undo button reads it. */
function UndoProbe() {
  const { canUndo } = useUndoAvailability(BOARD);
  return <span data-testid="can-undo">{String(canUndo)}</span>;
}

function renderBoard() {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
      <UndoProbe />
    </BoardPortalHost>
  );
}

const state = () => useCanvasStore.getState();
const board = () => screen.getByRole("application");
const objects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const find = (id: string) => objects().find((o) => o.id === id);
const added = () => objects().filter((o) => !ALL.some((a) => a.id === o.id));
const canUndo = () => screen.getByTestId("can-undo").textContent === "true";
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
/** What the board's live region says now. */
const said = () =>
  (board().querySelector('[role="status"][aria-live="polite"]')?.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** The editor open in `id`, once Tiptap has mounted it. */
async function editorOf(id: string): Promise<HTMLElement> {
  return waitFor(() => {
    const field = objectEl(id)?.querySelector<HTMLElement>('[role="textbox"]');
    expect(field).toBeTruthy();
    return field!;
  });
}

/** Types `text` where the editor's caret is, as a keyboard would. */
function typeInto(field: HTMLElement, text: string) {
  const editor = (field as HTMLElement & { editor?: Editor }).editor;
  expect(editor).toBeDefined();
  act(() => {
    editor!.commands.insertContent(text);
  });
}

async function editS1() {
  act(() => {
    state().setSelection(["s1"]);
    state().setEditingObjectId("s1");
  });
  return editorOf("s1");
}

/** A mouse's click on bare board at client (x, y). */
function click(x: number, y: number) {
  fireEvent(board(), pointerAt("pointerdown", "mouse", x, y));
  fireEvent(board(), pointerAt("pointerup", "mouse", x, y));
}

describe("nextStickyRect", () => {
  const src = stickyFixture({ id: "a", x: 0, y: 0, w: 100, h: 80 });

  it("goes to the right, or below, or to the left, the same size, 16 px off", () => {
    expect(nextStickyRect(src, "right", [src])).toEqual({ x: 116, y: 0, w: 100, h: 80 });
    expect(nextStickyRect(src, "below", [src])).toEqual({ x: 0, y: 96, w: 100, h: 80 });
    expect(nextStickyRect(src, "left", [src])).toEqual({ x: -116, y: 0, w: 100, h: 80 });
    expect(NEXT_STICKY_GAP).toBe(16);
  });

  it("passes a spot something stands on, for the next one along", () => {
    const shape = shapeFixture("rect", { id: "b", x: 130, y: 10, w: 40, h: 40 });
    expect(nextStickyRect(src, "right", [src, shape])).toMatchObject({ x: 232, y: 0 });
    const below = stickyFixture({ id: "c", x: 0, y: 96, w: 100, h: 80 });
    expect(nextStickyRect(src, "below", [src, below])).toMatchObject({ x: 0, y: 192 });
  });

  it("isn't kept off a frame's, a kanban's or a line's spot", () => {
    const frame = frameFixture({ id: "f", x: -50, y: -50, w: 600, h: 400 });
    expect(nextStickyRect(src, "right", [src, frame])).toMatchObject({ x: 116, y: 0 });
  });

  it("wraps a row of six under the row's first, and a column of six beside its first", () => {
    const row = Array.from({ length: 6 }, (_, i) =>
      stickyFixture({ id: `r${i}`, x: i * 116, y: 0, w: 100, h: 80 })
    );
    expect(nextStickyRect(row[5], "right", row)).toMatchObject({ x: 0, y: 96 });
    // From the middle of a row, on to its free end first.
    expect(nextStickyRect(row[2], "right", row.slice(0, 3))).toMatchObject({ x: 348, y: 0 });
    const column = Array.from({ length: 6 }, (_, i) =>
      stickyFixture({ id: `c${i}`, x: 0, y: i * 96, w: 100, h: 80 })
    );
    expect(nextStickyRect(column[5], "below", column)).toMatchObject({ x: 116, y: 0 });
  });

  it("isn't kept off by a zone drawn behind the note", () => {
    const zone = shapeFixture("rect", { id: "z", x: -40, y: -40, w: 1000, h: 600 });
    expect(nextStickyRect(src, "right", [zone, src])).toMatchObject({ x: 116, y: 0 });
  });

  it("settles for the first spot when none in reach is free", () => {
    // Everything right of it, under it and left of it is taken.
    const right = shapeFixture("rect", { id: "x1", x: 110, y: -2000, w: 5000, h: 5000 });
    const under = shapeFixture("rect", { id: "x2", x: -2000, y: 90, w: 5000, h: 5000 });
    const left = shapeFixture("rect", { id: "x3", x: -5000, y: -2000, w: 4990, h: 5000 });
    const all = [src, right, under, left];
    expect(nextStickyRect(src, "right", all)).toMatchObject({ x: 116, y: 0 });
    expect(nextStickyRect(src, "below", all)).toMatchObject({ x: 0, y: 96 });
    expect(nextStickyRect(src, "left", all)).toMatchObject({ x: -116, y: 0 });
    expect(NEXT_STICKY_MAX_STEPS).toBe(12);
  });
});

describe("fresh notes", () => {
  it("reads an editor's empty paragraph, spaces and zero-width marks as blank", () => {
    for (const blank of ["", "   ", "<p></p>", "<p><br></p>", "<p>&nbsp;</p>", "​"]) {
      expect(isBlankText(blank)).toBe(true);
    }
    for (const text of ["x", "<p>Hi</p>", "<ul><li><p>a</p></li></ul>", "a < b"]) {
      expect(isBlankText(text)).toBe(false);
    }
  });

  it("keeps each note's making step until it's taken or forgotten", () => {
    const fresh = createFreshEdits();
    fresh.mark("a", 7);
    fresh.mark("b", null);
    expect(fresh.has("a")).toBe(true);
    expect(fresh.take("a")).toBe(7);
    expect(fresh.take("a")).toBeUndefined();
    expect(fresh.take("b")).toBeNull();
    fresh.mark("c", 3);
    fresh.forget("c");
    expect(fresh.has("c")).toBe(false);
  });
});

describe("chaining from a sticky's editor", () => {
  it("Tab: commits it and opens the next sticky to the right, the same colour and size", async () => {
    renderBoard();
    const field = await editS1();
    // Prevented: Tab is the editor's here, not the board's object cycling.
    expect(fireEvent.keyDown(field, { key: "Tab" })).toBe(false);
    const [next] = added();
    expect(next).toMatchObject({
      type: "sticky",
      x: s1.x + s1.w + 16,
      y: s1.y,
      w: s1.w,
      h: s1.h,
      color: s1.color,
      fontSize: 14,
      textColor: "#1e293b",
      content: "",
    });
    expect(find("s1")).toMatchObject({ content: "Idea" });
    expect(state().editingObjectId).toBe(next.id);
    expect(state().selection).toEqual([next.id]);
    await editorOf(next.id);
  });

  it("Shift+Tab and Mod+Enter: one below", async () => {
    renderBoard();
    let field = await editS1();
    fireEvent.keyDown(field, { key: "Tab", shiftKey: true });
    expect(added()[0]).toMatchObject({ x: s1.x, y: s1.y + s1.h + 16 });

    cleanup();
    reset();
    renderBoard();
    field = await editS1();
    expect(fireEvent.keyDown(field, { key: "Enter", ctrlKey: true })).toBe(false);
    expect(added()[0]).toMatchObject({ x: s1.x, y: s1.y + s1.h + 16 });
    expect(state().editingObjectId).toBe(added()[0].id);
  });

  it("joins the frame it lands in, and passes a spot something stands on", async () => {
    const inFrame = { ...s1, frameId: "f1" };
    // The frame the next one lands in (lib/frame-membership), under them all.
    const frame = frameFixture({ id: "f1", boardId: BOARD, x: 80, y: 80, w: 440, h: 160, z: 0 });
    const blocker = shapeFixture("rect", {
      id: "blocker",
      boardId: BOARD,
      x: s1.x + s1.w + 20,
      y: s1.y + 10,
      w: 60,
      h: 60,
      z: 3,
    });
    reset([frame, inFrame, r1, blocker]);
    renderBoard();
    const field = await editS1();
    fireEvent.keyDown(field, { key: "Tab" });
    const next = objects().find(
      (o) => o.id !== "s1" && o.id !== "r1" && o.id !== "blocker" && o.id !== "f1"
    );
    expect(next).toMatchObject({ x: s1.x + 2 * (s1.w + 16), y: s1.y, frameId: "f1" });
  });

  it("chains on from what was typed, a row at a time", async () => {
    renderBoard();
    const first = await editS1();
    fireEvent.keyDown(first, { key: "Tab" });
    const a = added()[0];
    const field = await editorOf(a.id);
    typeInto(field, "Second");
    fireEvent.keyDown(field, { key: "Tab" });
    expect(find(a.id)).toMatchObject({ content: "<p>Second</p>" });
    const b = added().find((o) => o.id !== a.id)!;
    expect(b).toMatchObject({ x: a.x + a.w + 16, y: a.y, color: s1.color });
    expect(state().editingObjectId).toBe(b.id);
  });

  it("does nothing on a new sticky left blank: no trail of empty notes, and Esc still ends it", async () => {
    renderBoard();
    fireEvent.keyDown(await editS1(), { key: "Tab" });
    const a = added()[0];
    const field = await editorOf(a.id);
    fireEvent.keyDown(field, { key: "Tab" });
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    expect(added()).toHaveLength(1);
    expect(state().editingObjectId).toBe(a.id);
    // Not in silence: the board says why.
    expect(said()).toBe("Type something first, then Tab for the next sticky");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(state().editingObjectId).toBeNull();
    expect(find(a.id)).toBeUndefined();
  });

  it("ignores a key that's part of an IME composition", async () => {
    renderBoard();
    const field = await editS1();
    fireEvent.keyDown(field, { key: "Tab", isComposing: true });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true, keyCode: 229 });
    expect(added()).toHaveLength(0);
    expect(state().editingObjectId).toBe("s1");
  });

  it("leaves Tab to a text box's editor and the board: only a sticky chains", async () => {
    const text = {
      ...s1,
      id: "t1",
      type: "text" as const,
      x: 300,
      color: "#e2e8f0",
    } as WhiteboardObject;
    reset([s1, r1, text]);
    renderBoard();
    act(() => state().setEditingObjectId("t1"));
    const field = await editorOf("t1");
    expect(field).not.toHaveAttribute("aria-description");
    fireEvent.keyDown(field, { key: "Tab" });
    expect(objects()).toHaveLength(3);
  });

  it("shows its placeholder, with the Tab hint, while there's no text", async () => {
    renderBoard();
    fireEvent.keyDown(await editS1(), { key: "Tab" });
    const a = added()[0];
    const field = await editorOf(a.id);
    // Type first: a new sticky left blank has no next.
    expect(objectEl(a.id).querySelector("[data-editor-placeholder]")).toHaveTextContent(
      "Type an idea, then Tab for next"
    );
    typeInto(field, "x");
    expect(objectEl(a.id).querySelector("[data-editor-placeholder]")).toBeNull();
  });

  it("keeps its hint up through spaces alone, as Tab still has no next", async () => {
    renderBoard();
    fireEvent.keyDown(await editS1(), { key: "Tab" });
    const a = added()[0];
    const field = await editorOf(a.id);
    typeInto(field, " ");
    expect(objectEl(a.id).querySelector("[data-editor-placeholder]")).toHaveTextContent(
      "Type an idea, then Tab for next"
    );
    fireEvent.keyDown(field, { key: "Tab" });
    expect(added()).toHaveLength(1);
    expect(state().editingObjectId).toBe(a.id);
  });

  it("draws its placeholder readable on every sticky colour, at 4.5:1 or more", async () => {
    renderBoard();
    fireEvent.keyDown(await editS1(), { key: "Tab" });
    const a = added()[0];
    await editorOf(a.id);
    const hint = objectEl(a.id).querySelector<HTMLElement>("[data-editor-placeholder]")!;
    const alpha = Number(hint.style.opacity);
    const ink = parseHexColor("#0b0f17")!;
    const hex = (rgb: number[]) =>
      `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
    for (const fill of STICKY_COLORS) {
      const paper = parseHexColor(fill)!;
      const seen = hex(ink.map((c, i) => alpha * c + (1 - alpha) * paper[i]));
      expect(contrastRatio(seen, fill)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });

  it("tells a screen reader the hint, and that Tab chains and Esc finishes", async () => {
    renderBoard();
    const field = await editS1();
    expect(field).toHaveAttribute("aria-placeholder", "Type an idea, then Tab for next");
    expect(field).toHaveAttribute(
      "aria-description",
      "Tab adds the next sticky to the right, Shift+Tab one below. Esc finishes."
    );
  });
});

describe("a new note's empty first edit", () => {
  it("removes it and the step that made it, so Cmd+Z reaches the edit before", async () => {
    renderBoard();
    // An edit before: r1 deleted.
    act(() => state().setSelection(["r1"]));
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(find("r1")).toBeUndefined();
    expect(canUndo()).toBe(true);

    act(() => state().setTool("sticky"));
    click(600, 300);
    const placed = added()[0];
    expect(placed).toMatchObject({ type: "sticky" });
    const field = await editorOf(placed.id);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(find(placed.id)).toBeUndefined();
    expect(state().selection).toEqual([]);

    // The newest step is the delete's again: Cmd+Z brings r1 back, not the note.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("r1")).toBeDefined();
    expect(find(placed.id)).toBeUndefined();
    expect(canUndo()).toBe(false);
  });

  it("logs its going as its making was: the activity matches the board", async () => {
    useWorkspaceStore.setState({ whiteboardActivityLog: [] });
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const placed = added()[0];
    fireEvent.keyDown(await editorOf(placed.id), { key: "Escape" });
    expect(find(placed.id)).toBeUndefined();
    const lines = (useWorkspaceStore.getState().whiteboardActivityLog ?? [])
      .filter((e) => e.boardId === BOARD)
      .map((e) => `${e.kind}: ${e.summary}`);
    expect(lines).toEqual(["added: Created sticky", "deleted: Removed empty sticky"]);
  });

  it("leaves no undo step behind when it was the first edit", async () => {
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const placed = added()[0];
    expect(canUndo()).toBe(true);
    const field = await editorOf(placed.id);
    typeInto(field, "  ");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(find(placed.id)).toBeUndefined();
    expect(canUndo()).toBe(false);
  });

  describe("an Undo or Redo button pressed with it open", () => {
    /** The board with a touch screen's Undo and Redo beside it (ZoomControls). */
    function renderWithButtons() {
      return render(
        <BoardPortalHost>
          <WhiteboardCanvas boardId={BOARD} />
          <ZoomControls undoRedo />
          <UndoProbe />
        </BoardPortalHost>
      );
    }
    /** A press on a button: its default takes the board's focus, then its click. */
    function press(name: string) {
      const button = screen.getByRole("button", { name });
      fireEvent.pointerDown(button);
      fireEvent.mouseDown(button);
      fireEvent.click(button);
    }
    /** A blank new sticky, typed in (its editor has focus). */
    async function placeBlank() {
      act(() => state().setTool("sticky"));
      click(600, 300);
      const placed = added()[0];
      const field = await editorOf(placed.id);
      // What a browser says of an editor's field (jsdom doesn't).
      Object.defineProperty(field, "isContentEditable", { value: true });
      act(() => field.focus());
      expect(document.activeElement).toBe(field);
      return placed;
    }

    it("Undo takes only it away, not the edit before as well", async () => {
      renderWithButtons();
      act(() => state().setSelection(["r1"]));
      fireEvent.keyDown(board(), { key: "Delete" });
      expect(find("r1")).toBeUndefined();
      const placed = await placeBlank();
      press("Undo");
      expect(find(placed.id)).toBeUndefined();
      expect(state().editingObjectId).toBeNull();
      // The delete stands, the next Undo's.
      expect(find("r1")).toBeUndefined();
      expect(canUndo()).toBe(true);
      press("Undo");
      expect(find("r1")).toBeDefined();
    });

    it("Redo takes only it away, and redoes nothing undone before it", async () => {
      renderWithButtons();
      act(() => state().setSelection(["r1"]));
      fireEvent.keyDown(board(), { key: "Delete" });
      fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
      expect(find("r1")).toBeDefined();
      const placed = await placeBlank();
      press("Redo");
      expect(find(placed.id)).toBeUndefined();
      expect(find("r1")).toBeDefined();
    });
  });

  it("keeps a note that was there before and was emptied", async () => {
    renderBoard();
    const field = await editS1();
    const editor = (field as HTMLElement & { editor?: Editor }).editor!;
    act(() => {
      editor.commands.clearContent(true);
    });
    fireEvent.keyDown(field, { key: "Escape" });
    const kept = find("s1");
    expect(kept?.type).toBe("sticky");
    expect(kept?.type === "sticky" && isBlankText(kept.content)).toBe(true);
  });

  it("keeps a new note once something was typed in it", async () => {
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const placed = added()[0];
    const field = await editorOf(placed.id);
    typeInto(field, "Keep me");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(find(placed.id)).toMatchObject({ content: "<p>Keep me</p>" });
  });
});

describe("a mouse's new sticky", () => {
  it("opens for its text at once, the tool back to Select", async () => {
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const placed = added()[0];
    expect(placed.type).toBe("sticky");
    expect(state().tool).toBe("select");
    expect(state().editingObjectId).toBe(placed.id);
    expect(state().selection).toEqual([placed.id]);
    await editorOf(placed.id);
  });

  it("N arms it (not S), and the click after types straight in", async () => {
    renderBoard();
    fireEvent.keyDown(board(), { key: "s" });
    expect(state().tool).toBe("select");
    fireEvent.keyDown(board(), { key: "n" });
    expect(state().tool).toBe("sticky");
    click(600, 300);
    const placed = added()[0];
    expect(placed.type).toBe("sticky");
    const field = await editorOf(placed.id);
    typeInto(field, "Typed at once");
    fireEvent.keyDown(field, { key: "Tab" });
    expect(find(placed.id)).toMatchObject({ content: "<p>Typed at once</p>" });
    expect(added()).toHaveLength(2);
  });

  it("its keys go to its text, not the board: Delete, the arrows, Mod+D", async () => {
    renderBoard();
    fireEvent.keyDown(board(), { key: "n" });
    click(600, 300);
    const placed = added()[0];
    const field = await editorOf(placed.id);
    // What a browser says of an editor's field (jsdom doesn't).
    Object.defineProperty(field, "isContentEditable", { value: true });
    for (const key of [{ key: "Delete" }, { key: "ArrowRight" }, { key: "d", ctrlKey: true }]) {
      fireEvent.keyDown(field, key);
    }
    expect(find(placed.id)).toMatchObject({ x: placed.x, y: placed.y });
    expect(added()).toHaveLength(1);
    expect(state().editingObjectId).toBe(placed.id);
    // Esc ends it; left blank, it goes (a stray click leaves nothing).
    fireEvent.keyDown(field, { key: "Escape" });
    expect(find(placed.id)).toBeUndefined();
  });

  it("a press on its own handles keeps it, blank, to be sized or turned", async () => {
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const placed = added()[0];
    await editorOf(placed.id);
    const handle = document.querySelector<HTMLElement>("[data-resize-handle]")!;
    expect(handle).toBeTruthy();
    fireEvent(handle, pointerAt("pointerdown", "mouse", 700, 300));
    // The press takes focus off the editor (a browser's mousedown): the edit ends.
    act(() => state().setEditingObjectId(null));
    fireEvent(board(), pointerAt("pointerup", "mouse", 700, 300));
    expect(find(placed.id)).toMatchObject({ type: "sticky", content: "" });
    expect(state().selection).toEqual([placed.id]);
  });

  it("with Sticky kept: each click ends the edit before and places one more", async () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const a = added()[0];
    const field = await editorOf(a.id);
    // Typed into, the editor has focus, as Tiptap's autofocus gives it in
    // a browser (jsdom's contenteditable takes none, nor says it is one):
    // the next click's press blurs it, which commits it before the board
    // lets go of a blank note. The board no longer writes a note back once
    // it's gone (its handlers read the board as it is, hooks/use-stable-
    // callbacks), so the commit must come first, as it does in a browser.
    Object.defineProperty(field, "isContentEditable", { value: true });
    act(() => field.focus());
    typeInto(field, "One");
    click(300, 450);
    expect(find(a.id)).toMatchObject({ content: "<p>One</p>" });
    const b = added().find((o) => o.id !== a.id)!;
    expect(b).toMatchObject({ type: "sticky" });
    expect(state().editingObjectId).toBe(b.id);
    expect(state().tool).toBe("sticky");
    // A click left blank leaves nothing behind.
    await editorOf(b.id);
    click(650, 120);
    expect(find(b.id)).toBeUndefined();
    expect(added()).toHaveLength(2);
  });

  it("with Sticky kept: a blank note clicked past goes before the next is made, its step with it", async () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    renderBoard();
    act(() => state().setTool("sticky"));
    click(600, 300);
    const a = added()[0];
    await editorOf(a.id);
    click(300, 450);
    expect(find(a.id)).toBeUndefined();
    const b = added()[0];
    expect(state().editingObjectId).toBe(b.id);
    // Left blank too, it goes: nothing of either is left to undo.
    fireEvent.keyDown(await editorOf(b.id), { key: "Escape" });
    expect(added()).toHaveLength(0);
    expect(canUndo()).toBe(false);
  });

  it("as is a mouse's new text box: open for its text at once", async () => {
    renderBoard();
    act(() => state().setTool("text"));
    click(600, 300);
    const placed = added()[0];
    expect(placed).toMatchObject({ type: "text", content: "" });
    expect(state().editingObjectId).toBe(placed.id);
    expect(state().selection).toEqual([placed.id]);
    typeInto(await editorOf(placed.id), "Goals");
    fireEvent.keyDown(await editorOf(placed.id), { key: "Escape" });
    expect(find(placed.id)).toMatchObject({ content: expect.stringContaining("Goals") });
  });

  it("a stray click with the Text tool leaves nothing once the box is let go of blank", () => {
    renderBoard();
    act(() => state().setTool("text"));
    click(600, 300);
    const placed = added()[0];
    expect(state().selection).toEqual([placed.id]);
    // A click on bare board takes its focus: blank, it goes with its step.
    act(() => state().setEditingObjectId(null));
    click(300, 500);
    expect(find(placed.id)).toBeUndefined();
    expect(canUndo()).toBe(false);
  });

  it("a mouse's new text box typed into first stays when let go of", async () => {
    renderBoard();
    act(() => state().setTool("text"));
    click(600, 300);
    const placed = added()[0];
    expect(state().editingObjectId).toBe(placed.id);
    act(() => {
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...placed, content: "Kept" } as WhiteboardObject);
      state().setEditingObjectId(null);
    });
    click(300, 500);
    expect(find(placed.id)).toMatchObject({ content: "Kept" });
  });

  it("a stray text box goes before the next one is made: one Undo takes that one, not the stray back", () => {
    renderBoard();
    act(() => state().setTool("text"));
    click(600, 300);
    const stray = added()[0];
    // The click meant: the Text tool again, somewhere else.
    act(() => state().setTool("text"));
    click(300, 450);
    expect(find(stray.id)).toBeUndefined();
    const meant = added()[0];
    expect(meant).toMatchObject({ type: "text" });
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find(meant.id)).toBeUndefined();
    expect(find(stray.id)).toBeUndefined();
    expect(canUndo()).toBe(false);
  });

  it("a stray text box goes before a sticky made next, its step with it", async () => {
    renderBoard();
    act(() => state().setTool("text"));
    click(600, 300);
    const stray = added()[0];
    act(() => state().setTool("sticky"));
    click(300, 450);
    expect(find(stray.id)).toBeUndefined();
    const note = added()[0];
    // Left blank too, it goes: nothing of either is left to undo.
    fireEvent.keyDown(await editorOf(note.id), { key: "Escape" });
    expect(added()).toHaveLength(0);
    expect(canUndo()).toBe(false);
  });

  it("a mouse's new text box typed into is an ordinary one after: a later edit can clear it", async () => {
    renderBoard();
    act(() => state().setTool("text"));
    click(600, 300);
    const placed = added()[0];
    const field = await editorOf(placed.id);
    typeInto(field, "Kept");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(find(placed.id)?.type === "text" && find(placed.id)).toMatchObject({
      content: expect.stringContaining("Kept"),
    });
    expect(state().selection).toEqual([placed.id]);
    // Opened again and cleared: that's what it says now.
    fireEvent.keyDown(board(), { key: "Enter" });
    const again = await editorOf(placed.id);
    act(() => {
      (again as HTMLElement & { editor?: Editor }).editor!.commands.clearContent(true);
    });
    fireEvent.keyDown(again, { key: "Escape" });
    const after = find(placed.id);
    expect(after?.type === "text" && isBlankText(after.content)).toBe(true);
  });
});

// A stray text box goes as its edit ends, with its step, so one Undo
// after a paste or a mouse's connector takes just what was made.
describe("a stray text box, then a paste or a connector", () => {
  const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  let clip: { text: string; images: string[] };

  beforeEach(() => {
    const system = {
      text: "",
      images: [] as string[],
      readText: vi.fn(async () => system.text),
      read: vi.fn(async () =>
        system.images.map((type) => ({
          types: [type],
          getType: async (t: string) => new Blob(["png"], { type: t }),
        }))
      ),
      writeText: vi.fn(async (next: string) => {
        system.text = next;
      }),
    };
    clip = system;
    Object.defineProperty(navigator, "clipboard", { value: system, configurable: true });
  });

  afterEach(() => {
    if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  });

  /** The Text tool's stray click: a blank box, its edit then ended. */
  function strayText() {
    act(() => state().setTool("text"));
    click(600, 300);
    const stray = added()[0];
    expect(state().editingObjectId).toBe(stray.id);
    act(() => state().setEditingObjectId(null));
    return stray;
  }

  /** Cmd+V's paste lands: the stray gone, the one new object selected. */
  async function pasted(strayId: string) {
    fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
    await waitFor(() => expect(added().filter((o) => o.id !== strayId)).toHaveLength(1));
    expect(find(strayId)).toBeUndefined();
    const made = added()[0];
    expect(state().selection).toEqual([made.id]);
    return made;
  }

  /** One Undo takes `made` away, and leaves nothing of the stray to undo. */
  function undoesAtOnce(made: WhiteboardObject, strayId: string) {
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find(made.id)).toBeUndefined();
    expect(find(strayId)).toBeUndefined();
    expect(canUndo()).toBe(false);
  }

  it("Cmd+V of the board's own copy", async () => {
    renderBoard();
    act(() => state().setSelection(["s1"]));
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    await waitFor(() => expect(clip.text).not.toBe(""));
    const stray = strayText();
    const made = await pasted(stray.id);
    expect(made).toMatchObject({ type: "sticky", content: "Idea" });
    undoesAtOnce(made, stray.id);
  });

  it("Cmd+V of text from elsewhere", async () => {
    clip.text = "Ship it";
    renderBoard();
    const stray = strayText();
    const made = await pasted(stray.id);
    expect(made).toMatchObject({ type: "sticky" });
    undoesAtOnce(made, stray.id);
  });

  it("Cmd+V of a picture", async () => {
    clip.images = ["image/png"];
    renderBoard();
    const stray = strayText();
    const made = await pasted(stray.id);
    expect(made).toMatchObject({ type: "image" });
    undoesAtOnce(made, stray.id);
  });

  it("a mouse's connector, its second click", () => {
    renderBoard();
    const stray = strayText();
    act(() => state().setTool("connector"));
    for (const [id, x, y] of [
      ["s1", 160, 150],
      ["r1", 540, 430],
    ] as const) {
      fireEvent(objectEl(id), pointerAt("pointerdown", "mouse", x, y));
      fireEvent(board(), pointerAt("pointerup", "mouse", x, y));
    }
    expect(find(stray.id)).toBeUndefined();
    const [made] = added();
    expect(made).toMatchObject({ type: "connector", fromId: "s1", toId: "r1" });
    expect(state().selection).toEqual([made.id]);
    undoesAtOnce(made, stray.id);
  });
});

describe("the + buttons", () => {
  const plus = (name: string) => screen.queryByRole("button", { name });

  it("beside one selected sticky: right, below and left, none above", () => {
    renderBoard();
    act(() => state().setSelection(["s1"]));
    expect(plus("Add sticky to the right")).toBeInTheDocument();
    expect(plus("Add sticky below")).toBeInTheDocument();
    expect(plus("Add sticky to the left")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-quick-add]")).toHaveLength(3);
    // Out of the Tab order, as the resize handles are.
    expect(plus("Add sticky below")).toHaveAttribute("tabindex", "-1");
  });

  it("each places the next sticky that way and opens it for its text", async () => {
    renderBoard();
    act(() => state().setSelection(["s1"]));
    fireEvent.click(plus("Add sticky to the left")!);
    const [next] = added();
    expect(next).toMatchObject({ x: s1.x - s1.w - 16, y: s1.y, color: s1.color });
    expect(state().editingObjectId).toBe(next.id);
    await editorOf(next.id);
    // Left blank, it goes, as any new note does.
    fireEvent.keyDown(await editorOf(next.id), { key: "Escape" });
    expect(find(next.id)).toBeUndefined();
  });

  it("aren't there for a locked sticky, two objects, another kind, an edit, or below 50%", () => {
    const locked = { ...s1, id: "s2", y: 300, locked: true };
    const words = textFixture({ id: "t1", boardId: BOARD, x: 700, y: 400, z: 4 });
    reset([s1, r1, locked, words]);
    renderBoard();
    const none = () => expect(document.querySelectorAll("[data-quick-add]")).toHaveLength(0);
    act(() => state().setSelection(["s2"]));
    none();
    act(() => state().setSelection(["s1", "r1"]));
    none();
    act(() => state().setSelection(["t1"]));
    none();
    act(() => state().setSelection(["s1"]));
    expect(document.querySelectorAll("[data-quick-add]")).toHaveLength(3);
    act(() => state().setCamera({ x: 0, y: 0, zoom: 0.4 }));
    none();
    act(() => state().setCamera({ x: 0, y: 0, zoom: 1 }));
    act(() => state().setEditingObjectId("s1"));
    none();
  });

  it("aren't there for a viewer", () => {
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} readOnly />
      </BoardPortalHost>
    );
    act(() => state().setSelection(["s1"]));
    expect(document.querySelectorAll("[data-quick-add]")).toHaveLength(0);
  });
});
