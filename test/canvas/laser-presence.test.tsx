/**
 * The Laser (Canvas round 2, PR 12): a pointer whose trail, in its
 * presence colour, fades over 1.5 s for everyone on the board, guests
 * included. It rides on the presence cursor as `laser: true` (no events
 * of its own); the presence sanitiser keeps the flag on a new client (an
 * old one drops it and shows the plain cursor). It is never an object:
 * nothing is saved, upserted, selected or opened. With reduced motion
 * nothing fades, and a trail goes at once when its pointing stops. It
 * works while presenting, from the presentation bar too, and two fingers
 * still pan.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SimplePresence } from "@/lib/realtime/use-presence";
import { frameFixture, stickyFixture, tableFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

const presence = vi.hoisted(() => ({
  members: [] as SimplePresence[],
  setMembers: null as null | ((m: SimplePresence[]) => void),
  publish: (() => {}) as (patch: Record<string, unknown>) => void,
  self: { id: "me", name: "Me", color: "#f87171" },
}));
vi.mock("@/lib/whiteboard/use-canvas-presence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whiteboard/use-canvas-presence")>();
  const React = await import("react");
  return {
    ...actual,
    useCanvasPresence: () => {
      const [members, setMembers] = React.useState(presence.members);
      presence.setMembers = setMembers;
      return { members, publish: presence.publish, self: presence.self, authFailed: false };
    },
  };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useLaserStore } from "@/app/(tools)/canvas/hooks/use-laser";
import {
  LASER_TTL_MS,
  laserEnd,
  laserPoint,
  laserSegments,
  laserTrailAt,
} from "@/app/(tools)/canvas/lib/laser-trail";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { sanitizeCanvasPresence } from "@/lib/whiteboard/use-canvas-presence";

describe("the laser on the presence cursor", () => {
  const peer = { id: "sam", name: "Sam", color: "#34d399" };

  it("is kept by the sanitiser only as `true`, and only with a cursor", () => {
    expect(sanitizeCanvasPresence({ ...peer, cursor: { x: 1, y: 2 }, laser: true })).toMatchObject({
      cursor: { x: 1, y: 2 },
      laser: true,
    });
    for (const laser of ["yes", 1, false, {}, null]) {
      expect(sanitizeCanvasPresence({ ...peer, cursor: { x: 1, y: 2 }, laser })).not.toHaveProperty(
        "laser"
      );
    }
    // No cursor to draw it at: dropped.
    expect(sanitizeCanvasPresence({ ...peer, laser: true })).not.toHaveProperty("laser");
  });
});

describe("a laser trail", () => {
  it("adds a point where the pointer moved, and the same trail where it didn't", () => {
    const a = laserPoint(undefined, "#f87171", 0, 0, 0);
    expect(a).toEqual({ color: "#f87171", live: true, points: [{ x: 0, y: 0, t: 0 }] });
    expect(laserPoint(a, "#f87171", 0, 0, 50)).toBe(a);
    const b = laserPoint(a, "#f87171", 10, 0, 100);
    expect(b.points).toHaveLength(2);
  });

  it(`fades each stretch over ${LASER_TTL_MS} ms, and is gone after`, () => {
    let t = laserPoint(undefined, "#f87171", 0, 0, 0);
    t = laserPoint(t, "#f87171", 10, 0, 0);
    t = laserPoint(t, "#f87171", 20, 0, 750);
    const segs = laserSegments(t, 750, false);
    expect(segs.map((s) => s.opacity)).toEqual([0.5, 1]);
    // The pointing over: it fades on, and goes when its last point has aged out.
    const ended = laserEnd(t);
    expect(laserTrailAt(ended, 1499, false)?.points).toHaveLength(3);
    expect(laserTrailAt(ended, LASER_TTL_MS, false)?.points).toHaveLength(1);
    expect(laserTrailAt(ended, 750 + LASER_TTL_MS, false)).toBeNull();
  });

  it("with reduced motion, shows whole and goes at once when the pointing stops", () => {
    let t = laserPoint(undefined, "#f87171", 0, 0, 0);
    t = laserPoint(t, "#f87171", 10, 0, 700);
    expect(laserSegments(t, 1000, true).map((s) => s.opacity)).toEqual([1]);
    expect(laserTrailAt(laserEnd(t), 701, true)).toBeNull();
  });

  it("starts a new run when it points again, with no line from the last", () => {
    let t = laserPoint(undefined, "#f87171", 0, 0, 0);
    t = laserPoint(t, "#f87171", 10, 0, 10);
    t = laserEnd(t);
    t = laserPoint(t, "#f87171", 500, 500, 100);
    const segs = laserSegments(t, 100, false);
    // The first run's stretch, and a dot where the new one began.
    expect(segs.map((s) => [s.x1, s.x2])).toEqual([
      [0, 10],
      [500, 500],
    ]);
  });
});

// ─── On the board ──────────────────────────────────────────────────────

const BOARD = "board-laser";
const note = stickyFixture({ id: "note", boardId: BOARD, x: 300, y: 300, w: 120, h: 120, z: 2 });
const frame = frameFixture({ id: "f", boardId: BOARD, x: 0, y: 0, w: 700, h: 500, z: 1 });

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const trail = (id: string) => document.querySelector(`[data-laser-trail="${id}"]`);
let publish: ReturnType<typeof vi.fn<(patch: Record<string, unknown>) => void>>;
/** What the presence publishes carried about the laser, in order. */
const laserSaid = () =>
  publish.mock.calls
    .map(([patch]) => patch as Record<string, unknown>)
    .filter((p) => "laser" in p)
    .map((p) => p.laser);

let clock = 0;
let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;
const original = window.matchMedia;

function reduceMotion(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  clock = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  publish = vi.fn<(patch: Record<string, unknown>) => void>();
  presence.publish = publish;
  presence.members = [];
  localStorage.clear();
  useLaserStore.setState({ trails: {} });
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [frame, note] as WhiteboardObject[] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "laser",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drawing: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  frames.restore();
  restoreLayout();
  vi.restoreAllMocks();
  window.matchMedia = original;
  useCanvasStore.setState({ tool: "select", presentationFrameIndex: null });
});

describe("the Laser on the board", () => {
  it("points over a sticky with a mouse: a trail and the presence flag, never an object", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const before = useWorkspaceStore.getState().whiteboardObjects;
    fireEvent(objectEl("note"), pointerAt("pointerdown", "mouse", 350, 350));
    for (const [x, y] of [
      [370, 350],
      [400, 360],
    ]) {
      clock += 16;
      fireEvent(board(), pointerAt("pointermove", "mouse", x, y));
    }
    expect(laserSaid()).toEqual([true]);
    expect(publish).toHaveBeenCalledWith({ cursor: { x: 350, y: 350 }, laser: true });
    // This person's trail, in their colour, over the board.
    const own = trail("me");
    expect(own).not.toBeNull();
    expect(own).toHaveAttribute("stroke", "#f87171");
    expect(own!.querySelectorAll("line")).toHaveLength(2);
    const layer = own!.closest("[data-laser-layer]") as SVGElement;
    expect(layer.style.zIndex).toBe(String(BOARD_Z.laser));
    expect(layer).toHaveAttribute("data-canvas-export-ignore", "true");
    fireEvent(board(), pointerAt("pointerup", "mouse", 400, 360));
    expect(laserSaid()).toEqual([true, undefined]);
    // Nothing saved, selected or opened; the Laser stays on.
    expect(useWorkspaceStore.getState().whiteboardObjects).toBe(before);
    expect(useCanvasStore.getState()).toMatchObject({
      selection: [],
      editingObjectId: null,
      drawing: null,
      tool: "laser",
    });
    fireEvent.doubleClick(objectEl("note"));
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    // It fades, and is gone 1.5 s on.
    clock += LASER_TTL_MS / 2;
    act(() => frames.run(1));
    const faded = Number(trail("me")!.querySelector("line")!.getAttribute("stroke-opacity"));
    expect(faded).toBeGreaterThan(0);
    expect(faded).toBeLessThan(1);
    clock += LASER_TTL_MS;
    act(() => frames.run(1));
    expect(trail("me")).toBeNull();
  });

  it("points from a press on a table's cell, with a mouse or a stylus", () => {
    const table = tableFixture({ id: "tbl", boardId: BOARD, x: 50, y: 50, w: 200, h: 100, z: 2 });
    useWorkspaceStore.setState({ whiteboardObjects: [frame, note, table] as WhiteboardObject[] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const before = useWorkspaceStore.getState().whiteboardObjects;
    const cell = objectEl("tbl").querySelector("td") as HTMLElement;
    for (const pointerType of ["mouse", "pen"]) {
      fireEvent(cell, pointerAt("pointerdown", pointerType, 80, 120));
      clock += 16;
      fireEvent(board(), pointerAt("pointermove", pointerType, 140, 120));
      expect(trail("me"), pointerType).not.toBeNull();
      fireEvent(board(), pointerAt("pointerup", pointerType, 140, 120));
    }
    expect(laserSaid()).toEqual([true, undefined, true, undefined]);
    // A double-click that reaches a cell itself opens no cell either.
    fireEvent.doubleClick(cell);
    expect(useWorkspaceStore.getState().whiteboardObjects).toBe(before);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(useCanvasStore.getState()).toMatchObject({
      selection: [],
      editingObjectId: null,
      tool: "laser",
    });
  });

  it("with reduced motion, nothing fades and the trail goes as the pointer lifts", () => {
    reduceMotion(true);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100));
    clock += 600;
    fireEvent(board(), pointerAt("pointermove", "mouse", 200, 100));
    clock += 600;
    act(() => frames.run(1));
    const lines = trail("me")!.querySelectorAll("line");
    expect(Array.from(lines).map((l) => l.getAttribute("stroke-opacity"))).toEqual(["1"]);
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 100));
    expect(trail("me")).toBeNull();
  });

  it("draws a teammate's trail from their presence, and a guest sees it too", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly isGuest />);
    const sam = { id: "sam", name: "Sam", color: "#34d399" };
    act(() => presence.setMembers!([{ ...sam, cursor: { x: 10, y: 10 }, laser: true }]));
    clock += 60;
    act(() => presence.setMembers!([{ ...sam, cursor: { x: 50, y: 10 }, laser: true }]));
    expect(trail("sam")).toHaveAttribute("stroke", "#34d399");
    expect(trail("sam")!.querySelectorAll("line")).toHaveLength(1);
    // Their flag gone: it fades out.
    act(() => presence.setMembers!([{ ...sam, cursor: { x: 50, y: 10 } }]));
    expect(trail("sam")).not.toBeNull();
    clock += LASER_TTL_MS;
    act(() => frames.run(1));
    expect(trail("sam")).toBeNull();
    // A viewer has no Laser of their own: a press there points nothing.
    useCanvasStore.setState({ tool: "laser" });
    fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100));
    expect(laserSaid()).toEqual([]);
  });

  it("points with a finger while presenting, from the bar's toggle, and two fingers end it", () => {
    useCanvasStore.setState({ tool: "select", presentationFrameIndex: 0 });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const toggle = screen.getByRole("button", { name: "Laser pointer" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(useCanvasStore.getState().tool).toBe("laser");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent(objectEl("note"), pointerAt("pointerdown", "touch", 350, 350));
    clock += 16;
    fireEvent(board(), pointerAt("pointermove", "touch", 380, 350));
    expect(laserSaid()).toEqual([true]);
    expect(useCanvasStore.getState().selection).toEqual([]);
    // A second finger: the pinch's, and the pointing ends.
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 500, 400, { pointerId: 2, isPrimary: false })
    );
    expect(laserSaid()).toEqual([true, undefined]);
    expect(useLaserStore.getState().trails.me?.live).toBe(false);
    fireEvent.click(toggle);
    expect(useCanvasStore.getState().tool).toBe("select");
  });

  it("stops pointing when it's put away mid-drag: Esc, or another tool", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100));
    clock += 16;
    fireEvent(board(), pointerAt("pointermove", "mouse", 150, 100));
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(laserSaid()).toEqual([true, undefined]);
    expect(useLaserStore.getState().trails.me?.live).toBe(false);
    // The pointer's next moves, still held, point no more.
    clock += 16;
    fireEvent(board(), pointerAt("pointermove", "mouse", 200, 100));
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 100));
    expect(laserSaid()).toEqual([true, undefined]);
    expect(useLaserStore.getState().trails.me?.points).toHaveLength(2);
    // The same with P picked mid-way.
    fireEvent.keyDown(board(), { key: "x" });
    fireEvent(board(), pointerAt("pointerdown", "mouse", 300, 300));
    fireEvent.keyDown(board(), { key: "p" });
    expect(useCanvasStore.getState().tool).toBe("freehand");
    expect(laserSaid()).toEqual([true, undefined, true, undefined]);
    fireEvent(board(), pointerAt("pointerup", "mouse", 300, 300));
  });

  it("is armed by X, and Esc puts it away", () => {
    useCanvasStore.setState({ tool: "select" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "x" });
    expect(useCanvasStore.getState().tool).toBe("laser");
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(useCanvasStore.getState().tool).toBe("select");
  });
});
