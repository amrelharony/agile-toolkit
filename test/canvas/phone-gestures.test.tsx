/**
 * What a finger does on a phone's board. Most of its screen is notes, so a
 * drag that starts on one moves the board, not the note: a tap selects it,
 * a selected one drags, and a hold picks any of them up. Two fingers
 * tapped together undo and three redo, a tap and then a drag zooms with
 * one finger, and a double-tap in a frame reads that frame.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { frameFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  createFingersTap,
  FINGERS_TAP_MS,
  FINGERS_TAP_PX,
} from "@/app/(tools)/canvas/lib/fingers-tap";
import { frameToRead } from "@/app/(tools)/canvas/lib/frame-to-read";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
const note = stickyFixture({ id: "note", boardId: BOARD, x: 100, y: 100, w: 200, h: 160, z: 3 });

const realMatchMedia = window.matchMedia;
let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

function screenIs(compact: boolean) {
  window.matchMedia = ((query: string) =>
    ({
      matches: compact && query === COMPACT_BOARD_MEDIA,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  screenIs(true);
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
  frames.restore();
  restoreLayout();
  window.matchMedia = realMatchMedia;
  vi.useRealTimers();
});

const board = () => screen.getByRole("application");
const noteEl = () => document.querySelector('[data-canvas-object-kind="sticky"]') as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const camera = () => useCanvasStore.getState().camera;
const selection = () => useCanvasStore.getState().selection;

function renderBoard(objects: WhiteboardObject[], readOnly = false) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  render(<WhiteboardCanvas boardId={BOARD} readOnly={readOnly} />);
}
const finger = (n: number): PointerEventInit => ({ pointerId: n, isPrimary: n === 1 });
const down = (el: Element, x: number, y: number, n = 1) =>
  fireEvent(el, pointerAt("pointerdown", "touch", x, y, finger(n)));
const move = (x: number, y: number, n = 1) => {
  fireEvent(board(), pointerAt("pointermove", "touch", x, y, finger(n)));
  act(() => frames.run());
};
const up = (x: number, y: number, n = 1) =>
  fireEvent(board(), pointerAt("pointerup", "touch", x, y, finger(n)));
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("a finger on a note, on a phone", () => {
  it("drags the board, not a note that isn't selected", () => {
    renderBoard([note]);
    down(noteEl(), 150, 150);
    move(190, 180);
    move(230, 200);
    up(230, 200);
    expect(find("note")).toMatchObject({ x: 100, y: 100 });
    expect(camera().x).toBeLessThan(0);
    expect(camera().y).toBeLessThan(0);
    expect(selection()).toEqual([]);
  });

  it("selects it with a tap, and then drags it", () => {
    renderBoard([note]);
    down(noteEl(), 150, 150);
    wait(60);
    up(150, 150);
    expect(selection()).toEqual(["note"]);
    wait(600);
    down(noteEl(), 150, 150);
    move(180, 170);
    up(180, 170);
    expect(find("note")).toMatchObject({ x: 130, y: 120 });
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("picks it up when held, wherever it goes next", () => {
    renderBoard([note]);
    down(noteEl(), 150, 150);
    wait(600);
    expect(selection()).toEqual(["note"]);
    move(180, 170);
    move(210, 190);
    up(210, 190);
    expect(find("note")).toMatchObject({ x: 160, y: 140 });
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("takes the whole group of what's held or tapped", () => {
    const other = { ...note, id: "other", x: 400, groupId: "g" } as WhiteboardObject;
    renderBoard([{ ...note, groupId: "g" } as WhiteboardObject, other]);
    down(noteEl(), 150, 150);
    wait(60);
    up(150, 150);
    expect([...selection()].sort()).toEqual(["note", "other"]);
  });

  it("still drags it straight away where there's room for both, on a tablet", () => {
    screenIs(false);
    renderBoard([note]);
    down(noteEl(), 150, 150);
    move(190, 180);
    up(190, 180);
    expect(find("note")).toMatchObject({ x: 140, y: 130 });
    expect(camera()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

describe("a tap, then a drag", () => {
  it("zooms with one finger, about where it was", () => {
    renderBoard([note]);
    down(board(), 400, 400);
    wait(40);
    up(400, 400);
    wait(80);
    down(board(), 400, 400);
    move(400, 430);
    move(400, 480);
    const { zoom, x, y } = camera();
    up(400, 480);
    expect(zoom).toBeGreaterThan(1.2);
    // The board point under the finger stayed under it.
    expect(x + 400 / zoom).toBeCloseTo(400, 0);
    expect(y + 400 / zoom).toBeCloseTo(400, 0);
  });
});

describe("two and three fingers tapped together", () => {
  const tapWith = (n: number) => {
    for (let i = 1; i <= n; i++) down(board(), 200 + 80 * i, 450, i);
    wait(60);
    for (let i = 1; i <= n; i++) up(200 + 80 * i, 450, i);
    wait(400);
  };
  const dragNote = () => {
    down(noteEl(), 150, 150);
    wait(600);
    move(180, 170);
    move(210, 190);
    up(210, 190);
    wait(600);
  };

  it("undo, and redo", () => {
    renderBoard([note]);
    dragNote();
    expect(find("note")).toMatchObject({ x: 160, y: 140 });
    tapWith(2);
    expect(find("note")).toMatchObject({ x: 100, y: 100 });
    tapWith(3);
    expect(find("note")).toMatchObject({ x: 160, y: 140 });
  });

  it("do nothing while a note is written in", () => {
    renderBoard([note]);
    dragNote();
    act(() => useCanvasStore.getState().setEditingObjectId("note"));
    tapWith(2);
    expect(find("note")).toMatchObject({ x: 160, y: 140 });
  });
});

describe("createFingersTap", () => {
  it("counts the fingers once the last has lifted, in time and in place", () => {
    const t = createFingersTap();
    t.down(1, 0, 0, 0);
    t.down(2, 90, 0, 30);
    t.move(1, FINGERS_TAP_PX, 0);
    expect(t.up(1, 100)).toBe(0);
    expect(t.up(2, FINGERS_TAP_MS)).toBe(2);
    // One finger is a tap of its own, never this.
    t.down(1, 0, 0, 1000);
    expect(t.up(1, 1050)).toBe(0);
  });

  it("isn't a tap once a finger has moved, stayed or been a palm's", () => {
    const t = createFingersTap();
    const two = (at: number) => {
      t.down(1, 0, 0, at);
      t.down(2, 90, 0, at);
    };
    two(0);
    t.move(2, 90, FINGERS_TAP_PX + 1);
    t.up(1, 50);
    expect(t.up(2, 60)).toBe(0);
    two(1000);
    t.up(1, 1050);
    expect(t.up(2, 1001 + FINGERS_TAP_MS)).toBe(0);
    two(2000);
    t.spoil();
    t.up(1, 2050);
    expect(t.up(2, 2060)).toBe(0);
    // And the next two start afresh.
    two(3000);
    t.up(1, 3050);
    expect(t.up(2, 3060)).toBe(2);
  });
});

describe("frameToRead", () => {
  const phone = { w: 390, h: 700 };
  const at = { x: 0, y: 0, zoom: 0.3 };
  const outer = frameFixture({ id: "outer", x: 0, y: 0, w: 800, h: 600, z: 1 });
  const inner = frameFixture({ id: "inner", x: 100, y: 100, w: 200, h: 200, z: 2 });

  it("is the top frame under the finger", () => {
    expect(frameToRead([outer, inner], { x: 150, y: 150 }, at, phone)).toEqual({
      x: 100,
      y: 100,
      w: 200,
      h: 200,
    });
    expect(frameToRead([outer, inner], { x: 700, y: 500 }, at, phone)?.w).toBe(800);
    expect(frameToRead([outer, note], { x: 2000, y: 0 }, at, phone)).toBeNull();
  });

  it("is none once that frame fills the view, so the next goes back out", () => {
    expect(frameToRead([outer], { x: 700, y: 500 }, { x: 0, y: 0, zoom: 0.45 }, phone)).toBeNull();
  });
});
