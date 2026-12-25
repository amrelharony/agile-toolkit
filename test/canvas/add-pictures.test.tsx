/**
 * Adding pictures: a phone's photos are made small enough to keep and to
 * send, land side by side in view and clear of the notes, and what can't
 * be added is said, with nothing left to undo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const read = vi.hoisted(() => ({ file: null as null | ((f: File) => Promise<unknown>) }));
vi.mock("@/lib/whiteboard/image-import", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whiteboard/image-import")>();
  return {
    ...actual,
    fileToImage: (f: File, name?: string) =>
      read.file ? read.file(f) : actual.fileToImage(f, name),
  };
});

import { aabbIntersect } from "@/lib/geometry/bbox";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  IMAGE_KEEP_BYTES,
  SHRINK_STEPS,
  fileToImage,
  firstToFit,
  fitEdge,
  gifMoves,
  layOutImages,
  storageHasRoom,
} from "@/lib/whiteboard/image-import";
import { useCanvasUndoStack } from "@/app/(tools)/canvas/use-undo-stack";
import { pictureNote, useCanvasImports } from "@/app/(tools)/canvas/hooks/use-canvas-imports";
import { getBoardNote, dismissBoardNote, noteFits } from "@/app/(tools)/canvas/lib/board-note";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { stickyFixture } from "./object-fixtures";

const BOARD = "board-photos";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  read.file = null;
  dismissBoardNote();
});

describe("a picture's size", () => {
  it("takes the first step that is small enough", async () => {
    const tried: number[][] = [];
    const encode = async (edge: number, quality: number) => {
      tried.push([edge, quality]);
      return new Blob([new Uint8Array(edge * 200 * quality)]);
    };
    const blob = await firstToFit(encode);
    expect(blob!.size).toBeLessThanOrEqual(IMAGE_KEEP_BYTES);
    expect(tried).toEqual(SHRINK_STEPS.slice(0, tried.length));
    expect(tried.length).toBeGreaterThan(1);
  });

  it("keeps the smallest when none is", async () => {
    const encode = async (edge: number) => new Blob([new Uint8Array(edge * 1000)]);
    expect((await firstToFit(encode))!.size).toBe(640_000);
  });

  it("keeps its shape, and never grows", () => {
    expect(fitEdge(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(fitEdge(300, 900, 1600)).toEqual({ w: 300, h: 900 });
  });

  it("tells a GIF that moves", () => {
    const frame = [0x21, 0xf9, 0x04, 0, 0, 0, 0, 0];
    expect(gifMoves(new Uint8Array([...frame]))).toBe(false);
    expect(gifMoves(new Uint8Array([...frame, 1, 2, ...frame]))).toBe(true);
  });

  it("turns away an empty file and one that is no picture", async () => {
    expect(await fileToImage(new File([], "a.png", { type: "image/png" }))).toMatchObject({
      ok: false,
    });
    const page = new File(["<script>"], "a.png", { type: "text/html" });
    expect(await fileToImage(page)).toMatchObject({ ok: false });
  });
});

describe("where pictures go", () => {
  const view = { x: 0, y: 0, w: 390, h: 700 };
  const four = Array.from({ length: 4 }, () => ({ w: 400, h: 300 }));
  const inside = (r: { x: number; y: number; w: number; h: number }) =>
    r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h;

  it("all in view, none over another", () => {
    const places = layOutImages(four, view, null, []);
    expect(places.every(inside)).toBe(true);
    places.forEach((a, i) =>
      places.slice(i + 1).forEach((b) => expect(aabbIntersect(a, b)).toBe(false))
    );
    for (const p of places) expect(p.w / p.h).toBeCloseTo(4 / 3, 1);
  });

  it("clear of the notes in view", () => {
    const note = { x: 60, y: 200, w: 150, h: 110 };
    for (const n of [1, 2, 4]) {
      const places = layOutImages(four.slice(0, n), view, null, [note]);
      expect(places.every(inside)).toBe(true);
      expect(places.some((p) => aabbIntersect(p, note))).toBe(false);
    }
  });

  it("under what fills the view when it has no room, and where they're dropped", () => {
    const under = { x: 0, y: view.y + view.h + 40, w: 390, h: 100 };
    const [full] = layOutImages([{ w: 200, h: 100 }], view, null, [view, under]);
    expect(full).toMatchObject({ x: 95, w: 200, h: 100 });
    // Not in the 40 px between the two, which it would cover.
    expect(full.y).toBeGreaterThanOrEqual(under.y + under.h);
    const [dropped] = layOutImages([{ w: 200, h: 100 }], view, { x: 1000, y: 50 }, [view]);
    expect(dropped).toEqual({ x: 900, y: 0, w: 200, h: 100 });
  });
});

describe("adding them", () => {
  const picture = (chars = 1_000) => ({
    ok: true,
    image: { src: "x".repeat(chars), w: 400, h: 300, alt: "a", bytes: chars },
  });
  const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
  const pushSnapshot = vi.fn();
  const mount = () =>
    renderHook(() =>
      useCanvasImports({
        boardId: BOARD,
        upsertMany: (list) => useWorkspaceStore.getState().upsertWhiteboardObjects(list),
        setSelection: (ids) => useCanvasStore.setState({ selection: ids }),
        pushSnapshot,
        log: vi.fn(),
        logActivity: vi.fn(),
        readOnly: false,
        editingObjectId: null,
        chatComposerScreen: null,
        getSafeRect: () => ({ x: 0, y: 60, w: 390, h: 640 }),
      })
    ).result.current.importImagesAt;
  const objects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];

  beforeEach(() => {
    pushSnapshot.mockClear();
    localStorage.setItem("something", "stored");
    useCanvasStore.setState({ camera: { x: 100, y: 0, zoom: 1 }, selection: [] });
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "n", boardId: BOARD, z: 7 })],
    });
  });

  it("puts them on top, picked, as one undo step", async () => {
    read.file = async () => picture();
    const add = mount();
    await act(() => add([file("a"), file("b")]));
    const added = objects().slice(1);
    expect(added.map((o) => [o.type, o.z])).toEqual([
      ["image", 8],
      ["image", 9],
    ]);
    expect(useCanvasStore.getState().selection).toEqual(added.map((o) => o.id));
    expect(pushSnapshot).toHaveBeenCalledTimes(1);
    expect(getBoardNote()).toBeNull();
  });

  it("brings them into view when the view had no room for them", async () => {
    read.file = async () => picture();
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "n", boardId: BOARD, x: 0, y: 0, w: 900, h: 900 })],
    });
    const add = mount();
    await act(() => add([file("a.jpg")]));
    const added = objects().find((o) => o.type === "image")!;
    expect(added.y).toBeGreaterThan(900);
    const { camera } = useCanvasStore.getState();
    expect(added.y + added.h).toBeLessThanOrEqual(camera.y + 700 / camera.zoom);
  });

  it("says when one can't be opened, and leaves nothing to undo", async () => {
    read.file = async () => ({ ok: false, err: "no" });
    const add = mount();
    await act(() => add([file("a.heic")]));
    expect(getBoardNote()?.text).toBe("This browser can't open that picture");
    expect(objects()).toHaveLength(1);
    expect(pushSnapshot).not.toHaveBeenCalled();
  });

  it("stops when the storage is full, and says how many went on", async () => {
    read.file = async () => picture(200_000);
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k, v) {
      if (v.length > 300_000) throw new DOMException("full", "QuotaExceededError");
      setItem.call(this, k, v);
    });
    const add = mount();
    await act(() => add([file("a"), file("b"), file("c")]));
    expect(objects()).toHaveLength(2);
    expect(getBoardNote()?.text).toBe("Storage is full: 1 of 3 pictures added");
    expect(localStorage.getItem("agile-toolkit:room-check")).toBeNull();
  });

  it("on a board since left, they land there and the open one keeps its own undo", async () => {
    let ready: (v: unknown) => void = () => {};
    read.file = () => new Promise((resolve) => (ready = resolve));
    const OTHER = `${BOARD}-other`;
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "n", boardId: BOARD }),
        stickyFixture({ id: "o1", boardId: OTHER }),
        stickyFixture({ id: "o2", boardId: OTHER }),
      ],
    });
    const { result, rerender } = renderHook(
      ({ boardId }) => {
        const undo = useCanvasUndoStack(boardId);
        const { importImagesAt } = useCanvasImports({
          boardId,
          upsertMany: (list) => useWorkspaceStore.getState().upsertWhiteboardObjects(list),
          setSelection: (ids) => useCanvasStore.setState({ selection: ids }),
          pushSnapshot: undo.pushSnapshot,
          log: vi.fn(),
          logActivity: vi.fn(),
          readOnly: false,
          editingObjectId: null,
          chatComposerScreen: null,
          getSafeRect: () => ({ x: 0, y: 60, w: 390, h: 640 }),
        });
        return { undo, importImagesAt };
      },
      { initialProps: { boardId: BOARD } }
    );
    const adding = result.current.importImagesAt([file("a.jpg")]);
    await act(async () => {});
    // Off to the other board, at another place, while the photo is read.
    rerender({ boardId: OTHER });
    const camera = { x: 9_000, y: 9_000, zoom: 1 };
    useCanvasStore.setState({ camera, selection: ["o1"] });
    await act(async () => {
      ready(picture());
      await adding;
    });
    const image = objects().find((o) => o.type === "image")!;
    expect(image.boardId).toBe(BOARD);
    // In the view it was added from, not where the other board stands.
    expect(image.x).toBeLessThan(1_000);
    expect(useCanvasStore.getState()).toMatchObject({ camera, selection: ["o1"] });
    // Nothing was done on this board: nothing to undo.
    const before = objects();
    act(() => void result.current.undo.undo());
    expect(objects()).toBe(before);
  });

  it("goes on where storage is blocked: the board is in memory there", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("no", "SecurityError");
    });
    expect(storageHasRoom(10)).toBe(true);
  });

  it("each note fits a phone's two lines", () => {
    const notes = [
      pictureNote(1, 0, false),
      pictureNote(30, 0, false),
      pictureNote(30, 12, false),
      pictureNote(1, 0, true),
      pictureNote(30, 12, true),
    ];
    for (const n of notes) expect(noteFits(n!)).toBe(true);
    expect(pictureNote(2, 2, false)).toBeNull();
  });
});
