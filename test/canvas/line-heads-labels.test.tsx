/**
 * Lines and arrows: a head at either end, words over the middle, and a
 * press that is on the line and not on the box round it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { lineFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { LineObject } from "@/app/(tools)/canvas/components/objects/line-object";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardLine, WhiteboardObject } from "@/lib/stores/workspace-types";
import { exportSvg } from "@/lib/whiteboard/export";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { objectText } from "@/lib/whiteboard/search";

const BOARD = "board-lines";
const at = (extra: Partial<WhiteboardLine> = {}) =>
  lineFixture("line", {
    id: "ln",
    boardId: BOARD,
    x: 100,
    y: 100,
    w: 200,
    h: 100,
    z: 2,
    ...extra,
  }) as WhiteboardLine;

afterEach(cleanup);

describe("a line's drawing", () => {
  const heads = (o: WhiteboardLine) => {
    const { container } = render(<LineObject object={o} selected={false} />);
    // The tip comes first.
    const tips = Array.from(container.querySelectorAll("polygon")).map(
      (p) => p.getAttribute("points")!.split(" ")[0]
    );
    cleanup();
    return tips;
  };

  it("has a head at its end as an arrow, at its start when asked, or at both", () => {
    expect(heads(at())).toEqual([]);
    expect(heads(at({ type: "arrow" }))).toEqual(["200,100"]);
    expect(heads(at({ arrowStart: true }))).toEqual(["0,0"]);
    expect(heads(at({ type: "arrow", arrowStart: true }))).toEqual(["200,100", "0,0"]);
    // Drawn up and to the left, its start is the box's far corner.
    expect(heads(at({ w: -200, h: -100, arrowStart: true }))).toEqual(["200,100"]);
  });

  it("has its label over its middle", () => {
    render(<LineObject object={at({ label: "blocks" })} selected={false} />);
    const text = screen.getByText("blocks");
    expect([text.getAttribute("x"), text.getAttribute("y")]).toEqual(["100", "46"]);
  });

  it("goes into an exported SVG, heads and label", () => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    exportSvg({ id: BOARD, name: "Retro" } as never, [
      at({ type: "arrow", arrowStart: true, label: "a <b>" }),
    ]);
    click.mockRestore();
    const svg = decodeURIComponent(href);
    expect(svg.match(/<polygon/g)).toHaveLength(2);
    expect(svg).toContain("a &lt;b&gt;");
  });

  it("is found by its label, and checked as it comes in", () => {
    expect(objectText(at({ label: "blocks" }))).toBe("[Line: blocks]");
    expect(objectText(at({ type: "arrow" }))).toBe("[Arrow]");
    expect(isValidObject(at({ label: "blocks", arrowStart: true }))).toBe(true);
    expect(isValidObject(at({ label: 4 as unknown as string }))).toBe(false);
  });
});

describe("a line on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      resize: null,
      drawing: null,
      marquee: null,
    });
  });
  afterEach(() => restoreLayout());

  const renderBoard = (o: WhiteboardLine) => {
    const note = stickyFixture({ id: "note", boardId: BOARD, x: 150, y: 100, w: 60, h: 60, z: 1 });
    useWorkspaceStore.setState({ whiteboardObjects: [note, o] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["ln"] }));
  };
  const line = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o: WhiteboardObject) => o.id === "ln"
    ) as WhiteboardLine;
  const field = (name: string) => screen.getByRole("textbox", { name });

  it("gets a head at either end from its bar", () => {
    renderBoard(at());
    fireEvent.click(screen.getByRole("button", { name: "Arrow at end" }));
    expect(line()).toMatchObject({ type: "arrow" });
    fireEvent.click(screen.getByRole("button", { name: "Arrow at start" }));
    fireEvent.click(screen.getByRole("button", { name: "Arrow at end" }));
    expect(line()).toMatchObject({ type: "line", arrowStart: true });
  });

  it("opens for its label on a double-click", () => {
    renderBoard(at());
    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="ln"] [data-thin-hit]')!);
    fireEvent.change(field("Line label"), { target: { value: "blocks" } });
    fireEvent.keyDown(field("Line label"), { key: "Enter" });
    expect(line().label).toBe("blocks");
    expect(screen.queryByRole("textbox", { name: "Line label" })).toBeNull();
  });

  it("takes a press on its words, and a double-click there opens them", () => {
    renderBoard(at({ label: "blocks" }));
    act(() => useCanvasStore.setState({ selection: [] }));
    const words = screen.getByText("blocks", { selector: "text" });
    // The box round it takes no presses (lib/thin-stroke-hit); the words do.
    expect(words.style.pointerEvents).toBe("auto");
    fireEvent(words, pointerAt("pointerdown", "mouse", 150, 100));
    fireEvent(words, pointerAt("pointerup", "mouse", 150, 100));
    expect(useCanvasStore.getState().selection).toEqual(["ln"]);
    fireEvent.doubleClick(words);
    expect(field("Line label")).toHaveValue("blocks");
  });

  it("so does a connector's", () => {
    const [from, to] = [0, 300].map((x, i) =>
      stickyFixture({ id: `n${i}`, boardId: BOARD, x, y: 100, w: 60, h: 60, z: i })
    );
    const joins = {
      ...newConnector({ id: "join", boardId: BOARD, fromId: "n0", toId: "n1", z: 3 }),
      label: "needs",
    };
    useWorkspaceStore.setState({ whiteboardObjects: [from, to, joins] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const words = screen.getByText("needs", { selector: "text" });
    fireEvent(words, pointerAt("pointerdown", "mouse", 180, 126));
    fireEvent(words, pointerAt("pointerup", "mouse", 180, 126));
    expect(useCanvasStore.getState().selection).toEqual(["join"]);
    fireEvent.doubleClick(words);
    expect(field("Connector label")).toHaveValue("needs");
  });

  it("opens with Enter too, and Esc keeps what it said", () => {
    renderBoard(at({ type: "arrow", label: "blocks" }));
    const board = screen.getByRole("application");
    act(() => board.focus());
    fireEvent.keyDown(board, { key: "Enter" });
    fireEvent.change(field("Arrow label"), { target: { value: "no" } });
    fireEvent.keyDown(field("Arrow label"), { key: "Escape" });
    expect(line().label).toBe("blocks");
  });
});
