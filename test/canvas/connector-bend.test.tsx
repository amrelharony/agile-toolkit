/**
 * A connector's bend: the handle halfway along a selected one bows a
 * straight or a curved connector, and slides an elbow's middle leg. Its
 * label sits halfway along the path, and an arrowhead at its start points
 * the way the path leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { bentBy, MAX_BEND } from "@/app/(tools)/canvas/lib/connector-bend";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { pathPoints } from "@/app/(tools)/canvas/lib/thin-stroke-hit";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { routeConnector } from "@/lib/geometry/path-routing";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";
import { exportSvg } from "@/lib/whiteboard/export";
import { isValidObject } from "@/lib/whiteboard/object-validator";

const BOARD = "board-bends";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 300, w: 100, h: 100, z: 2 });
const wire = (extra: Partial<WhiteboardConnector> = {}): WhiteboardConnector => ({
  ...newConnector({ id: "wire", boardId: BOARD, fromId: "a", toId: "b", z: 4 }),
  fromAnchor: "right",
  toAnchor: "left",
  routing: "orthogonal",
  ...extra,
});

describe("a connector's path", () => {
  const route = (routing: WhiteboardConnector["routing"], bend?: number) =>
    routeConnector(a, b, routing, "right", "left", bend);

  it("has its middle on it, bent or not", () => {
    for (const routing of ["straight", "orthogonal", "curved"] as const) {
      for (const bend of [0, 60, -45]) {
        const path = route(routing, bend);
        const near = Math.min(
          ...pathPoints(path.d, 200).flatMap((p, i, all) => {
            const q = all[i + 1] ?? p;
            // The middle of a leg, where an elbow has no point of its own.
            const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
            return [p, mid].map((s) => Math.hypot(s.x - path.middle.x, s.y - path.middle.y));
          })
        );
        expect(near).toBeLessThan(2);
      }
    }
  });

  it("moves its middle by the bend, along its axis", () => {
    for (const routing of ["straight", "orthogonal", "curved"] as const) {
      const flat = route(routing);
      const bent = route(routing, 40);
      const axis = flat.bendAxis!;
      expect(bent.middle.x - flat.middle.x).toBeCloseTo(axis.x * 40);
      expect(bent.middle.y - flat.middle.y).toBeCloseTo(axis.y * 40);
      // The ends stay on what it joins.
      expect(bent.start).toEqual(flat.start);
      expect(bent.end).toEqual(flat.end);
    }
  });

  it("has nothing to bend at an elbow's one corner", () => {
    expect(routeConnector(a, b, "orthogonal", "right", "top").bendAxis).toBeNull();
  });

  it("points its start arrow the way it leaves, not against its end", () => {
    // Out of the right side, into the top: the end's opposite is up.
    const path = routeConnector(a, b, "orthogonal", "right", "top");
    expect(path.startTangent).toEqual({ x: -1, y: 0 });
    expect(path.endTangent).toEqual({ x: 0, y: 1 });
  });

  it("bends only along the axis, snaps back near nothing, and has a limit", () => {
    expect(bentBy(10, { x: 1, y: 0 }, { x: 25, y: 90 })).toBe(35);
    expect(bentBy(10, { x: 1, y: 0 }, { x: -6, y: 0 }, 6)).toBe(0);
    expect(bentBy(0, { x: 0, y: 1 }, { x: 0, y: 1e6 })).toBe(MAX_BEND);
  });

  it("is checked as it comes in", () => {
    expect(isValidObject(wire({ bend: -120 }))).toBe(true);
    expect(isValidObject(wire({ bend: 1e9 }))).toBe(false);
    expect(isValidObject(wire({ bend: "far" as unknown as number }))).toBe(false);
  });

  it("goes into an exported SVG, with the label halfway along", () => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    const svgOf = (c: WhiteboardConnector) => {
      exportSvg({ id: BOARD, name: "Retro" } as never, [a, b, c]);
      return decodeURIComponent(href);
    };
    const svg = svgOf(wire({ bend: 50, label: "if <ok>" }));
    expect(svg).toContain("if &lt;ok&gt;");
    const straight = svgOf(wire());
    click.mockRestore();
    expect(svg.match(/<path d="([^"]+)"/)![1]).not.toBe(straight.match(/<path d="([^"]+)"/)![1]);
  });
});

describe("the bend handle", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: ["wire"],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      snapToGrid: false,
      snapToObjects: false,
      drag: null,
      resize: null,
      rotation: null,
      drawing: null,
      marquee: null,
    });
  });
  afterEach(() => {
    cleanup();
    restoreLayout();
  });

  const renderBoard = (c: WhiteboardConnector) => {
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, c] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["wire"] }));
  };
  const board = () => screen.getByRole("application");
  const handle = () => screen.queryByRole("button", { name: "Bend the connector" });
  const bend = () =>
    (
      (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
        (o: WhiteboardObject) => o.id === "wire"
      ) as WhiteboardConnector
    ).bend;
  const drag = (dx: number, dy: number) => {
    fireEvent(handle()!, pointerAt("pointerdown", "mouse", 300, 250));
    fireEvent(board(), pointerAt("pointermove", "mouse", 300 + dx / 2, 250 + dy / 2));
    fireEvent(board(), pointerAt("pointermove", "mouse", 300 + dx, 250 + dy));
  };
  const lift = (x: number, y: number) => fireEvent(board(), pointerAt("pointerup", "mouse", x, y));

  it("slides an elbow's middle leg, in one step", () => {
    renderBoard(wire());
    drag(-60, 30);
    expect(bend()).toBe(-60);
    lift(240, 280);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(bend()).toBeUndefined();
  });

  it("goes back with Esc, and leaves no step when it ends where it began", () => {
    renderBoard(wire({ bend: 20 }));
    drag(60, 0);
    expect(bend()).toBe(80);
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(bend()).toBe(20);
    lift(360, 250);

    drag(60, 0);
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 250));
    lift(300, 250);
    expect(bend()).toBe(20);
    expect(renderHook(() => useUndoAvailability(BOARD)).result.current.canUndo).toBe(false);
  });

  it("moves with the arrow keys along its axis", () => {
    renderBoard(wire());
    fireEvent.keyDown(handle()!, { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(handle()!, { key: "ArrowDown" });
    expect(bend()).toBe(10);
  });

  it("opens the label on a double-click, and steps aside for it", () => {
    renderBoard(wire());
    fireEvent.doubleClick(handle()!);
    expect(screen.getByRole("textbox", { name: "Connector label" })).toBeInTheDocument();
    expect(handle()).toBeNull();
  });

  it("isn't there for a locked one, or for a corner", () => {
    renderBoard(wire({ locked: true }));
    expect(handle()).toBeNull();
    cleanup();
    renderBoard(wire({ toAnchor: "top" }));
    expect(handle()).toBeNull();
  });

  it("straightens with another route", () => {
    renderBoard(wire({ bend: 40 }));
    fireEvent.click(screen.getByRole("radio", { name: "Curved" }));
    expect(bend()).toBeUndefined();
  });
});
