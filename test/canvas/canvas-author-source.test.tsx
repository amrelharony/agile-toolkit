/**
 * Who makes the open board's objects (lib/canvas-author): the board's
 * room identity, the id every patch it sends carries as `by`, followed as
 * it changes. On /canvas the board mounts before an owner's sign-in has
 * resolved, so it starts on the device's placeholder id and moves to the
 * signed-in one; an object stamped with the placeholder would have a maker
 * no patch of its sender's names, and a peer would refuse its removal.
 * A copy is the copier's too, with the original's maker and last writer
 * dropped: a duplicate (Mod+D), a paste (Mod+V) and the board menu's
 * Paste at the held point.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { stickyFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { canvasAuthor } from "@/app/(tools)/canvas/lib/canvas-author";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { PresenceIdentityProvider, type PresenceIdentity } from "@/lib/realtime/presence-identity";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-author";
const theirs: WhiteboardObject = {
  ...stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 }),
  createdBy: "ada",
  createdByName: "Ada",
  updatedBy: "grace",
};

let restoreLayout: () => void;
let signIn: (identity: PresenceIdentity | null) => void = () => {};

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  // The device's placeholder identity (use-room's getOrCreateUser).
  localStorage.setItem("agile-toolkit:user", JSON.stringify({ id: "device-1", name: "Player 1" }));
  useBoardChromeStore.setState({ keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [theirs] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    drawing: null,
    marquee: null,
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
});

/** The owner's page: the presence identity comes once sign-in resolves. */
function OwnerPage() {
  const [identity, setIdentity] = useState<PresenceIdentity | null>(null);
  signIn = setIdentity;
  return (
    <PresenceIdentityProvider identity={identity}>
      <WhiteboardCanvas boardId={BOARD} />
    </PresenceIdentityProvider>
  );
}

const board = () => screen.getByRole("application");
const objects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);

describe("the open board's author", () => {
  it("follows the room's identity as sign-in resolves after the board mounts", () => {
    render(<OwnerPage />);
    expect(canvasAuthor()).toEqual({ id: "device-1" });
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    expect(canvasAuthor()).toEqual({ id: "owner-1", name: "Mona Owner" });
  });

  it("stamps a sticky placed after sign-in with the signed-in identity", () => {
    render(<OwnerPage />);
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    act(() => useCanvasStore.getState().setTool("sticky"));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 500, 400));
    fireEvent(board(), pointerAt("pointerup", "mouse", 500, 400));
    const placed = objects().find((o) => o.id !== "s1");
    expect(placed).toMatchObject({
      type: "sticky",
      createdBy: "owner-1",
      createdByName: "Mona Owner",
    });
  });

  it("makes a duplicate (Mod+D) the duplicater's, not the original's maker or last writer", () => {
    render(<OwnerPage />);
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    fireEvent.keyDown(board(), { key: "d", ctrlKey: true });
    const copy = objects().find((o) => o.id !== "s1");
    expect(copy).toMatchObject({ createdBy: "owner-1", createdByName: "Mona Owner" });
    expect(copy).not.toHaveProperty("updatedBy");
  });

  // The paste reads the clipboard asynchronously, so the copy lands a
  // tick after the key.
  const pastedCopy = () =>
    waitFor(() => {
      const copy = objects().find((o) => o.id !== "s1");
      expect(copy).toBeDefined();
      return copy;
    });

  it("makes a paste (Mod+C, Mod+V) the paster's, not the original's maker or last writer", async () => {
    render(<OwnerPage />);
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
    const copy = await pastedCopy();
    expect(copy).toMatchObject({ createdBy: "owner-1", createdByName: "Mona Owner" });
    expect(copy).not.toHaveProperty("updatedBy");
  });

  it("makes the board menu's Paste at a point the paster's as well", async () => {
    render(<OwnerPage />);
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    // The open board's edit API, which the menu's Paste calls with the
    // held point (pasteAt).
    const edit = renderHook(() => useOpenCanvasActions());
    act(() => edit.result.current?.paste({ x: 600, y: 600 }));
    const copy = await pastedCopy();
    expect(copy).toMatchObject({ createdBy: "owner-1", createdByName: "Mona Owner" });
    expect(copy).not.toHaveProperty("updatedBy");
    expect(copy!.x + copy!.w / 2).toBe(600);
  });
});
