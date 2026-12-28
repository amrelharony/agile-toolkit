/**
 * An object that came without its colours, as one made by hand or by an
 * older client can (the validator lets it by): it is drawn, selected with
 * its bar up, exported and duplicated like any other.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  cardFixture,
  diagramShapeFixture,
  frameFixture,
  freehandFixture,
  lineFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  textFixture,
} from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { copyOfBoard } from "@/app/(tools)/canvas/lib/duplicate-board";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { exportPptx, exportSvg } from "@/lib/whiteboard/export";
import { isValidObject } from "@/lib/whiteboard/object-validator";

const BOARD = "board-1";

/** `o` with none of the colours an object can have. */
function bare(o: WhiteboardObject): WhiteboardObject {
  const next = { ...o } as Record<string, unknown>;
  for (const field of ["color", "stroke", "fill", "textColor", "contentColor"]) delete next[field];
  return next as unknown as WhiteboardObject;
}

// Not a connector: one with no colour is refused.
const KINDS: [string, WhiteboardObject][] = (
  [
    stickyFixture(),
    textFixture(),
    shapeFixture("rect", { content: "Pay" }),
    shapeFixture("ellipse", { content: "Pay" }),
    lineFixture("line"),
    lineFixture("arrow"),
    freehandFixture(),
    frameFixture(),
    cardFixture(),
    mindMapNodeFixture(),
    diagramShapeFixture(),
  ] as WhiteboardObject[]
).map((o) => [o.type, bare(o)]);

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  URL.createObjectURL = vi.fn(() => "blob:slide");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
  vi.restoreAllMocks();
});

describe("an object without a colour", () => {
  it.each(KINDS)("a %s is selected, exported and duplicated like any other", (_, o) => {
    expect(isValidObject(o)).toBe(true);
    const objects = [stickyFixture({ x: 500 }), o];
    useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [o.id],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      marquee: null,
      drawing: null,
      tagFilter: [],
      presentationFrameIndex: null,
    });
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
      </BoardPortalHost>
    );
    fireEvent.keyDown(screen.getByRole("application"), { key: "d", ctrlKey: true });
    expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(objects.length + 1);
    exportSvg({ id: BOARD, name: "Retro" } as never, objects);
    exportPptx({ id: BOARD, name: "Retro" } as never, objects);
    const copied = copyOfBoard({ id: BOARD, name: "Retro" } as never, objects, {
      id: "b2",
      name: "Retro copy",
      now: "2026-12-23T00:00:00.000Z",
      author: null,
    });
    expect(copied.objects).toHaveLength(objects.length);
  });
});
