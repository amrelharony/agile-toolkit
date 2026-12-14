/**
 * A pinch takes back the first finger's gesture (PR 4 of the mobile-first
 * Canvas plan). A second finger landing mid-drag, mid-resize or
 * mid-rotate used to leave the objects where the first finger had put
 * them. Now what that gesture touched goes back and its undo step is
 * dropped, with the redo steps kept: only those objects are written, so a
 * collaborator's edits in the meantime stay.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { cardFixture, freehandFixture, frameFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
// At the default camera a client point is the board point.
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160, z: 3 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useCanvasStore.setState({
    selection: [],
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
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const objectEl = (kind: string) =>
  document.querySelector(`[data-canvas-object-kind="${kind}"]`) as HTMLElement;
/** A frame's name tab, which a finger drags it by. */
const tabEl = (id: string) =>
  document.querySelector(`[data-canvas-title-tab="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;

const FINGER_2 = { pointerId: 2, isPrimary: false };
const press = (el: Element, type: string, x: number, y: number) =>
  fireEvent(el, pointerAt("pointerdown", type, x, y));
const move = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointermove", type, x, y));
const lift = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointerup", type, x, y));
/** The second finger lands, makes it a pinch, and both lift. */
function pinch() {
  fireEvent(board(), pointerAt("pointerdown", "touch", 500, 400, FINGER_2));
  const afterLanding = (useWorkspaceStore.getState().whiteboardObjects ?? []).slice();
  fireEvent(board(), pointerAt("pointermove", "touch", 520, 420, FINGER_2));
  fireEvent(board(), pointerAt("pointerup", "touch", 520, 420, FINGER_2));
  lift("touch", 300, 300);
  return afterLanding;
}

function renderBoard(objects: WhiteboardObject[]) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  const undo = renderHook(() => useUndoAvailability(BOARD));
  const edit = renderHook(() => useOpenCanvasActions());
  render(<WhiteboardCanvas boardId={BOARD} />);
  return { undo: () => undo.result.current, edit: () => edit.result.current! };
}

describe("a second finger cancels the first finger's drag", () => {
  it("puts the sticky back, as a new version, and drops the drag's undo step", () => {
    const { undo } = renderBoard([s1]);
    press(objectEl("sticky"), "touch", 150, 150);
    move("touch", 190, 170);
    const moved = find("s1")!;
    expect(moved).toMatchObject({ x: 140, y: 120 });
    expect(undo().canUndo).toBe(true);

    const afterLanding = pinch();
    // Back the moment the finger landed, newer than every move so peers take it.
    expect(afterLanding.find((o) => o.id === "s1")).toMatchObject({ x: 100, y: 100 });
    expect(find("s1")).toMatchObject({ x: 100, y: 100 });
    expect(find("s1")!.version).toBeGreaterThan(moved.version);
    expect(undo().canUndo).toBe(false);
    expect(useCanvasStore.getState().drag).toBeNull();
  });

  it("changes nothing when the drag never passed the slop", () => {
    const { undo } = renderBoard([s1]);
    press(objectEl("sticky"), "touch", 150, 150);
    move("touch", 155, 150);
    pinch();
    expect(find("s1")).toEqual(s1);
    expect(undo().canUndo).toBe(false);
  });

  it("writes back only what the drag touched: a collaborator's edits stay", () => {
    // Above s1, so s1 is the first sticky on the board.
    const s2 = stickyFixture({ id: "s2", boardId: BOARD, x: 500, y: 100, w: 100, h: 100, z: 5 });
    renderBoard([s1, s2]);
    press(objectEl("sticky"), "touch", 150, 150);
    move("touch", 190, 170);
    // Meanwhile a peer renames the dragged sticky and moves another.
    act(() => {
      const st = useWorkspaceStore.getState();
      const dragged = find("s1")!;
      st.upsertWhiteboardObjects([
        { ...dragged, content: "Peer's words", version: dragged.version + 1 } as WhiteboardObject,
        { ...s2, x: 520, version: s2.version + 1 },
      ]);
    });
    pinch();
    expect(find("s1")).toMatchObject({ x: 100, y: 100, content: "Peer's words" });
    expect(find("s2")).toMatchObject({ x: 520, version: 2 });
  });

  it("keeps the redo steps", () => {
    const { undo, edit } = renderBoard([s1]);
    // A mouse drag, undone: there is a step to redo.
    press(objectEl("sticky"), "mouse", 150, 150);
    move("mouse", 250, 150);
    lift("mouse", 250, 150);
    act(() => edit().undo());
    expect(find("s1")).toMatchObject({ x: 100 });
    expect(undo()).toEqual({ canUndo: false, canRedo: true });

    press(objectEl("sticky"), "touch", 150, 150);
    move("touch", 190, 170);
    expect(undo()).toEqual({ canUndo: true, canRedo: false });
    pinch();
    expect(undo()).toEqual({ canUndo: false, canRedo: true });
    act(() => edit().redo());
    expect(find("s1")).toMatchObject({ x: 200, y: 100 });
  });
});

describe("a pen's gesture isn't a finger's", () => {
  // A palm resting on the board while a pen drags lands as touches; the
  // pinch doesn't run while a pen is down, so nothing of the pen's ends.
  const PALM_1 = { pointerId: 2, isPrimary: true };
  const PALM_2 = { pointerId: 3, isPrimary: false };

  it("two touches leave a pen's drag running (the palm, lib/palm-rejection): it moves on, one undo step", () => {
    const { undo } = renderBoard([s1]);
    press(objectEl("sticky"), "pen", 150, 150);
    move("pen", 190, 170);
    expect(find("s1")).toMatchObject({ x: 140, y: 120 });
    fireEvent(board(), pointerAt("pointerdown", "touch", 500, 400, PALM_1));
    fireEvent(board(), pointerAt("pointerdown", "touch", 520, 420, PALM_2));
    expect(useCanvasStore.getState().drag).not.toBeNull();
    expect(find("s1")).toMatchObject({ x: 140, y: 120 });
    expect(undo().canUndo).toBe(true);
    fireEvent(board(), pointerAt("pointerup", "touch", 500, 400, PALM_1));
    fireEvent(board(), pointerAt("pointerup", "touch", 520, 420, PALM_2));
    move("pen", 210, 170);
    lift("pen", 210, 170);
    expect(find("s1")).toMatchObject({ x: 160, y: 120 });
    expect(useCanvasStore.getState().drag).toBeNull();
    expect(undo().canUndo).toBe(true);
  });
});

describe("what goes back with it", () => {
  it("a Story map frame and the cards it carries", () => {
    const map = frameFixture({
      id: "map",
      boardId: BOARD,
      x: 400,
      y: 100,
      w: 300,
      h: 200,
      z: 1,
      sourceRef: { tool: "story-mapper", entityId: "story-map" },
    });
    const card = (id: string, x: number) =>
      cardFixture({ id, boardId: BOARD, x, y: 150, w: 100, h: 60, z: 2, locked: true });
    renderBoard([map, card("map__c1", 420), card("map__c2", 560)]);
    // By its name tab, above the body: a finger on an unselected frame's
    // body pans the board instead.
    press(tabEl("map"), "touch", 410, 80);
    move("touch", 440, 110);
    expect(find("map")).toMatchObject({ x: 430, y: 130 });
    expect(find("map__c1")).toMatchObject({ x: 450, y: 180 });
    expect(find("map__c2")).toMatchObject({ x: 590, y: 180 });
    pinch();
    expect(find("map")).toMatchObject({ x: 400, y: 100 });
    expect(find("map__c1")).toMatchObject({ x: 420, y: 150 });
    expect(find("map__c2")).toMatchObject({ x: 560, y: 150 });
  });

  it("a plain frame and what it holds (Canvas round 2, PR 10)", () => {
    const plain = frameFixture({ id: "plain", boardId: BOARD, x: 50, y: 300, w: 300, h: 200 });
    const onIt = stickyFixture({ id: "on-it", boardId: BOARD, x: 80, y: 340, w: 60, h: 60, z: 2 });
    renderBoard([plain, onIt]);
    press(tabEl("plain"), "touch", 60, 290);
    move("touch", 100, 310);
    expect(find("plain")).toMatchObject({ x: 90, y: 320 });
    expect(find("on-it")).toMatchObject({ x: 120, y: 360 });
    pinch();
    expect(find("plain")).toMatchObject({ x: 50, y: 300 });
    expect(find("on-it")).toMatchObject({ x: 80, y: 340 });
  });

  it("a plain frame moved alone: the sticky on it was never moved, so it isn't written", () => {
    const plain = frameFixture({ id: "plain", boardId: BOARD, x: 50, y: 300, w: 300, h: 200 });
    const onIt = stickyFixture({ id: "on-it", boardId: BOARD, x: 80, y: 340, w: 60, h: 60, z: 2 });
    renderBoard([plain, onIt]);
    // The More sheet's Move frame alone, for the selected frame.
    act(() => useCanvasStore.getState().setSelection(["plain"]));
    act(() => useBoardChromeStore.getState().setFrameAloneId("plain"));
    press(tabEl("plain"), "touch", 60, 290);
    move("touch", 100, 310);
    expect(find("plain")).toMatchObject({ x: 90, y: 320 });
    pinch();
    expect(find("plain")).toMatchObject({ x: 50, y: 300 });
    expect(find("on-it")).toEqual(onIt);
    act(() => useBoardChromeStore.getState().setFrameAloneId(null));
  });

  it("a freehand stroke's points", () => {
    const points = [100, 100, 110, 110, 120, 105, 130, 125];
    const ink = freehandFixture({
      id: "ink",
      boardId: BOARD,
      x: 100,
      y: 100,
      w: 30,
      h: 25,
      points,
    });
    renderBoard([ink]);
    press(objectEl("freehand"), "touch", 110, 110);
    move("touch", 150, 130);
    expect(find("ink")).toMatchObject({ x: 140, y: 120 });
    expect((find("ink") as { points: number[] }).points.slice(0, 2)).toEqual([140, 120]);
    pinch();
    expect(find("ink")).toMatchObject({ x: 100, y: 100, points });
  });

  it("a resize and a rotation", () => {
    const { undo } = renderBoard([s1]);
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    // The east handle, on the sticky's right edge at (300, 180).
    press(document.querySelector('[style*="cursor: ew-resize"]')!, "touch", 300, 180);
    move("touch", 360, 180);
    expect(find("s1")?.w).toBeCloseTo(260);
    pinch();
    expect(find("s1")).toMatchObject({ x: 100, w: 200, h: 160 });
    expect(undo().canUndo).toBe(false);

    // The knob above the top edge's centre; the sticky's centre is (200, 180).
    press(screen.getByRole("slider", { name: "Rotate selection" }), "touch", 200, 76);
    move("touch", 300, 180);
    expect(find("s1")?.rotation).toBe(90);
    pinch();
    expect(find("s1")?.rotation).toBeUndefined();
    expect(undo().canUndo).toBe(false);
  });
});
