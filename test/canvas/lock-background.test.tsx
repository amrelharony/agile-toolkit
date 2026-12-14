/**
 * Locked objects are the board's background (canvas round 2 PR 7): a
 * locked column frame, an imported page, a template's header.
 *
 *  - Delete, Cut, the arrow keys and Select all pass them by, and say so
 *    in the board's status slot ("Kept 1 locked", "Left out 1 locked";
 *    lib/board-note), not in a toast the quiet /canvas page would hold.
 *  - A mouse's press on one that isn't selected starts a marquee, as on
 *    bare board; a marquee takes one only when it holds all of it. Shift-
 *    click or a right-click still selects it. The first press through one
 *    says so, once, in the slot too.
 *  - A finger held on one (a frame's body, which a finger presses as
 *    board) gets Unlock in the board menu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { cardFixture, frameFixture, shapeFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import {
  LOCKED_HINT_KEY,
  LOCKED_HINT_NOTE,
  lassoTakes,
  marqueeTakes,
  splitUserLocked,
} from "@/app/(tools)/canvas/lib/locked-background";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";

const BOARD = "board-locked";
// At the default camera a client point is the board point.
const bg = shapeFixture("rect", {
  id: "bg",
  boardId: BOARD,
  x: 0,
  y: 0,
  w: 700,
  h: 500,
  z: 1,
  locked: true,
});
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 2 });
// A story map's card: locked by its board (lib/live-boards), not its user.
const storyMap = frameFixture({
  id: "map",
  boardId: BOARD,
  x: 800,
  y: 600,
  w: 600,
  h: 300,
  z: 3,
  sourceRef: { tool: "story-mapper", entityId: "story-map" },
});
const mapCard = cardFixture({
  id: "map__c1",
  boardId: BOARD,
  x: 850,
  y: 620,
  w: 160,
  h: 80,
  z: 4,
  locked: true,
});

let restoreLayout: () => void;

function setBoard(objects: WhiteboardObject[], selection: string[] = []) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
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
  localStorage.clear();
  useBoardChromeStore.setState({ sheet: null, selectMore: false });
  setBoard([bg, s1]);
  vi.mocked(toast.info).mockClear();
  dismissBoardNote();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`)!;
const state = () => useCanvasStore.getState();
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const mouse = (el: Element, type: string, x: number, y: number, init: PointerEventInit = {}) =>
  fireEvent(el, pointerAt(type, "mouse", x, y, { button: 0, buttons: 1, ...init }));

/**
 * The board's status slot once the press's task ends (a board note shows
 * then), and that it said nothing as a toast.
 */
async function noteSlot(): Promise<HTMLElement> {
  await act(async () => {
    await Promise.resolve();
  });
  expect(toast.info).not.toHaveBeenCalled();
  const slot = screen.getByTestId("board-status-slot");
  expect(slot).toHaveAttribute("data-status", "note");
  return slot;
}

describe("the keys pass locked objects by", () => {
  it("Delete keeps them, and says so on the board", async () => {
    setBoard([bg, s1], ["bg", "s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(find("s1")).toBeUndefined();
    expect(find("bg")).toBeDefined();
    expect(await noteSlot()).toHaveTextContent("Kept 1 locked");
  });

  it("Cut keeps them too", async () => {
    setBoard([bg, s1], ["bg", "s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "x", ctrlKey: true });
    expect(find("s1")).toBeUndefined();
    expect(find("bg")).toBeDefined();
    expect(await noteSlot()).toHaveTextContent("Kept 1 locked");
  });

  it("Select all leaves them out", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "a", ctrlKey: true });
    expect(state().selection).toEqual(["s1"]);
    expect(await noteSlot()).toHaveTextContent("Left out 1 locked");
  });

  it("a viewer's Select all still takes everything (it changes nothing)", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    fireEvent.keyDown(board(), { key: "a", ctrlKey: true });
    expect(state().selection).toEqual(["bg", "s1"]);
  });

  it("the arrows move the rest, saying once per burst what stayed", async () => {
    setBoard([bg, s1], ["bg", "s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "ArrowRight" });
    expect(await noteSlot()).toHaveTextContent("Kept 1 locked");
    // Put away, the burst's next key doesn't say it again.
    act(() => dismissBoardNote());
    fireEvent.keyDown(board(), { key: "ArrowRight" });
    await waitFor(() => expect(find("s1")?.x).toBe(102));
    expect(find("bg")?.x).toBe(0);
    await act(async () => {
      await Promise.resolve();
    });
    expect(getBoardNote()).toBeNull();
  });
});

describe("a mouse's press on a locked object", () => {
  it("draws a marquee, as on bare board, which leaves the locked one out", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    mouse(objectEl("bg"), "pointerdown", 400, 300);
    expect(state().marquee).not.toBeNull();
    mouse(board(), "pointermove", 150, 150);
    expect(state().selection).toEqual(["s1"]);
    mouse(board(), "pointerup", 150, 150);
    // Not dragged.
    expect(find("bg")).toMatchObject({ x: 0, y: 0 });
  });

  it("says once how to reach one, on the board", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    mouse(objectEl("bg"), "pointerdown", 400, 300);
    mouse(board(), "pointerup", 400, 300);
    expect(await noteSlot()).toHaveTextContent(LOCKED_HINT_NOTE);
    expect(localStorage.getItem(LOCKED_HINT_KEY)).toBe("1");
    act(() => dismissBoardNote());
    mouse(objectEl("bg"), "pointerdown", 400, 300);
    mouse(board(), "pointerup", 400, 300);
    await act(async () => {
      await Promise.resolve();
    });
    expect(getBoardNote()).toBeNull();
  });

  it("selects it with Shift, or once selected", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    mouse(objectEl("bg"), "pointerdown", 400, 300, { shiftKey: true });
    expect(state().selection).toContain("bg");
    expect(state().marquee).toBeNull();
    mouse(board(), "pointerup", 400, 300);
    // Selected, a plain press keeps it (as any selected object).
    mouse(objectEl("bg"), "pointerdown", 400, 300);
    expect(state().marquee).toBeNull();
    expect(state().selection).toContain("bg");
  });

  it("a right-click selects it and opens its menu, with Unlock", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(objectEl("bg"), pointerAt("pointerdown", "mouse", 400, 300, { button: 2 }));
    expect(state().selection).toEqual(["bg"]);
    act(() => {
      objectEl("bg").dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: 400,
          clientY: 300,
        })
      );
    });
    const menu = screen.getByRole("menu", { name: "Object actions" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Unlock" }));
    expect(find("bg")?.locked).toBe(false);
  });
});

describe("a finger held on a locked frame", () => {
  it("gets Unlock first in the board menu", () => {
    const frame = frameFixture({
      id: "f1",
      boardId: BOARD,
      x: 0,
      y: 0,
      w: 700,
      h: 500,
      z: 1,
      locked: true,
    });
    setBoard([frame, s1]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    vi.useFakeTimers();
    fireEvent(objectEl("f1"), pointerAt("pointerdown", "touch", 500, 400));
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent(board(), pointerAt("pointerup", "touch", 500, 400));
    const menu = screen.getByRole("menu", { name: "Board actions" });
    const rows = within(menu).getAllByRole("menuitem");
    expect(rows[0]).toHaveTextContent("Unlock");
    // A finger's menu has no keyboard shortcuts.
    expect(within(menu).queryByRole("menuitem", { name: "Keyboard shortcuts" })).toBeNull();
    fireEvent.click(rows[0]);
    expect(find("f1")?.locked).toBe(false);
  });

  it("not on bare board, nor on an unlocked frame", () => {
    const frame = frameFixture({ id: "f1", boardId: BOARD, x: 0, y: 0, w: 700, h: 500, z: 1 });
    setBoard([frame, s1]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    vi.useFakeTimers();
    fireEvent(objectEl("f1"), pointerAt("pointerdown", "touch", 500, 400));
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent(board(), pointerAt("pointerup", "touch", 500, 400));
    const menu = screen.getByRole("menu", { name: "Board actions" });
    expect(within(menu).queryByRole("menuitem", { name: "Unlock" })).toBeNull();
  });
});

describe("marqueeTakes and lassoTakes", () => {
  const byId = new Map<string, WhiteboardObject>([
    ["bg", bg],
    ["s1", s1],
  ]);

  it("take an unlocked object on any overlap, a locked one only whole", () => {
    const part = { x: 50, y: 50, w: 100, h: 100 };
    expect(marqueeTakes(s1, part, byId)).toBe(true);
    expect(marqueeTakes(bg, part, byId)).toBe(false);
    expect(marqueeTakes(bg, { x: -10, y: -10, w: 720, h: 520 }, byId)).toBe(true);
    const around = [-10, -10, 710, -10, 710, 510, -10, 510];
    const corner = [-10, -10, 150, -10, 150, 150, -10, 150];
    expect(lassoTakes(bg, around, byId)).toBe(true);
    expect(lassoTakes(bg, corner, byId)).toBe(false);
    expect(lassoTakes(s1, corner, byId)).toBe(true);
  });

  it("split a live board's cards from the user's locks", () => {
    expect(splitUserLocked(["bg", "s1", "gone"], byId)).toEqual({
      locked: ["bg"],
      rest: ["s1", "gone"],
    });
    const live = new Map<string, WhiteboardObject>(
      [bg, s1, storyMap, mapCard].map((o) => [o.id, o] as [string, WhiteboardObject])
    );
    expect(splitUserLocked(["map__c1", "bg"], live)).toEqual({
      locked: ["bg"],
      rest: ["map__c1"],
    });
  });
});

describe("a live board's cards, locked by their board", () => {
  beforeEach(() => {
    setBoard([bg, s1, storyMap, mapCard]);
  });

  it("a mouse's press on one selects it, as before: no marquee", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    mouse(objectEl("map__c1"), "pointerdown", 900, 650);
    expect(state().selection).toEqual(["map__c1"]);
    expect(state().marquee).toBeNull();
    mouse(board(), "pointerup", 900, 650);
  });

  it("Select all takes them, leaving out only the user's", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "a", ctrlKey: true });
    expect(state().selection).toEqual(["s1", "map", "map__c1"]);
    expect(await noteSlot()).toHaveTextContent("Left out 1 locked");
  });

  it("Delete says where to change one, not that it kept a lock", async () => {
    setBoard([bg, s1, storyMap, mapCard], ["map__c1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(find("map__c1")).toBeDefined();
    const slot = await noteSlot();
    expect(slot).toHaveTextContent("Story Mapper");
    expect(slot).not.toHaveTextContent("Kept 1 locked");
  });
});
