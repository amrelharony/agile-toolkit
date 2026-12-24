/**
 * Stamps (lib/whiteboard/stamps): an emoji a person leaves on an object.
 * Kept by person, so two people stamping one note at once both stay; no
 * undo step's; put on from the object's menu, added to or taken off on
 * the object itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { stampedBy } from "@/app/(tools)/canvas/components/stamp-badges";
import { isLiveChange, restoreStep } from "@/app/(tools)/canvas/lib/scoped-undo";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { applyPatch, createDiffer, mergeInbound } from "@/lib/whiteboard/diff-sync";
import { duplicateObjects } from "@/lib/whiteboard/clipboard";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { keepingStamps, mergeStamps, stampCounts, withStamp } from "@/lib/whiteboard/stamps";
import type { ObjectStamps, WhiteboardObject } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { frameFixture, imageFixture, lineFixture, stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

const BOARD = "board-stamps";
const note = (extra: Partial<WhiteboardObject> = {}) =>
  stickyFixture({ id: "n", boardId: BOARD, x: 100, y: 200, w: 200, h: 160, ...extra } as never);
const ana: ObjectStamps = { ana: { e: ["👍"], at: 1, n: "Ana" } };
const sam: ObjectStamps = { sam: { e: ["👍"], at: 1, n: "Sam" } };
const patch = (by: string, ...upserted: WhiteboardObject[]) => ({
  upserted,
  removed: [],
  by,
  at: "2026-12-22T10:00:00.000Z",
});

describe("two people's stamps at once", () => {
  it("both stay, on both boards, whoever's copy wins", () => {
    const was = note({ version: 5 });
    const anas = { ...was, version: 6, updatedAt: "2026-12-22T10:00:01.000Z", stamps: ana };
    const sams = { ...was, version: 6, updatedAt: "2026-12-22T10:00:02.000Z", stamps: sam };
    const onAnas = mergeInbound([anas], [patch("sam", sams)]);
    const onSams = mergeInbound([sams], [patch("ana", anas)]);
    expect(onAnas.merged[0].stamps).toEqual({ ...ana, ...sam });
    expect(onSams.merged[0].stamps).toEqual({ ...ana, ...sam });
    // Each board is told of it, at the same version.
    expect(onAnas.upserted).toHaveLength(1);
    expect(onSams.upserted).toHaveLength(1);
  });

  it("stay while one of them drags the note on, at a later version", () => {
    const dragged = note({ version: 12, x: 400, stamps: ana });
    const [kept] = applyPatch([dragged], patch("sam", note({ version: 6, stamps: sam })));
    expect(kept).toMatchObject({ x: 400, version: 12, stamps: { ...ana, ...sam } });
  });

  it("keep one taken off: an older copy doesn't bring it back", () => {
    const off = { ana: { e: [], at: 2, n: "Ana" } };
    expect(mergeStamps(off, ana)).toBe(off);
    expect(mergeStamps(ana, off)).toBe(off);
    expect(stampCounts(note({ stamps: off }))).toEqual([]);
  });

  it("send mine on again when a teammate's copy landed before it went", () => {
    const was = note({ version: 5 });
    const differ = createDiffer([was]);
    const mine = { ...was, version: 6, stamps: ana };
    const theirs = { ...was, version: 6, updatedAt: "2099-01-01T00:00:00.000Z", stamps: sam };
    const { merged, upserted } = mergeInbound([mine], [patch("sam", theirs)]);
    differ.settle([mine], merged, upserted);
    const out = differ.diff(merged, "ana");
    expect(out.empty).toBe(false);
    if (!out.empty) expect(out.value.upserted[0].stamps).toEqual({ ...ana, ...sam });
  });

  it("aren't lost to a write made from a copy read before they landed", () => {
    const drag = [note({ x: 500, version: 7 })];
    expect(keepingStamps(drag, [note({ version: 6, stamps: sam })])[0]).toMatchObject({
      x: 500,
      stamps: sam,
    });
  });
});

describe("what a stamp isn't", () => {
  it("is no step's to take back, and no reason to keep an object from an undo", () => {
    const before = note({ version: 1, x: 100 });
    const moved = note({ version: 2, x: 300 });
    const stamped = note({ version: 3, x: 300, stamps: sam });
    expect(isLiveChange(moved, stamped)).toBe(true);
    expect(isLiveChange(before, stamped)).toBe(false);
    const undone = restoreStep([before], [stamped], {
      touches: () => [{ seq: 1, by: "sam", beforeVersion: 2, live: true }],
      restore: (o, live) => ({ ...o, stamps: live?.stamps, version: 4 }),
    });
    expect(undone.kept).toEqual([]);
    expect(undone.next[0]).toMatchObject({ x: 100, stamps: sam });
  });

  it("is no reason to keep an object whose fields came back in another order", () => {
    const mine = imageFixture({
      id: "i",
      boardId: BOARD,
      version: 2,
      crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5, r: 1.5 },
    });
    // Sam's copy came from the account, which lists fields in its own order.
    const crop = { h: 0.5, r: 1.5, w: 0.5, x: 0.1, y: 0.1 };
    expect(isLiveChange(mine, { ...mine, crop, version: 3, stamps: sam })).toBe(true);
  });

  it("isn't copied with the object", () => {
    const [copy] = duplicateObjects([note({ stamps: sam })], BOARD);
    expect(copy.stamps).toBeUndefined();
  });

  it("isn't taken from a peer in any shape but its own", () => {
    expect(isValidObject(note({ stamps: { ...ana, ...sam } }))).toBe(true);
    for (const bad of [
      [],
      { ana: { e: "👍", at: 1 } },
      { ana: { e: ["x".repeat(40)], at: 1 } },
      { ana: { e: ["👍"], at: -1 } },
      { ana: { e: ["👍"], at: 1, n: "x".repeat(41) } },
      { "": { e: ["👍"], at: 1 } },
    ]) {
      expect(isValidObject({ ...note(), stamps: bad })).toBe(false);
    }
  });
});

describe("whose they are", () => {
  it("says you first, then names, and how many more", () => {
    expect(stampedBy([{ id: "ana", name: "Ana" }, { id: "me" }], "me")).toBe("You and Ana");
    expect(stampedBy([{ id: "x" }], "me")).toBe("Someone");
    const five = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id.toUpperCase() }));
    expect(stampedBy(five, "me")).toBe("A, B, C and 2 more");
  });

  it("keeps the picker's order, whoever came first", () => {
    const o = note();
    const stamps = withStamp(
      { ...o, stamps: withStamp(o, { id: "a" }, "👀", true) },
      { id: "a" },
      "👍",
      true
    );
    expect(stampCounts({ ...o, stamps }).map((c) => c.emoji)).toEqual(["👍", "👀"]);
  });
});

describe("on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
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
  });
  afterEach(() => {
    cleanup();
    restoreLayout();
    act(() => useCanvasStore.setState({ selection: [] }));
  });

  const all = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
  const counts = (id = "n") =>
    stampCounts(all().find((o) => o.id === id)!).map((c) => [c.emoji, c.people.length]);
  function board(objects: WhiteboardObject[], readOnly = false) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    return render(<WhiteboardCanvas boardId={BOARD} readOnly={readOnly} />);
  }
  const openMenu = (id = "n") => {
    const el = document.querySelector(`[data-canvas-object-id="${id}"]`)!;
    fireEvent.contextMenu(el, { clientX: 150, clientY: 250, button: 2 });
    return screen.getByRole("group", { name: "Stamp" });
  };

  it("puts one on from the object's menu, and takes it off there", () => {
    board([note({ stamps: ana })]);
    act(() => useCanvasStore.getState().setSelection(["n"]));
    const row = openMenu();
    const thumb = within(row).getByRole("menuitemcheckbox", { name: "Stamp thumbs up" });
    expect(within(row).getAllByRole("menuitemcheckbox")).toHaveLength(6);
    expect(thumb).toHaveAttribute("aria-checked", "false");
    fireEvent.click(thumb);
    expect(counts()).toEqual([["👍", 2]]);
    const again = within(openMenu()).getByRole("menuitemcheckbox", { name: "Stamp thumbs up" });
    expect(again).toHaveAttribute("aria-checked", "true");
    fireEvent.click(again);
    expect(counts()).toEqual([["👍", 1]]);
  });

  it("adds to one on the object with a click, which selects nothing", () => {
    board([note({ stamps: ana, locked: true })]);
    const badge = screen.getByRole("button", { name: "thumbs up, 1 stamp: Ana" });
    fireEvent.pointerDown(badge);
    fireEvent.click(badge);
    expect(counts()).toEqual([["👍", 2]]);
    expect(useCanvasStore.getState().selection).toEqual([]);
    const mine = screen.getByRole("button", { name: "thumbs up, 2 stamps: You and Ana" });
    expect(mine).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(mine);
    expect(counts()).toEqual([["👍", 1]]);
  });

  it("goes on what hasn't got it when only some of the selection has", () => {
    const frame = frameFixture({ id: "f", boardId: BOARD, x: 400, y: 100, w: 200, h: 200 });
    const line = lineFixture("line", { id: "l", boardId: BOARD, x: 700, y: 100, w: 50, h: 50 });
    board([note(), frame, line]);
    act(() => useCanvasStore.getState().setSelection(["n"]));
    fireEvent.click(within(openMenu()).getByRole("menuitemcheckbox", { name: "Stamp party" }));
    act(() => useCanvasStore.getState().setSelection(["n", "f", "l"]));
    fireEvent.click(within(openMenu()).getByRole("menuitemcheckbox", { name: "Stamp party" }));
    expect(counts("n")).toEqual([["🎉", 1]]);
    expect(counts("f")).toEqual([["🎉", 1]]);
    // A line has no box to hold one.
    expect(counts("l")).toEqual([]);
  });

  it("shows a viewer the stamps, with nothing to press", () => {
    board([note({ stamps: ana })], true);
    expect(screen.getByRole("img", { name: "thumbs up, 1 stamp: Ana" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /thumbs up/ })).toBeNull();
  });
});
