/**
 * Duplicate, paste, Bring to front and Send to back give new z values. The
 * objects they move keep their order among themselves: they used to be
 * dealt out by when each was made, so a box sent behind its note came out
 * covering it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { stubBoardLayout } from "./touch-harness";
import { shapeFixture, stickyFixture, textFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { stackedFrom } from "@/app/(tools)/canvas/lib/z-step";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-stack";
// Made first to last; the box went to the back afterwards, and the note was
// brought over the label.
const made = (): WhiteboardObject[] => [
  stickyFixture({ id: "note", boardId: BOARD, x: 100, y: 100, z: 3 }),
  textFixture({ id: "label", boardId: BOARD, x: 120, y: 120, z: 2 }),
  shapeFixture("rect", { id: "box", boardId: BOARD, x: 80, y: 80, w: 300, h: 300, z: 1 }),
];

const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let restoreLayout: () => void;

const objects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
/** The kinds of `list`, bottom to top. */
const stack = (list: readonly WhiteboardObject[]) =>
  [...list].sort((a, b) => a.z - b.z).map((o) => o.type);
const copies = () => objects().filter((o) => !["note", "label", "box", "other"].includes(o.id));
const key = (k: string) =>
  fireEvent.keyDown(screen.getByRole("application"), { key: k, ctrlKey: true });

function open(list: WhiteboardObject[], selection: string[]) {
  useWorkspaceStore.setState({ whiteboardObjects: list });
  render(<WhiteboardCanvas boardId={BOARD} />);
  act(() => useCanvasStore.getState().setSelection(selection));
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  const system = {
    text: "",
    readText: async () => system.text,
    writeText: async (next: string) => {
      system.text = next;
    },
  };
  Object.defineProperty(navigator, "clipboard", { value: system, configurable: true });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [] });
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

describe("copies keep their originals' stacking", () => {
  it("in a duplicate", () => {
    open(made(), ["note", "label", "box"]);
    key("d");
    expect(copies()).toHaveLength(3);
    expect(stack(copies())).toEqual(["rect", "text", "sticky"]);
    // Over everything that was there.
    expect(Math.min(...copies().map((o) => o.z))).toBe(4);
  });

  it("in a paste", async () => {
    open(made(), ["note", "label", "box"]);
    key("c");
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toContain("canvas-clipboard")
    );
    key("v");
    await waitFor(() => expect(copies()).toHaveLength(3));
    expect(stack(copies())).toEqual(["rect", "text", "sticky"]);
  });
});

describe("the selection keeps its order among itself", () => {
  const other = () => stickyFixture({ id: "other", boardId: BOARD, x: 90, y: 90, z: 4 });

  it("brought to the front", () => {
    open([...made(), other()], ["note", "label", "box"]);
    key("]");
    const byZ = [...objects()].sort((a, b) => a.z - b.z).map((o) => o.id);
    expect(byZ).toEqual(["other", "box", "label", "note"]);
  });

  it("sent to the back", () => {
    open([{ ...other(), z: 0 }, ...made()], ["note", "label", "box"]);
    key("[");
    const byZ = [...objects()].sort((a, b) => a.z - b.z).map((o) => o.id);
    expect(byZ).toEqual(["box", "label", "note", "other"]);
  });
});

describe("stackedFrom", () => {
  it("tells objects that share a z apart by board order, and keeps the list's own", () => {
    const list = [
      { id: "a", z: 5 },
      { id: "b", z: 2 },
      { id: "c", z: 5 },
    ];
    expect(stackedFrom(list, 10)).toEqual([
      { id: "a", z: 11 },
      { id: "b", z: 10 },
      { id: "c", z: 12 },
    ]);
  });
});
