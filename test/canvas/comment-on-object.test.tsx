/**
 * A comment on something on the board: the Comment tool pins it there, it
 * moves with it, and deleting the thing doesn't take the talk with it.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { objectMenuFacts } from "@/app/(tools)/canvas/hooks/use-selection-actions";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { pinWorldPoint } from "@/lib/whiteboard/comment-pin";

const BOARD = "board-pin";
const note = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 100 });
let restore: () => void = () => {};
const board = () => screen.getByRole("application");
const node = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const threads = () => useWorkspaceStore.getState().whiteboardCommentThreads ?? [];
const say = (text: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "Comment" }), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Comment" }));
};
const press = (type: string, x: number, y: number) => {
  fireEvent(node("s1"), pointerAt("pointerdown", type, x, y));
  fireEvent(node("s1"), pointerAt("pointerup", type, x, y));
};
const at = (o: WhiteboardObject) => new Map([[o.id, o]]);

beforeEach(() => {
  restore = stubBoardLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [note], whiteboardCommentThreads: [] });
  useBoardChromeStore.setState({ sheet: null, commentThreadId: null });
  useCanvasStore.setState({
    tool: "comment",
    selection: [],
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
  });
});
afterEach(() => restore());

describe("the Comment tool on an object", () => {
  it.each(["mouse", "touch"])("pins a thread to it where a %s pressed", (type) => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    press(type, 250, 125);
    expect(threads()).toMatchObject([{ objectId: "s1", spot: { x: 0.75, y: 0.25 } }]);
    expect(useBoardChromeStore.getState().commentThreadId).toBe(threads()[0].id);
    expect(useCanvasStore.getState()).toMatchObject({ tool: "select", drag: null, selection: [] });
  });

  it("works for a commenter, and for a viewer it only selects", () => {
    const view = render(<WhiteboardCanvas boardId={BOARD} readOnly canComment />);
    press("mouse", 200, 150);
    expect(threads()).toHaveLength(1);
    view.unmount();
    useCanvasStore.setState({ tool: "comment" });
    useWorkspaceStore.setState({ whiteboardCommentThreads: [] });
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    press("mouse", 200, 150);
    expect(threads()).toHaveLength(0);
  });

  it("the pin keeps its spot as the object moves and grows", () => {
    const thread = { x: 0, y: 0, objectId: "s1", spot: { x: 0.75, y: 0.25 } };
    expect(pinWorldPoint(thread, at(note))).toEqual({ x: 250, y: 125 });
    expect(pinWorldPoint(thread, at({ ...note, x: 500, w: 400 }))).toEqual({ x: 800, y: 125 });
    // One from before pins kept a spot: the corner, as it was.
    expect(pinWorldPoint({ ...thread, spot: undefined }, at(note))).toEqual({ x: 296, y: 196 });
  });

  it("a second comment's field takes the typing while the first is open", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    press("mouse", 250, 125);
    say("First");
    act(() => useCanvasStore.setState({ tool: "comment" }));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 600, 400));
    fireEvent(board(), pointerAt("pointerup", "mouse", 600, 400));
    await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
    const field = screen.getByRole("textbox", { name: "Comment" });
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
  });

  it("deleting the object keeps what was said, and undoing it brings the pin back", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    press("mouse", 250, 125);
    say("Who owns this?");
    act(() => useBoardChromeStore.getState().closeSheet());
    const pins = () => screen.queryAllByRole("button", { name: /^Comment thread/ });
    expect(pins()).toHaveLength(1);
    act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["s1"]));
    expect(threads()).toMatchObject([{ objectId: "s1", x: 250, y: 125 }]);
    expect(pins()).toHaveLength(0);
    act(() => useWorkspaceStore.getState().upsertWhiteboardObject(note));
    expect(pins()).toHaveLength(1);
  });
});

describe("the object menu's Comment", () => {
  it("is for one object a pin can stay on", () => {
    expect(objectMenuFacts([note], false).comment).toBe(true);
    expect(objectMenuFacts([note], true).comment).toBe(true);
    expect(objectMenuFacts([note, { ...note, id: "s2" }], false).comment).toBe(false);
    expect(objectMenuFacts([{ ...note, type: "line" } as never], false).comment).toBe(false);
  });
});
