/**
 * The selection's bars and the stage's chrome. The board viewport is its
 * own stacking context (lib/layers.ts), so the board toolbar, the tag row
 * and the tool rail, out on the stage, paint over anything on the board.
 * The property bar's last-resort place was 8 px from the board's top,
 * right under the toolbar, and its "above the selection" place could land
 * there too: it now keeps under the chrome's reach (and right of the
 * rail), measured from the chrome marked with BOARD_CHROME_ATTR.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stickyFixture } from "./object-fixtures";
import { stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { anchorScreenY, clampBarCenterX } from "@/app/(tools)/canvas/components/property-panel";
import {
  BOARD_CHROME_ATTR,
  measureChromeInsets,
} from "@/app/(tools)/canvas/hooks/use-stage-chrome-insets";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-1";

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

/** Board at 0,0 800x600; marked chrome where `chrome` puts it (by test id). */
function layout(chrome: Record<string, DOMRect>) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const id = this.getAttribute("data-testid");
    if (id && chrome[id]) return chrome[id];
    if (this.hasAttribute(BOARD_CHROME_ATTR)) return rect(0, 0, 0, 0);
    return rect(0, 0, 800, 600);
  });
}

afterEach(cleanup);

describe("anchorScreenY and clampBarCenterX with the chrome's reach", () => {
  const camera = { x: 0, y: 0, zoom: 1 };

  it("puts the bar under the top chrome when neither above nor below fits", () => {
    // Fit, then Select all: the selection fills the board, 10% padding.
    const all = { x: 80, y: 60, w: 640, h: 480 };
    expect(anchorScreenY(all, camera, 600, false).top).toBe(8);
    expect(anchorScreenY(all, camera, 600, false, 54).top).toBe(62);
  });

  it("doesn't count room above the selection that the chrome covers", () => {
    // Its top 100 px down: 44 px above would be under a toolbar ending at 54.
    const one = { x: 300, y: 100, w: 120, h: 80 };
    expect(anchorScreenY(one, camera, 600, false)).toEqual({ top: 44, below: false });
    expect(anchorScreenY(one, camera, 600, false, 54)).toEqual({ top: 188, below: true });
    // Well clear of it, above as always.
    expect(anchorScreenY({ ...one, y: 200 }, camera, 600, false, 54)).toEqual({
      top: 144,
      below: false,
    });
  });

  it("keeps the bar right of the tool rail", () => {
    expect(clampBarCenterX(60, 200, 800)).toBe(108);
    expect(clampBarCenterX(60, 200, 800, 8, 52)).toBe(160);
  });
});

describe("measureChromeInsets", () => {
  let spy: ReturnType<typeof layout>;
  afterEach(() => spy.mockRestore());

  it("takes the lowest top chrome and the widest left chrome over the board", () => {
    spy = layout({
      toolbar: rect(200, 12, 400, 42),
      tags: rect(300, 56, 200, 30),
      rail: rect(12, 64, 40, 400),
      elsewhere: rect(900, 0, 100, 900),
    });
    render(
      <>
        <div data-testid="board" />
        <div data-testid="toolbar" data-board-chrome="top" />
        <div data-testid="tags" data-board-chrome="top" />
        <div data-testid="rail" data-board-chrome="left" />
        <div data-testid="elsewhere" data-board-chrome="top" />
        <div data-testid="gone" data-board-chrome="top" />
      </>
    );
    expect(measureChromeInsets(screen.getByTestId("board"))).toEqual({ top: 86, left: 52 });
  });

  it("is the attribute the stage's chrome carries", () => {
    expect(BOARD_CHROME_ATTR).toBe("data-board-chrome");
    const src = (file: string) =>
      readFileSync(join(process.cwd(), "src/app/(tools)/canvas", file), "utf8");
    expect(src("components/toolbar-top.tsx")).toContain('data-board-chrome="top"');
    expect(src("components/tag-filter-row.tsx")).toContain('data-board-chrome="top"');
    expect(src("components/toolbar-left.tsx")).toContain('data-board-chrome="left"');
    // The voice corner and the read-only badge on /canvas.
    expect(src("canvas-client.tsx").match(/data-board-chrome="top"/g)).toHaveLength(2);
  });
});

describe("the property bar on the board, under the stage's toolbar", () => {
  let restoreLayout: () => void;
  let frames: ReturnType<typeof stubFrames>;
  let spy: ReturnType<typeof layout>;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    frames = stubFrames();
    spy = layout({ toolbar: rect(200, 12, 400, 42) });
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 }),
      ],
      whiteboardCommentThreads: [],
    });
    useBoardChromeStore.setState({ sheet: null, findOpen: false, selectMore: false });
  });

  afterEach(() => {
    spy.mockRestore();
    frames.restore();
    restoreLayout();
  });

  it("stays below the toolbar when the selection fills the board", () => {
    // The sticky fills the board from 60 px down to 60 px from the bottom.
    useCanvasStore.setState({
      selection: ["s1"],
      tool: "select",
      editingObjectId: null,
      drag: null,
      resize: null,
      marquee: null,
      presentationFrameIndex: null,
      camera: { x: 100 - 160 / 4.8, y: 100 - 60 / 4.8, zoom: 4.8 },
    });
    render(
      <div>
        <WhiteboardCanvas boardId={BOARD} />
        <div data-testid="toolbar" data-board-chrome="top" />
      </div>
    );
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    expect(parseFloat(bar.style.top)).toBeGreaterThanOrEqual(54);
    expect(bar.style.top).toBe("62px");
  });
});
