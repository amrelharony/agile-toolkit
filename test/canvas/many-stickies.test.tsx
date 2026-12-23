/**
 * Many stickies at once: a list typed in the dialog, a sticky for each
 * line, in the Sticky's colour and size; and the Sticky's own options on
 * the rail and in the phone's peek, where its size is picked.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { STICKY_DEFAULT, STICKY_SHAPES } from "@/app/(tools)/canvas/constants";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { StickyPeekSheet } from "@/app/(tools)/canvas/components/tools-sheet";
import { ToolbarLeft } from "@/app/(tools)/canvas/components/toolbar-left";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { makeForTool } from "@/app/(tools)/canvas/lib/create-object";
import {
  DEFAULT_TOOL_STYLES,
  readToolStyles,
  stickySize,
} from "@/app/(tools)/canvas/lib/tool-styles";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardSticky } from "@/lib/stores/workspace-types";

const BOARD = "board-many";
let restore: () => void = () => {};

const stickies = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardSticky => o.boardId === BOARD && o.type === "sticky"
  );

beforeEach(() => {
  restore = stubBoardLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [] } as never);
  useCanvasStore.setState({
    tool: "select",
    selection: [],
    camera: { x: 0, y: 0, zoom: 1 },
    toolStyles: DEFAULT_TOOL_STYLES,
    stickyColor: DEFAULT_TOOL_STYLES.sticky.color,
  });
  useBoardChromeStore.setState({ sheet: null, keepToolLocked: false });
});

afterEach(() => {
  restore();
  useBoardChromeStore.setState({ sheet: null });
});

function openDialog() {
  render(<WhiteboardCanvas boardId={BOARD} />);
  act(() => useBoardChromeStore.getState().openSheet("manyStickies"));
  return screen.getByRole("dialog", { name: "Add many stickies" });
}

describe("the many-stickies dialog", () => {
  it("makes a sticky of each line, bullets and blank lines off, and closes", () => {
    const dialog = openDialog();
    const add = within(dialog).getByRole("button", { name: "Add stickies" });
    expect(add).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/One line, one sticky/), {
      target: { value: "- Standups ran long, again\n\n2. Pairing\nhttps://example.com/x" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 3 stickies" }));
    // A line with commas or a link is a sticky here, not a table or a card.
    expect(stickies().map((o) => o.content)).toEqual([
      expect.stringContaining("Standups ran long, again"),
      expect.stringContaining("Pairing"),
      expect.stringContaining("https://example.com/x"),
    ]);
    expect(screen.queryByRole("dialog", { name: "Add many stickies" })).toBeNull();
    // Selected, so they can be moved together, and one Undo takes them back.
    expect(useCanvasStore.getState().selection).toEqual(stickies().map((o) => o.id));
    fireEvent.keyDown(window, { key: "z", code: "KeyZ", ctrlKey: true });
    expect(stickies()).toHaveLength(0);
  });

  it("uses the colour and size picked in it, for the Sticky from then on too", () => {
    const dialog = openDialog();
    const swatches = within(within(dialog).getByRole("group", { name: "Sticky colour" }));
    const other = swatches.getAllByRole("button").find((b) => b.ariaPressed !== "true")!;
    fireEvent.click(other);
    fireEvent.click(within(dialog).getByRole("radio", { name: "Wide" }));
    const box = within(dialog).getByLabelText(/One line, one sticky/);
    fireEvent.change(box, { target: { value: "One\nTwo" } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    const color = useCanvasStore.getState().stickyColor;
    expect(color).not.toBe(DEFAULT_TOOL_STYLES.sticky.color);
    expect(stickies()).toHaveLength(2);
    for (const o of stickies()) {
      expect({ w: o.w, h: o.h }).toEqual(STICKY_SHAPES.wide);
      expect(o.color).toBe(color);
    }
    const [a, b] = stickies();
    expect(b.x).toBeGreaterThanOrEqual(a.x + STICKY_SHAPES.wide.w);
  });

  it("isn't there on a board that can't be edited", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    act(() => useBoardChromeStore.getState().openSheet("manyStickies"));
    expect(screen.queryByRole("dialog", { name: "Add many stickies" })).toBeNull();
  });
});

describe("the Sticky's size", () => {
  it("is what a click with it makes, standard until one is picked", () => {
    const ctx = { boardId: BOARD, z: 1 };
    const at = { x: 0, y: 0 };
    const made = (shape?: "square" | "wide") =>
      makeForTool(ctx, "sticky", at, {
        ...DEFAULT_TOOL_STYLES,
        sticky: { ...DEFAULT_TOOL_STYLES.sticky, shape },
      })!;
    expect(made()).toMatchObject(STICKY_DEFAULT);
    expect(made("square")).toMatchObject(STICKY_SHAPES.square);
    expect(made("wide")).toMatchObject({ ...STICKY_SHAPES.wide, x: -160, y: -80 });
  });

  it("is picked beside the rail's Sticky, and can go back to standard", () => {
    useCanvasStore.setState({ tool: "sticky" });
    render(<ToolbarLeft />);
    fireEvent.click(screen.getByRole("button", { name: "Sticky" }));
    fireEvent.click(screen.getByRole("radio", { name: "Square" }));
    expect(stickySize(useCanvasStore.getState().toolStyles.sticky)).toEqual(STICKY_SHAPES.square);
    // Still open: a size is often picked with a colour.
    fireEvent.click(screen.getByRole("radio", { name: "Standard" }));
    expect(useCanvasStore.getState().toolStyles.sticky.shape).toBeUndefined();
  });

  it("opens the dialog from the phone's peek", () => {
    useBoardChromeStore.setState({ sheet: "sticky" });
    render(<StickyPeekSheet />);
    fireEvent.click(screen.getByRole("button", { name: "Many at once…" }));
    expect(useBoardChromeStore.getState().sheet).toBe("manyStickies");
  });

  it("reads only the sizes it knows from a saved or synced copy", () => {
    const read = (shape: unknown) => readToolStyles({ sticky: { color: "#fde68a", shape } }, {});
    expect(read("wide").sticky.shape).toBe("wide");
    expect(read("huge").sticky.shape).toBeUndefined();
  });
});
