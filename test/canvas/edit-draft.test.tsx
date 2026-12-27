/**
 * What's typed is saved as it goes: a phone that closes the tab loses
 * nothing, and teammates read along. It is still one edit: one undo step,
 * and a new note left blank still goes. A note a teammate is typing in
 * stays theirs until they're done.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SimplePresence } from "@/lib/realtime/use-presence";
import {
  cardFixture,
  frameFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
} from "./object-fixtures";
import { stubBoardLayout, stubFrames } from "./touch-harness";

const presence = vi.hoisted(() => ({
  members: [] as SimplePresence[],
  setMembers: null as null | ((m: SimplePresence[]) => void),
  sent: [] as Record<string, unknown>[],
  self: { id: "me", name: "Me", color: "#f87171" },
}));
vi.mock("@/lib/whiteboard/use-canvas-presence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whiteboard/use-canvas-presence")>();
  const React = await import("react");
  const publish = (patch: Record<string, unknown>) => void presence.sent.push(patch);
  return {
    ...actual,
    useCanvasPresence: () => {
      const [members, setMembers] = React.useState(presence.members);
      presence.setMembers = setMembers;
      return { members, publish, self: presence.self, authFailed: false };
    },
  };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { DRAFT_EVERY_MS, TYPING_IDLE_MS } from "@/app/(tools)/canvas/hooks/use-edit-draft";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { sanitizeCanvasPresence } from "@/lib/whiteboard/use-canvas-presence";

const BOARD = "board-1";
// A frame's name: the plain editor, which a test can type in.
const frame = frameFixture({ id: "f", boardId: BOARD, x: 0, y: 0, w: 300, h: 200, label: "Glad" });
const note = stickyFixture({ id: "n", boardId: BOARD, x: 400, y: 0, content: "Theirs" });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  presence.members = [];
  presence.sent.length = 0;
  useCanvasStore.setState({ selection: [], tool: "select", editingObjectId: null });
});
afterEach(() => {
  cleanup();
  frames.restore();
  restoreLayout();
  vi.useRealTimers();
});

const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const label = () => (find("f") as { label: string }).label;
function renderBoard(objects: WhiteboardObject[] = [frame, note]) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  render(<WhiteboardCanvas boardId={BOARD} />);
}
const open = (id: string) => act(() => useCanvasStore.getState().setEditingObjectId(id));
const field = () => document.querySelector("textarea[maxlength]") as HTMLTextAreaElement;
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const undo = () =>
  fireEvent.keyDown(screen.getByRole("application"), { key: "z", ctrlKey: true, bubbles: true });

describe("a draft", () => {
  it("is on the board while the editor is still open", () => {
    renderBoard();
    open("f");
    type("Glad things");
    expect(label()).toBe("Glad");
    pass(DRAFT_EVERY_MS);
    expect(label()).toBe("Glad things");
    expect(useCanvasStore.getState().editingObjectId).toBe("f");
  });

  it("is saved at once as the page is hidden or closed", () => {
    renderBoard();
    open("f");
    type("Going");
    fireEvent(window, new Event("pagehide"));
    expect(label()).toBe("Going");
  });

  it("changes nothing until something is typed", () => {
    renderBoard();
    open("f");
    pass(5 * DRAFT_EVERY_MS);
    expect(find("f")!.version).toBe(frame.version);
  });

  it("and the edit it's part of are one undo step", () => {
    renderBoard();
    open("f");
    type("Glad t");
    pass(DRAFT_EVERY_MS);
    type("Glad things");
    pass(DRAFT_EVERY_MS);
    type("Glad things!");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(label()).toBe("Glad things!");
    undo();
    expect(label()).toBe("Glad");
  });

  it("typed and taken back leaves no undo step", () => {
    renderBoard();
    // A change before it, for the undo to reach.
    open("f");
    type("First");
    fireEvent.keyDown(field(), { key: "Escape" });
    open("f");
    type("Second");
    pass(DRAFT_EVERY_MS);
    type("First");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(label()).toBe("First");
    undo();
    expect(label()).toBe("Glad");
  });
});

describe("an editor left open while a teammate writes in the same object", () => {
  const at = { id: "o", boardId: BOARD, x: 0, y: 0, w: 200, h: 100 };
  const box = () => document.querySelector("textarea") as HTMLTextAreaElement;
  /** The teammate's words, landing here. */
  const landing = (patch: object) =>
    act(() =>
      useWorkspaceStore.setState((s) => ({
        whiteboardObjects: s.whiteboardObjects!.map((o) =>
          o.id === "o" ? ({ ...o, ...patch, version: o.version + 5 } as WhiteboardObject) : o
        ),
      }))
    );
  const kinds: [string, WhiteboardObject, string][] = [
    ["a frame", frameFixture({ ...at, label: "Old" }), "label"],
    ["a card", cardFixture({ ...at, title: "Old" }), "title"],
    ["a shape", shapeFixture("rect", { ...at, content: "Old" }), "content"],
    ["a topic", mindMapNodeFixture({ ...at, text: "Old" }), "text"],
  ];

  it.each(kinds)("%s: with nothing typed here, their words stay", (_, made, words) => {
    renderBoard([made]);
    open("o");
    landing({ [words]: "Theirs" });
    act(() => box().blur());
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    expect(find("o")).toMatchObject({ [words]: "Theirs", version: made.version + 5 });
    // Typed here, it says what was typed: what it said before their change too.
    open("o");
    fireEvent.change(box(), { target: { value: "Old" } });
    act(() => box().blur());
    expect(find("o")).toMatchObject({ [words]: "Old" });
  });

  it("a note: the same", async () => {
    vi.useRealTimers();
    renderBoard([stickyFixture({ ...at, content: "Old" })]);
    open("o");
    const editor = await waitFor(() => document.querySelector<HTMLElement>(".ProseMirror")!);
    landing({ content: "<p>Theirs</p>" });
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    expect(find("o")).toMatchObject({ content: "<p>Theirs</p>" });
  });

  it("words of mine they changed after my last draft stay as they left them", () => {
    renderBoard([frameFixture({ ...at, label: "Old" })]);
    open("o");
    type("Mine");
    pass(DRAFT_EVERY_MS);
    landing({ label: "Mine and theirs" });
    act(() => field().blur());
    expect(find("o")).toMatchObject({ label: "Mine and theirs" });
  });

  it("typed and taken back after a draft: the draft goes", () => {
    renderBoard([frameFixture({ ...at, label: "Old" })]);
    open("o");
    type("Mine");
    pass(DRAFT_EVERY_MS);
    type("Old");
    act(() => field().blur());
    expect(find("o")).toMatchObject({ label: "Old" });
  });
});

describe("typing together", () => {
  const mona = (extra: Partial<SimplePresence>): SimplePresence => ({
    id: "mona",
    name: "Mona",
    color: "#f472b6",
    ...extra,
  });

  it("tells teammates where I'm typing, until I stop", () => {
    renderBoard();
    open("f");
    expect(presence.sent.at(-1)).toEqual({ editing: "f" });
    pass(TYPING_IDLE_MS + DRAFT_EVERY_MS);
    expect(presence.sent.at(-1)).toEqual({ editing: undefined });
    type("Back");
    pass(DRAFT_EVERY_MS);
    expect(presence.sent.at(-1)).toEqual({ editing: "f" });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(presence.sent.at(-1)).toEqual({ editing: undefined });
  });

  it("says who is typing in a note, and keeps it closed to others until they're done", () => {
    renderBoard();
    act(() => presence.setMembers!([mona({ editing: "n" })]));
    expect(screen.getByText("Mona is typing")).toBeInTheDocument();
    open("n");
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    act(() => presence.setMembers!([mona({ selection: ["n"] })]));
    expect(screen.queryByText("Mona is typing")).toBeNull();
    // Selected by a finger, which has no pointer: her name is on it.
    expect(screen.getByText("Mona")).toBeInTheDocument();
    open("n");
    expect(useCanvasStore.getState().editingObjectId).toBe("n");
  });

  it("the presence sanitiser keeps `editing`, and only a sane one", () => {
    expect(sanitizeCanvasPresence(mona({ editing: "n" }))?.editing).toBe("n");
    expect(sanitizeCanvasPresence({ ...mona({}), editing: 4 })?.editing).toBeUndefined();
    expect(sanitizeCanvasPresence({ ...mona({}), editing: "x".repeat(600) })?.editing).toBe(
      undefined
    );
  });
});
