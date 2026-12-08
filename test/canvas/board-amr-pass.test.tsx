/**
 * Where the board tells Amr to look through it (mobile-first Canvas PR 7):
 * its own objects and comment pins move with the camera, so he doesn't
 * step aside for them (mascot-nudge's AMR_PASS_ATTR). The board's chrome
 * inside its viewport (the selection's property bar, the status slot)
 * isn't board content: he still steps aside for it, as he did before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { AMR_PASS_ATTR, controlsUnder } from "@/components/agent/mascot/mascot-nudge";

const BOARD = "board-1";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useBoardChromeStore.setState({ selectMore: false });
  useWorkspaceStore.setState({
    whiteboardObjects: [a],
    whiteboardCommentThreads: [{ id: "t1", boardId: BOARD, x: 40, y: 40, comments: [] }],
  });
  useCanvasStore.setState({
    selection: ["a"],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
});

const pass = (el: Element) => el.closest(`[${AMR_PASS_ATTR}]`);

/** What Amr sees under a box, with `el` the one thing under it. */
function under(el: Element) {
  return controlsUnder(
    { left: 0, top: 0, width: 800, height: 600 },
    { elementsFromPoint: () => [el], ignore: () => false }
  );
}

describe("Amr and the board", () => {
  it("looks through the board's objects and its comment pins", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const sticky = document.querySelector('[data-canvas-object-kind="sticky"]')!;
    expect(pass(sticky)).not.toBeNull();
    const pin = screen.getByRole("button", { name: /Comment thread 1 of 1/ });
    expect(pass(pin)).not.toBeNull();
    expect(under(pin)).toEqual([]);
  });

  it("still steps aside for the selection's property bar and the status slot", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    // Not the whole viewport: the chrome inside it is no board content.
    expect(screen.getByRole("application")).not.toHaveAttribute(AMR_PASS_ATTR);
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    const buttons = within(bar).getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect(pass(button)).toBeNull();
    expect(under(buttons[0]).map((c) => c.control)).toEqual([buttons[0]]);

    act(() => useBoardChromeStore.getState().setSelectMore(true));
    const done = within(screen.getByTestId("board-status-slot")).getByRole("button");
    expect(pass(done)).toBeNull();
    expect(under(done).map((c) => c.control)).toEqual([done]);
  });
});
