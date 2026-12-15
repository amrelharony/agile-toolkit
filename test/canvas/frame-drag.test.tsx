/**
 * Frames carry their contents (Canvas round 2, PR 10), on the whole board:
 *
 *  - a frame dragged (by its tab, or its body once selected) takes what it
 *    holds along and goes under it, its locked things staying put, as one
 *    undo step; Alt, or a finger's Move frame alone, moves it by itself;
 *  - a mouse's press on an unselected frame's body starts a marquee, which
 *    takes the frame only round all of it;
 *  - the tab counts what it holds, a drag lights up the frame it takes
 *    objects into, and the drop records the frame and goes over it;
 *  - a sticky made in a frame takes the frame's sticky colour;
 *  - the frame's menu: Select contents, Tidy contents, New sticky colour,
 *    Delete frame (what it holds stays) and Delete with contents, and
 *    what they say, a board note in the board's status slot.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { frameFixture, shapeFixture, stickyFixture, textFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { keptLockedNote, leftOutLockedNote } from "@/app/(tools)/canvas/lib/locked-background";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";

const BOARD = "board-frames";
// "Glad", drawn after (over) what's in it.
const frame = frameFixture({
  id: "f",
  boardId: BOARD,
  label: "Glad",
  x: 100,
  y: 100,
  w: 400,
  h: 300,
  z: 5,
});
const a = stickyFixture({ id: "a", boardId: BOARD, x: 150, y: 150, w: 80, h: 80, z: 2 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 300, y: 250, w: 80, h: 80, z: 3 });
const locked = stickyFixture({
  id: "lk",
  boardId: BOARD,
  x: 400,
  y: 150,
  w: 60,
  h: 60,
  z: 4,
  locked: true,
});
const heading = textFixture({ id: "t", boardId: BOARD, x: 120, y: 110, w: 200, h: 30, z: 6 });
const outside = stickyFixture({ id: "o", boardId: BOARD, x: 600, y: 100, w: 60, h: 60, z: 7 });
const ALL: WhiteboardObject[] = [frame, a, b, locked, heading, outside];

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

function setBoard(objects: WhiteboardObject[] = ALL, selection: string[] = []) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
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
  frames = stubFrames();
  localStorage.clear();
  useBoardChromeStore.setState({ sheet: null, selectMore: false, frameAloneId: null });
  setBoard();
});

afterEach(() => {
  cleanup();
  frames.restore();
  restoreLayout();
  vi.restoreAllMocks();
});

const renderBoard = () => render(<WhiteboardCanvas boardId={BOARD} />);
const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`)!;
const tabEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-title-tab="${id}"]`)!;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const state = () => useCanvasStore.getState();

/** A press on `el` at (x, y), a move by (dx, dy), and the lift. */
function dragFrom(
  el: Element,
  x: number,
  y: number,
  dx: number,
  dy: number,
  type = "mouse",
  init: PointerEventInit = {}
) {
  fireEvent(el, pointerAt("pointerdown", type, x, y, init));
  fireEvent(board(), pointerAt("pointermove", type, x + dx, y + dy, init));
  act(() => frames.run());
  fireEvent(board(), pointerAt("pointerup", type, x + dx, y + dy, init));
}

/** A mouse's right-click on `el`: its press, then its menu event. */
function rightClick(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "mouse", x, y, { button: 2, buttons: 2 }));
  act(() => {
    el.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: x,
        clientY: y,
      })
    );
  });
  fireEvent(el, pointerAt("pointerup", "mouse", x, y, { button: 2 }));
}

describe("a frame dragged", () => {
  it("takes what it holds along by its tab, leaves its locked things, and goes under the rest", () => {
    renderBoard();
    dragFrom(tabEl("f"), 150, 90, 40, 20);
    expect(find("f")).toMatchObject({ x: 140, y: 120 });
    expect(find("a")).toMatchObject({ x: 190, y: 170 });
    expect(find("b")).toMatchObject({ x: 340, y: 270 });
    expect(find("t")).toMatchObject({ x: 160, y: 130 });
    // Locked: the board's background, it stays; and what's outside too.
    expect(find("lk")).toMatchObject({ x: 400, y: 150 });
    expect(find("o")).toMatchObject({ x: 600, y: 100 });
    // Under all it carried, so they show over it wherever it lands.
    expect(find("f")!.z).toBeLessThan(Math.min(find("a")!.z, find("b")!.z, find("t")!.z));
    // Only the frame is selected: its contents came along.
    expect(state().selection).toEqual(["f"]);
  });

  it("takes them along from its body once it's selected, with a mouse or a finger", () => {
    setBoard(ALL, ["f"]);
    renderBoard();
    dragFrom(objectEl("f"), 450, 350, 40, 20);
    expect(find("f")).toMatchObject({ x: 140, y: 120 });
    expect(find("a")).toMatchObject({ x: 190, y: 170 });
    dragFrom(objectEl("f"), 450, 350, -40, -20, "touch");
    expect(find("f")).toMatchObject({ x: 100, y: 100 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
  });

  it("moves by itself with Alt", () => {
    renderBoard();
    dragFrom(tabEl("f"), 150, 90, 40, 20, "mouse", { altKey: true });
    expect(find("f")).toMatchObject({ x: 140, y: 120, z: 5 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
    expect(find("b")).toMatchObject({ x: 300, y: 250 });
  });

  it("moves by itself once with a finger's Move frame alone, which says so with a Cancel", () => {
    setBoard(ALL, ["f"]);
    renderBoard();
    act(() => useBoardChromeStore.getState().setFrameAloneId("f"));
    expect(screen.getByTestId("board-status-slot")).toHaveTextContent("Frame moves alone");
    dragFrom(objectEl("f"), 450, 350, 40, 20, "touch");
    expect(find("f")).toMatchObject({ x: 140, y: 120 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
    // Used up: the next drag carries them again.
    expect(useBoardChromeStore.getState().frameAloneId).toBeNull();
    dragFrom(objectEl("f"), 450, 350, 10, 0, "touch");
    expect(find("a")).toMatchObject({ x: 160, y: 150 });
  });

  it("is one undo step, its z with it", () => {
    renderBoard();
    dragFrom(tabEl("f"), 150, 90, 40, 20);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("f")).toMatchObject({ x: 100, y: 100, z: 5 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
    expect(find("b")).toMatchObject({ x: 300, y: 250 });
    expect(find("t")).toMatchObject({ x: 120, y: 110 });
  });
});

describe("a frame moved with the arrow keys", () => {
  /** A burst of `key` presses, flushed, then the key let go. */
  function nudge(key: string, times: number, init: KeyboardEventInit = {}) {
    for (let i = 0; i < times; i++) fireEvent.keyDown(board(), { key, ...init });
    act(() => frames.run());
    fireEvent.keyUp(board(), { key, ...init });
  }

  it("takes what it holds along but its locked things, as one undo step", () => {
    setBoard(ALL, ["f"]);
    renderBoard();
    nudge("ArrowRight", 3, { shiftKey: true });
    expect(find("f")).toMatchObject({ x: 130, y: 100 });
    expect(find("a")).toMatchObject({ x: 180, y: 150 });
    expect(find("b")).toMatchObject({ x: 330, y: 250 });
    expect(find("t")).toMatchObject({ x: 150, y: 110 });
    expect(find("lk")).toMatchObject({ x: 400, y: 150 });
    expect(find("o")).toMatchObject({ x: 600, y: 100 });
    expect(tabEl("f")).toHaveTextContent("Glad · 3");
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("f")).toMatchObject({ x: 100, y: 100 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
  });

  it("moves by itself with Alt, or once with Move frame alone", () => {
    setBoard(ALL, ["f"]);
    renderBoard();
    nudge("ArrowDown", 2, { altKey: true });
    expect(find("f")).toMatchObject({ x: 100, y: 102 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
    act(() => useBoardChromeStore.getState().setFrameAloneId("f"));
    nudge("ArrowDown", 1);
    expect(find("f")).toMatchObject({ y: 103 });
    expect(find("a")).toMatchObject({ y: 150 });
    // Used up: the next burst carries them again.
    expect(useBoardChromeStore.getState().frameAloneId).toBeNull();
    nudge("ArrowDown", 1);
    expect(find("f")).toMatchObject({ y: 104 });
    expect(find("a")).toMatchObject({ y: 151 });
  });
});

describe("a group that crosses a frame's edge", () => {
  // b in Glad, its group-mate just past Glad's right edge (its centre out).
  const mate = stickyFixture({
    id: "m",
    boardId: BOARD,
    x: 480,
    y: 260,
    w: 60,
    h: 60,
    z: 8,
    groupId: "g",
  });
  const grouped = [frame, a, { ...b, groupId: "g" }, locked, heading, outside, mate];

  it("goes with the frame whole", () => {
    setBoard(grouped);
    renderBoard();
    dragFrom(tabEl("f"), 150, 90, 40, 20);
    expect(find("b")).toMatchObject({ x: 340, y: 270 });
    expect(find("m")).toMatchObject({ x: 520, y: 280 });
    expect(find("o")).toMatchObject({ x: 600, y: 100 });
  });

  it("is tidied into the frame whole, as one", () => {
    setBoard(grouped);
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tidy contents" }));
    const [nb, nm] = [find("b")!, find("m")!];
    expect(nb.x).not.toBe(300);
    expect({ dx: nm.x - nb.x, dy: nm.y - nb.y }).toEqual({ dx: 180, dy: 10 });
    // In the frame now, and recorded so.
    expect(nm.x + nm.w / 2).toBeLessThan(500);
    expect(nm).toMatchObject({ frameId: "f" });
  });

  it("is tidied into one of two frames tidied together, whole and once", () => {
    const column = (id: string, label: string, x: number, z: number) =>
      frameFixture({ id, boardId: BOARD, label, x, y: 100, w: 440, h: 600, z });
    const note = (id: string, x: number, y: number, z: number, extra = {}) =>
      stickyFixture({ id, boardId: BOARD, x, y, w: 200, h: 160, z, ...extra });
    // An affinity group: g1 in Glad, g2 just inside Sad.
    const pair = { w: 100, h: 100, groupId: "g" };
    setBoard(
      [
        column("glad", "Glad", 0, 1),
        column("sad", "Sad", 456, 2),
        note("n1", 40, 140, 3),
        note("n2", 200, 330, 4),
        note("g1", 300, 520, 5, pair),
        note("g2", 460, 520, 6, pair),
        note("s1", 600, 300, 7),
      ],
      ["glad", "sad"]
    );
    renderBoard();
    rightClick(objectEl("glad"), 20, 650);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tidy contents" }));
    // Glad's (the first, on a tie): its one column (the group's too wide
    // for two), the group under its notes, and Sad's note alone in Sad.
    expect(find("n1")).toMatchObject({ x: 16, y: 116 });
    expect(find("n2")).toMatchObject({ x: 16, y: 292 });
    expect(find("g1")).toMatchObject({ x: 16, y: 468, frameId: "glad" });
    expect(find("g2")).toMatchObject({ x: 176, y: 468, frameId: "glad" });
    expect(find("s1")).toMatchObject({ x: 472, y: 116 });
    expect(tabEl("glad")).toHaveTextContent("Glad · 4");
    expect(tabEl("sad")).toHaveTextContent("Sad · 1");
    expect(toast).toHaveBeenLastCalledWith("Tidied 5 objects", expect.anything());
  });
});

describe("a frame's copy", () => {
  const notOutside = ALL.filter((o) => o.id !== "o");
  const frameCopies = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.type === "frame" && o.id !== "f"
    );

  it("lands beside the frame on a duplicate, takes nothing it holds, and drags away alone", () => {
    setBoard(notOutside, ["f"]);
    renderBoard();
    fireEvent.keyDown(board(), { key: "d", ctrlKey: true });
    const [copy] = frameCopies();
    // Level with it, past its right edge: over it, the copy would be the
    // topmost frame there and take all it holds.
    expect(copy).toMatchObject({ x: 532, y: 100, w: 400, h: 300 });
    expect(tabEl("f")).toHaveTextContent("Glad · 3");
    expect(tabEl(copy.id)).not.toHaveTextContent("·");
    expect(state().selection).toEqual([copy.id]);
    dragFrom(objectEl(copy.id), 800, 300, 100, 0);
    expect(find(copy.id)).toMatchObject({ x: 632, y: 100 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
    expect(find("b")).toMatchObject({ x: 300, y: 250 });
    expect(tabEl("f")).toHaveTextContent("Glad · 3");
  });

  it("brings copies of what's duplicated with it, the next copy past the last", () => {
    setBoard(notOutside, ["f"]);
    renderBoard();
    fireEvent.keyDown(board(), { key: "d", ctrlKey: true });
    act(() => useCanvasStore.getState().setSelection(["f", "a", "b"]));
    fireEvent.keyDown(board(), { key: "d", ctrlKey: true });
    const second = frameCopies().find((o) => o.x !== 532)!;
    expect(second).toMatchObject({ x: 964, y: 100 });
    expect(tabEl(second.id)).toHaveTextContent("Glad · 2");
    expect(tabEl("f")).toHaveTextContent("Glad · 3");
  });

  it("lands beside the frame on a paste, under what it holds", async () => {
    setBoard(notOutside, ["f", "a"]);
    renderBoard();
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
    const copy = await waitFor(() => {
      const [c] = frameCopies();
      expect(c).toBeDefined();
      return c;
    });
    expect(copy).toMatchObject({ x: 532, y: 100 });
    const note = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => o.type === "sticky" && o.x === 582
    );
    expect(note).toMatchObject({ y: 150, frameId: copy.id });
    expect(copy.z).toBeLessThan(note!.z);
    expect(tabEl(copy.id)).toHaveTextContent("Glad · 1");
    expect(tabEl("f")).toHaveTextContent("Glad · 3");
  });

  it("pasted here over a neighbour's edge takes none of its notes, and drags away alone", async () => {
    // Two retro columns, each under its notes, 16 px apart.
    const column = (id: string, label: string, x: number, z: number) =>
      frameFixture({ id, boardId: BOARD, label, x, y: 100, w: 440, h: 600, z });
    const note = (id: string, x: number, z: number) =>
      stickyFixture({ id, boardId: BOARD, x, y: 168, w: 200, h: 160, z });
    setBoard(
      [
        column("glad", "Glad", 0, 1),
        column("act", "Action", 456, 2),
        note("g1", 16, 3),
        note("g2", 232, 4),
        note("a1", 472, 5),
        note("a2", 688, 6),
      ],
      ["glad"]
    );
    renderBoard();
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    // Round a point just inside Action: over its centre, and over Glad's
    // right-hand note.
    rightClick(objectEl("act"), 500, 400);
    fireEvent.click(screen.getByRole("menuitem", { name: "Paste here" }));
    const copy = await waitFor(() => {
      const c = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
        (o) => o.type === "frame" && o.id !== "glad" && o.id !== "act"
      );
      expect(c).toBeDefined();
      return c!;
    });
    expect(copy).toMatchObject({ x: 280, y: 100 });
    expect(tabEl("glad")).toHaveTextContent("Glad · 2");
    expect(tabEl("act")).toHaveTextContent("Action · 2");
    expect(tabEl(copy.id)).not.toHaveTextContent("·");
    expect(state().selection).toEqual([copy.id]);
    dragFrom(objectEl(copy.id), 448, 650, 0, 300);
    expect(find(copy.id)).toMatchObject({ x: 280, y: 400 });
    expect(find("g2")).toMatchObject({ x: 232, y: 168 });
    expect(find("a1")).toMatchObject({ x: 472, y: 168 });
  });
});

describe("a mouse on a frame's body", () => {
  it("starts a marquee while the frame isn't selected, which takes what's in it, not the frame", () => {
    renderBoard();
    fireEvent(objectEl("f"), pointerAt("pointerdown", "mouse", 130, 145));
    fireEvent(board(), pointerAt("pointermove", "mouse", 390, 340));
    fireEvent(board(), pointerAt("pointerup", "mouse", 390, 340));
    expect(find("f")).toMatchObject({ x: 100, y: 100 });
    expect(state().selection).toEqual(expect.arrayContaining(["a", "b"]));
    expect(state().selection).not.toContain("f");
  });

  it("grabs a Story map or a turned frame by its body, as before: neither is a section", () => {
    const map = {
      ...frame,
      id: "map",
      label: "Story map",
      sourceRef: { tool: "story-mapper", entityId: "sm1" },
    } as WhiteboardObject;
    const turned = { ...frame, id: "turned", label: "Turned", y: 420, h: 150, rotation: 10 };
    setBoard([map, turned]);
    renderBoard();
    dragFrom(objectEl("map"), 300, 300, 30, 20);
    expect(state().marquee).toBeNull();
    expect(find("map")).toMatchObject({ x: 130, y: 120 });
    expect(state().selection).toEqual(["map"]);
    dragFrom(objectEl("turned"), 300, 500, 30, 0);
    expect(find("turned")).toMatchObject({ x: 130, y: 420 });
  });

  it("takes the frame in a marquee round all of it", () => {
    renderBoard();
    fireEvent(board(), pointerAt("pointerdown", "mouse", 60, 60));
    fireEvent(board(), pointerAt("pointermove", "mouse", 540, 440));
    fireEvent(board(), pointerAt("pointerup", "mouse", 540, 440));
    expect(state().selection).toContain("f");
  });

  it("puts a sticky made there in the frame, in the frame's sticky colour", () => {
    setBoard([{ ...frame, stickyColor: "#bef264" }, outside]);
    useCanvasStore.setState({ tool: "sticky" });
    renderBoard();
    fireEvent(objectEl("f"), pointerAt("pointerdown", "mouse", 300, 300));
    fireEvent(board(), pointerAt("pointerup", "mouse", 300, 300));
    const made = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => o.type === "sticky" && o.id !== "o"
    );
    expect(made).toMatchObject({ frameId: "f", color: "#bef264" });
    expect(made!.z).toBeGreaterThan(5);
  });
});

describe("a frame's tab and drops", () => {
  it("counts what the frame holds, its text boxes aside", () => {
    renderBoard();
    expect(tabEl("f")).toHaveTextContent("Glad · 3");
  });

  it("lights up the frame a drag takes a sticky into, and the drop records it, over the frame", () => {
    const sad = frameFixture({
      id: "sad",
      boardId: BOARD,
      label: "Sad",
      x: 700,
      y: 300,
      w: 300,
      h: 200,
      z: 20,
    });
    setBoard([...ALL, sad]);
    renderBoard();
    fireEvent(objectEl("o"), pointerAt("pointerdown", "mouse", 630, 130));
    fireEvent(board(), pointerAt("pointermove", "mouse", 780, 380));
    act(() => frames.run());
    expect(objectEl("sad")).toHaveAttribute("data-drop-target", "true");
    expect(objectEl("f")).not.toHaveAttribute("data-drop-target");
    fireEvent(board(), pointerAt("pointerup", "mouse", 780, 380));
    expect(find("o")).toMatchObject({ x: 750, y: 350, frameId: "sad" });
    expect(find("o")!.z).toBeGreaterThan(20);
    expect(objectEl("sad")).not.toHaveAttribute("data-drop-target");
    expect(tabEl("sad")).toHaveTextContent("Sad · 1");
  });

  it("raises what's dropped over the frame as it was stacked: a label stays over its shape", () => {
    // Drawn on bare board between the shape and its label.
    const sad = frameFixture({
      id: "sad",
      boardId: BOARD,
      x: 400,
      y: 50,
      w: 360,
      h: 300,
      z: 10,
    });
    const shape = shapeFixture("rect", {
      id: "s",
      boardId: BOARD,
      x: 100,
      y: 400,
      w: 120,
      h: 80,
      z: 3,
      groupId: "sg",
    });
    const label = textFixture({
      id: "l",
      boardId: BOARD,
      x: 110,
      y: 420,
      w: 100,
      h: 30,
      z: 12,
      groupId: "sg",
    });
    setBoard([sad, shape, label]);
    renderBoard();
    dragFrom(objectEl("s"), 105, 405, 400, -250);
    const [s, l] = [find("s")!, find("l")!];
    expect(s).toMatchObject({ x: 500, y: 150, frameId: "sad" });
    expect(l).toMatchObject({ x: 510, y: 170, frameId: "sad" });
    expect(s.z).toBeGreaterThan(10);
    expect(l.z).toBeGreaterThan(s.z);
  });
});

describe("a frame's menu", () => {
  beforeEach(() => {
    vi.mocked(toast.info).mockClear();
    dismissBoardNote();
  });

  /** The board note a menu row said, once its task ends; never a toast. */
  async function noteSaid(): Promise<string | null> {
    await act(async () => {
      await Promise.resolve();
    });
    expect(toast.info).not.toHaveBeenCalled();
    const slot = screen.getByTestId("board-status-slot");
    expect(slot).toHaveAttribute("data-status", "note");
    // Its words, without its OK.
    return slot.firstElementChild?.textContent ?? null;
  }

  it("has its rows, and Select contents selects what it holds but the locked", async () => {
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    for (const name of ["Tidy contents", "Select contents", "New sticky colour"]) {
      expect(within(menu).getByRole("menuitem", { name })).toBeInTheDocument();
    }
    expect(within(menu).getByRole("menuitem", { name: /^Delete frame/ })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Select contents" }));
    expect([...state().selection].sort()).toEqual(["a", "b", "t"]);
    expect(await noteSaid()).toBe(leftOutLockedNote(1));
  });

  it("says when the frame holds nothing to select or tidy", async () => {
    setBoard([frame, outside]);
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Select contents" }));
    expect(state().selection).toEqual(["f"]);
    expect(await noteSaid()).toBe("Nothing in this frame");
    act(() => dismissBoardNote());
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tidy contents" }));
    expect(await noteSaid()).toBe("Nothing in this frame");
  });

  it("has Move frame alone for a finger with no Alt, on and off, and the next drag leaves the rest", () => {
    // A tablet's long-press or a mouse's right-click: the same menu.
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    const row = () => screen.getByRole("menuitemcheckbox", { name: "Move frame alone" });
    expect(row()).toHaveAttribute("aria-checked", "false");
    fireEvent.click(row());
    expect(useBoardChromeStore.getState().frameAloneId).toBe("f");
    expect(screen.getByTestId("board-status-slot")).toHaveTextContent("Frame moves alone");
    rightClick(objectEl("f"), 450, 350);
    expect(row()).toHaveAttribute("aria-checked", "true");
    fireEvent.click(row());
    expect(useBoardChromeStore.getState().frameAloneId).toBeNull();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(row());
    dragFrom(objectEl("f"), 450, 350, 40, 20, "touch");
    expect(find("f")).toMatchObject({ x: 140, y: 120 });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
  });

  it("deletes the frame alone, or with what it holds but the locked, and says so", async () => {
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: /^Delete frame/ }));
    expect(find("f")).toBeUndefined();
    expect(find("a")).toBeDefined();
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("f")).toBeDefined();
    expect(await noteSaid()).toBe("Undone: deleted a frame");
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete with contents" }));
    expect(["f", "a", "b", "t"].map(find)).toEqual([undefined, undefined, undefined, undefined]);
    expect(find("lk")).toBeDefined();
    expect(find("o")).toBeDefined();
    expect(await noteSaid()).toBe(keptLockedNote(1));
  });

  it("sets the colour stickies made in it take", () => {
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "New sticky colour" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Lime" }));
    expect(find("f")).toMatchObject({ stickyColor: "#bef264" });
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "New sticky colour" }));
    expect(screen.getByRole("menuitemradio", { name: "Lime" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("leaves a locked frame's sticky colour as it is, and says so", async () => {
    const shut = frameFixture({
      id: "g",
      boardId: BOARD,
      x: 700,
      y: 300,
      w: 200,
      h: 200,
      z: 9,
      locked: true,
    });
    setBoard([...ALL, shut], ["f", "g"]);
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "New sticky colour" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Lime" }));
    expect(find("f")).toMatchObject({ stickyColor: "#bef264" });
    expect(find("g")).not.toHaveProperty("stickyColor");
    expect(await noteSaid()).toBe(keptLockedNote(1));
  });

  it("tidies what it holds into the columns that fit it, as one undo step", async () => {
    renderBoard();
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tidy contents" }));
    // Under its heading (the text box above the rest), from the frame's
    // left inside its margin; the locked one stays put.
    expect(find("a")).toMatchObject({ x: 116, y: 148 });
    expect(find("b")).toMatchObject({ x: 212, y: 148 });
    expect(find("t")).toMatchObject({ x: 120, y: 110 });
    expect(find("lk")).toMatchObject({ x: 400, y: 150 });
    // Again: nothing moves, it says so, and records no step.
    rightClick(objectEl("f"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tidy contents" }));
    expect(await noteSaid()).toBe("Already tidy");
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("a")).toMatchObject({ x: 150, y: 150 });
    expect(find("b")).toMatchObject({ x: 300, y: 250 });
  });

  it("leaves a frame that would grow into the one under it as it is, and says so", async () => {
    // A Celebration Grid's pair of cells: the lower one made later, so on top.
    const upper = frameFixture({ id: "up", boardId: BOARD, x: 0, y: 0, w: 440, h: 420, z: 1 });
    const lower = frameFixture({ id: "low", boardId: BOARD, x: 0, y: 476, w: 440, h: 420, z: 2 });
    const question = textFixture({ id: "q", boardId: BOARD, x: 16, y: 12, w: 408, h: 48, z: 3 });
    // Five notes: a third row would sit across the lower cell's top.
    const notes = Array.from({ length: 5 }, (_, i) =>
      stickyFixture({
        id: `n${i}`,
        boardId: BOARD,
        x: 20 + (i % 3) * 100,
        y: 70 + Math.floor(i / 3) * 150,
        w: 200,
        h: 160,
        z: 4 + i,
      })
    );
    setBoard([upper, lower, question, ...notes]);
    renderBoard();
    rightClick(objectEl("up"), 430, 410);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tidy contents" }));
    expect(await noteSaid()).toBe("No room to tidy this frame");
    expect(notes.map((n) => find(n.id))).toEqual(notes);
    expect(find("up")).toMatchObject({ h: 420 });
    expect(tabEl("up")).toHaveTextContent("· 5");
  });
});
