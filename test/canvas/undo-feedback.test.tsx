/**
 * What an undo says and shows (Canvas round 2, PR 11). Cmd+Z, the pill and
 * a toast's Undo take back only this person's change (use-undo-stack); a
 * board note then names the step ("Undone: deleted a sticky"), or says
 * "Undone · 1 kept: Sam changed it" when a teammate's later edit kept one
 * of its objects, and what it put back off-screen is brought into view (a pan,
 * never a zoom) and selected. What's in view stays as it is, selection
 * included. The note shows in the board's status slot, never as a toast:
 * /canvas is a quiet route, where an info toast waits for the next page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => {
    a.apply();
    return "undo-toast";
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { undoStepText } from "@/app/(tools)/canvas/hooks/use-undo-feedback";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { toast } from "@/lib/utils/toast";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-undo-feedback";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 160, h: 160, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 100, w: 160, h: 160, z: 2 });

let restoreLayout: () => void;

function setBoard(objects: WhiteboardObject[], selection: string[] = []) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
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
  localStorage.clear();
  vi.mocked(toast.info).mockClear();
  dismissBoardNote();
  useBoardChromeStore.setState({ sheet: null, selectMore: false });
});

afterEach(() => {
  cleanup();
  restoreLayout();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
});

const board = () => screen.getByRole("application");
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);

/**
 * Presses `key` on the board, and lets its task end: a key press is a
 * task of its own, so what it says shows apart from the last one's.
 */
async function press(key: { key: string; ctrlKey?: boolean; shiftKey?: boolean }) {
  await act(async () => {
    fireEvent.keyDown(board(), key);
    await Promise.resolve();
  });
}

/** The board note the step said: its words, without its OK; never a toast. */
function noteSaid(): string | null {
  expect(toast.info).not.toHaveBeenCalled();
  const slot = screen.getByTestId("board-status-slot");
  expect(slot).toHaveAttribute("data-status", "note");
  return slot.firstElementChild?.textContent ?? null;
}

function renderBoard() {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
    </BoardPortalHost>
  );
}

describe.each([
  ["on a desktop (1440 x 900)", false],
  ["on a phone (375 x 812)", true],
])("%s", (_, phone) => {
  beforeEach(() => {
    if (phone) localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: phone ? 375 : 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: phone ? 812 : 900 });
  });

  it("Cmd+Z names the step, and brings what it put back off-screen into view, selected", async () => {
    setBoard([a, b], ["a"]);
    renderBoard();
    await press({ key: "Delete" });
    expect(find("a")).toBeUndefined();
    // Looking elsewhere now.
    act(() => useCanvasStore.setState({ camera: { x: 4000, y: 3000, zoom: 1 }, selection: [] }));
    await press({ key: "z", ctrlKey: true });
    expect(find("a")).toBeDefined();
    expect(noteSaid()).toBe("Undone: deleted a sticky");
    const { camera, selection } = useCanvasStore.getState();
    expect(selection).toEqual(["a"]);
    // A pan, never a zoom, that puts it inside the view.
    expect(camera.zoom).toBe(1);
    expect(camera.x).toBeLessThanOrEqual(100);
    expect(camera.y).toBeLessThanOrEqual(100);
    expect(camera.x + 800).toBeGreaterThanOrEqual(260);
    expect(camera.y + 600).toBeGreaterThanOrEqual(260);
  });

  it("Cmd+Shift+Z says it too, in the undo's place", async () => {
    setBoard([a, b], ["a"]);
    renderBoard();
    await press({ key: "Delete" });
    await press({ key: "z", ctrlKey: true });
    expect(noteSaid()).toBe("Undone: deleted a sticky");
    await press({ key: "z", ctrlKey: true, shiftKey: true });
    expect(find("a")).toBeUndefined();
    expect(noteSaid()).toBe("Redone: deleted a sticky");
  });
});

describe("on a desktop, a connector put back", () => {
  it("is found by the ends it joins, never by the board's origin", () => {
    const far = stickyFixture({
      id: "far",
      boardId: BOARD,
      x: 3000,
      y: 2000,
      w: 160,
      h: 160,
      z: 1,
    });
    const end = stickyFixture({
      id: "end",
      boardId: BOARD,
      x: 3400,
      y: 2000,
      w: 160,
      h: 160,
      z: 2,
    });
    const link: WhiteboardConnector = {
      id: "link",
      boardId: BOARD,
      type: "connector",
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      z: 3,
      version: 1,
      createdAt: "2026-12-14T09:00:00.000Z",
      updatedAt: "2026-12-14T09:00:00.000Z",
      fromId: "far",
      toId: "end",
      stroke: "#94a3b8",
      strokeWidth: 2,
      routing: "straight",
    };
    setBoard([far, end, link], ["far"]);
    renderBoard();
    // The delete takes its connector with it.
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(find("link")).toBeUndefined();
    // Looking at the board's origin, where the connector is stored.
    act(() => useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 }, selection: [] }));
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    const { camera, selection } = useCanvasStore.getState();
    expect(selection).toContain("far");
    expect(camera.x).toBeLessThanOrEqual(3000);
    expect(camera.x + 800).toBeGreaterThanOrEqual(3160);
    expect(camera.y).toBeLessThanOrEqual(2000);
    expect(camera.y + 600).toBeGreaterThanOrEqual(2160);
  });
});

describe("on a desktop, in view", () => {
  // A desktop's: jsdom lays out no phone chrome to be clear of (every
  // box is the stubbed viewport's), so its view has no room to measure.
  it("an undo of what's in view leaves the view and the selection be", () => {
    setBoard([a, b], ["a"]);
    renderBoard();
    fireEvent.keyDown(board(), { key: "Delete" });
    act(() => useCanvasStore.setState({ selection: ["b"] }));
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(useCanvasStore.getState()).toMatchObject({
      camera: { x: 0, y: 0, zoom: 1 },
      selection: ["b"],
    });
  });
});

describe("the undo note's words", () => {
  const names = (id: string) => ({ sam: "Sam" })[id] ?? null;

  it("says what the step did, or what a teammate's edit kept", () => {
    expect(
      undoStepText(
        { label: "moved 3 stickies", restored: ["a"], kept: [], changed: true },
        "undo",
        names
      )
    ).toBe("Undone: moved 3 stickies");
    expect(
      undoStepText(
        {
          label: "moved 2 stickies",
          restored: ["a", "b"],
          kept: [{ id: "c", by: "sam" }],
          changed: true,
        },
        "redo",
        names
      )
    ).toBe("Redone · 1 kept: Sam changed it");
    // A step that names nothing (a live card's move) says nothing.
    expect(
      undoStepText(
        { label: "the last change", restored: [], kept: [], changed: true },
        "undo",
        names
      )
    ).toBeNull();
  });

  it("never says Undone when a teammate's change kept all of it", () => {
    const keptAll = (kept: { id: string; by?: string }[]) => ({
      label: "changed a vote",
      restored: [],
      kept,
      changed: false,
    });
    expect(undoStepText(keptAll([{ id: "v", by: "sam" }]), "undo", names)).toBe(
      "Nothing undone: Sam changed it"
    );
    expect(
      undoStepText(
        keptAll([
          { id: "a", by: "sam" },
          { id: "b", by: "lee" },
        ]),
        "redo",
        names
      )
    ).toBe("Nothing redone: teammates changed them");
  });

  it("cuts a long name short, and says teammates where two names would take a third line (PR 17)", () => {
    const long = (id: string) =>
      ({ alex: "Alexandra Montgomery-Smith", kit: "Christopher", sam: "Sam", ana: "Ana" })[id] ??
      null;
    const step = (kept: { id: string; by?: string }[], changed: boolean) => ({
      label: "moved 3 stickies",
      restored: changed ? ["a"] : [],
      kept,
      changed,
    });
    expect(undoStepText(step([{ id: "x", by: "alex" }], true), "undo", long)).toBe(
      "Undone · 1 kept: Alexandra… changed it"
    );
    expect(undoStepText(step([{ id: "x", by: "kit" }], false), "redo", long)).toBe(
      "Nothing redone: Christoph… changed it"
    );
    expect(
      undoStepText(
        step(
          [
            { id: "x", by: "alex" },
            { id: "y", by: "sam" },
          ],
          true
        ),
        "undo",
        long
      )
    ).toBe("Undone · 2 kept: teammates changed them");
    // Two short names still fit: both said.
    expect(
      undoStepText(
        step(
          [
            { id: "x", by: "sam" },
            { id: "y", by: "ana" },
          ],
          false
        ),
        "undo",
        long
      )
    ).toBe("Nothing undone: Sam and Ana changed them");
  });
});
