/**
 * A frame's own text: its name, none when only spaces are typed, and its
 * speaker notes, kept however the field is left. A press on the board takes
 * the field away with the selection, before any blur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { cardFixture, frameFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCard, WhiteboardFrame } from "@/lib/stores/workspace-types";

const BOARD = "board-frame-text";
const frame = frameFixture({
  id: "f1",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 400,
  h: 300,
  label: "Plan",
});
const card = cardFixture({ id: "c1", boardId: BOARD, x: 600, y: 100, title: "Login" });
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  useWorkspaceStore.setState({ whiteboardObjects: [frame, card] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: ["f1"],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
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
const find = <T,>(id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as T;
const field = (name: string) => screen.getByRole("textbox", { name });
const undo = () => fireEvent.keyDown(board(), { key: "z", ctrlKey: true });

describe("a frame's name", () => {
  it("is none when only spaces are typed, as a card's title is", () => {
    for (const [id, name] of [
      ["f1", "Frame name"],
      ["c1", "Card title"],
    ]) {
      fireEvent.doubleClick(document.querySelector(`[data-canvas-object-id="${id}"]`)!);
      fireEvent.change(field(name), { target: { value: "   " } });
      fireEvent.keyDown(field(name), { key: "Enter" });
    }
    expect(find<WhiteboardFrame>("f1").label).toBe("");
    expect(find<WhiteboardCard>("c1").title).toBe("");
  });
});

describe("a frame's speaker notes", () => {
  const pill = () => screen.getByRole("button", { name: /speaker notes$/ });
  const notes = () => find<WhiteboardFrame>("f1").presenterNotes;

  it("are kept as a press on the board takes the field away, in one undo step", () => {
    fireEvent.click(pill());
    fireEvent.change(field("Speaker notes"), { target: { value: "Say hello" } });
    fireEvent(board(), pointerAt("pointerdown", "mouse", 700, 500));
    fireEvent(board(), pointerAt("pointerup", "mouse", 700, 500));
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(notes()).toBe("Say hello");
    undo();
    expect(notes()).toBeUndefined();
  });

  it("are kept, once, as the field is left or its button closes it", () => {
    fireEvent.click(pill());
    fireEvent.change(field("Speaker notes"), { target: { value: "One" } });
    fireEvent.blur(field("Speaker notes"));
    expect(notes()).toBe("One");
    fireEvent.click(pill());
    fireEvent.change(field("Speaker notes"), { target: { value: "Two" } });
    // Its press leaves the field alone, or the click would open it again.
    expect(fireEvent.mouseDown(pill())).toBe(false);
    fireEvent.click(pill());
    expect(screen.queryByRole("textbox", { name: "Speaker notes" })).toBeNull();
    expect(notes()).toBe("Two");
    expect(pill()).toHaveFocus();
    undo();
    expect(notes()).toBe("One");
  });

  it("leave the board its keys after Esc, and Esc again", () => {
    fireEvent.click(pill());
    fireEvent.keyDown(field("Speaker notes"), { key: "Escape" });
    expect(pill()).toHaveFocus();
    fireEvent.keyDown(pill(), { key: "Escape" });
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(board()).toHaveFocus();
  });
});
