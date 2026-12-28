/**
 * Placing something and typing: the words go into it. A text box, a card
 * and a mind map open for typing as they're placed, with a mouse as with a
 * finger; a shape (or a vote, a timer) is left selected, and the first
 * character typed opens it. Those letters used to be read as single-key
 * shortcuts and armed other tools. A new comment's field has focus, and a
 * pin closed with nothing said goes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { shapeFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { isTypingKey } from "@/app/(tools)/canvas/hooks/use-type-after-placing";
import { useCanvasStore, type CanvasTool } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { forgetLocalDataInMemory } from "@/lib/utils/local-data-resets";

const BOARD = "board-typing";
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  sessionStorage.clear();
  useBoardChromeStore.setState({ keepToolLocked: false, sheet: null, commentThreadId: null });
  useWorkspaceStore.setState({ whiteboardObjects: [], whiteboardCommentThreads: [] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    drawing: null,
    marquee: null,
    presentationFrameIndex: null,
  });
  render(<WhiteboardCanvas boardId={BOARD} />);
});
afterEach(() => {
  cleanup();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const state = () => useCanvasStore.getState();
const objects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const threads = () => useWorkspaceStore.getState().whiteboardCommentThreads ?? [];
function place(tool: CanvasTool) {
  act(() => state().setTool(tool));
  fireEvent(board(), pointerAt("pointerdown", "mouse", 400, 300));
  fireEvent(board(), pointerAt("pointerup", "mouse", 400, 300));
  // An editor that opened has focus already.
  if (state().editingObjectId === null) act(() => board().focus());
}

describe("typing after placing with a mouse", () => {
  it.each(["text", "card", "mindMap"] as const)("opens a new %s for its text", (tool) => {
    place(tool);
    expect(objects()).toHaveLength(1);
    expect(state()).toMatchObject({ tool: "select", editingObjectId: objects()[0].id });
  });

  it.each(["rect", "ellipse", "diagramShape", "voting"] as const)(
    "types into a new %s, arming no tool",
    (tool) => {
      place(tool);
      const [made] = objects();
      // Placed, it's selected with its handles, not open.
      expect(state()).toMatchObject({ selection: [made.id], editingObjectId: null });
      fireEvent.keyDown(board(), { key: "r" });
      expect(state()).toMatchObject({ tool: "select", editingObjectId: made.id });
      // The key's own default types into the editor, which has focus.
      expect(document.activeElement?.closest("[data-canvas-object-id]")).toHaveAttribute(
        "data-canvas-object-id",
        made.id
      );
    }
  );

  it("leaves Delete to a shape just placed", () => {
    place("rect");
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(objects()).toHaveLength(0);
  });

  it("gives the letters back to shortcuts after a press, or on any other selected shape", () => {
    place("rect");
    fireEvent(board(), pointerAt("pointerdown", "mouse", 40, 40));
    fireEvent(board(), pointerAt("pointerup", "mouse", 40, 40));
    act(() => state().setSelection([objects()[0].id]));
    fireEvent.keyDown(board(), { key: "r" });
    expect(state()).toMatchObject({ tool: "rect", editingObjectId: null });
    const other = shapeFixture("rect", { id: "other", boardId: BOARD, x: 600, y: 400 });
    act(() => {
      useWorkspaceStore.setState({ whiteboardObjects: [other] as WhiteboardObject[] });
      state().setTool("select");
      state().setSelection(["other"]);
    });
    fireEvent.keyDown(board(), { key: "n" });
    expect(state()).toMatchObject({ tool: "sticky", editingObjectId: null });
  });

  it("gives them back once Enter has edited it: the next letter types over nothing", () => {
    place("rect");
    fireEvent.keyDown(board(), { key: "Enter" });
    const words = screen.getByRole("textbox", { name: "Shape text" });
    fireEvent.change(words, { target: { value: "Review" } });
    fireEvent.keyDown(words, { key: "Escape" });
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "o" });
    expect(state()).toMatchObject({ tool: "ellipse", editingObjectId: null });
    expect(objects()[0]).toMatchObject({ content: "Review" });
  });

  it("selects a timer, a Kanban, a table and a vote as they're placed", () => {
    for (const tool of ["timer", "kanban", "table", "voting"] as const) {
      act(() => useWorkspaceStore.setState({ whiteboardObjects: [] }));
      place(tool);
      expect(state().selection, tool).toEqual([objects()[0].id]);
    }
  });

  it("counts characters, dead keys and AltGr as typing; not Space or a chord", () => {
    const key = (k: string, init: KeyboardEventInit = {}) =>
      isTypingKey(new KeyboardEvent("keydown", { key: k, ...init }));
    for (const k of ["a", "ش", "لا", "é", "7", "?", "Dead", "Process"]) {
      expect(key(k), k).toBe(true);
    }
    expect(key("@", { ctrlKey: true, altKey: true, modifierAltGraph: true })).toBe(true);
    for (const k of [" ", "Enter", "Delete", "ArrowUp", "Escape", "Shift"]) {
      expect(key(k), k).toBe(false);
    }
    expect(key("d", { ctrlKey: true })).toBe(false);
    expect(key("c", { metaKey: true })).toBe(false);
  });
});

describe("a new comment", () => {
  const field = () => screen.getByRole("textbox", { name: "Comment" });

  it("has its field focused, and is a Comment until something is said", async () => {
    place("comment");
    await waitFor(() => expect(field()).toHaveFocus());
    fireEvent.change(field(), { target: { value: "Why this?" } });
    const send = screen.getByRole("button", { name: "Comment" });
    send.focus();
    fireEvent.click(send);
    expect(threads()[0].comments.map((c) => c.text)).toEqual(["Why this?"]);
    // The button is off now: focus goes on in the field, not to the page.
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveFocus();
    act(() => useBoardChromeStore.getState().openCommentThread(null));
    expect(threads()).toHaveLength(1);
  });

  it("goes with its pin on Esc, or closed, with nothing said", () => {
    place("comment");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(threads()).toHaveLength(0);
    place("comment");
    fireEvent.click(screen.getByRole("button", { name: "Close thread" }));
    expect(threads()).toHaveLength(0);
  });

  it.each(["beforeunload", "pagehide"])(
    "goes with its pin as the page does, by a reload or a closed tab: %s",
    (event) => {
      place("comment");
      act(() => void window.dispatchEvent(new Event(event)));
      expect(threads()).toHaveLength(0);
      // One with unsent text stays, its text kept for it.
      place("comment");
      fireEvent.change(field(), { target: { value: "Half a thou" } });
      act(() => void window.dispatchEvent(new Event(event)));
      expect(threads()).toHaveLength(1);
      expect(field()).toHaveValue("Half a thou");
      // And a teammate's.
      const theirs = { id: "theirs", boardId: BOARD, x: 5, y: 5, comments: [] };
      act(() => useWorkspaceStore.getState().upsertWhiteboardCommentThread(theirs));
      act(() => useBoardChromeStore.getState().openCommentThread("theirs"));
      act(() => void window.dispatchEvent(new Event(event)));
      expect(threads()).toHaveLength(2);
    }
  );

  it("writes nothing as a page whose data was cleared or restored goes", () => {
    place("comment");
    act(() => forgetLocalDataInMemory("restored"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(threads()).toHaveLength(1);
  });

  it("stays with unsent text in it, and so does a teammate's empty pin", () => {
    place("comment");
    fireEvent.change(field(), { target: { value: "Half a thou" } });
    fireEvent.click(screen.getByRole("button", { name: "Close thread" }));
    expect(threads()).toHaveLength(1);
    const theirs = { id: "theirs", boardId: BOARD, x: 5, y: 5, comments: [] };
    act(() => useWorkspaceStore.getState().upsertWhiteboardCommentThread(theirs));
    act(() => useBoardChromeStore.getState().openCommentThread("theirs"));
    act(() => useBoardChromeStore.getState().openCommentThread(null));
    expect(threads().map((t) => t.id)).toContain("theirs");
  });
});
