import { describe, expect, it } from "vitest";
import { moveFrame, orderedFrames } from "@/lib/whiteboard/frame-order";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { frameFixture, stickyFixture } from "./object-fixtures";

const at = (id: string, x: number, y: number, order?: number) =>
  frameFixture({ id, x, y, ...(order === undefined ? {} : { order }) });
const ids = (objects: readonly WhiteboardObject[]) => orderedFrames(objects).map((f) => f.id);
/** The board after the panel's save. */
const after = (frames: WhiteboardFrame[], from: number, to: number) => {
  const patches = new Map(moveFrame(orderedFrames(frames), from, to).map((p) => [p.id, p.patch]));
  return frames.map((f) => ({ ...f, ...patches.get(f.id) }));
};

describe("the frames' order", () => {
  it("reads the board in rows until it's put in an order", () => {
    const frames = [at("c", 0, 500), at("b", 700, 20), at("a", 0, 60)];
    expect(ids([...frames, stickyFixture({ id: "s" })])).toEqual(["a", "b", "c"]);
  });

  it("reads a row left to right though its tops are a few pixels apart, wherever it stands", () => {
    // Either side of 200 and of 0: a row is a row on any part of the board.
    expect(ids([at("left", 0, 203), at("middle", 700, 197), at("right", 1400, 203)])).toEqual([
      "left",
      "middle",
      "right",
    ]);
    expect(ids([at("left", 0, 2), at("right", 700, -2)])).toEqual(["left", "right"]);
    // As far apart as a row goes, and a pixel more.
    expect(ids([at("left", 0, 100), at("right", 700, 0)])).toEqual(["left", "right"]);
    expect(ids([at("under", 0, 101), at("top", 700, 0)])).toEqual(["top", "under"]);
  });

  it("keeps the order it was given, wherever the frames are dragged", () => {
    const frames = [at("a", 0, 0), at("b", 700, 0), at("c", 1400, 0)];
    const moved = after(frames, 2, 0);
    expect(ids(moved)).toEqual(["c", "a", "b"]);
    expect(ids(moved.map((f) => (f.id === "a" ? { ...f, x: 5000 } : f)))).toEqual(["c", "a", "b"]);
  });

  it("puts a frame made since after the ordered ones", () => {
    const moved = after([at("a", 0, 0), at("b", 700, 0)], 0, 1);
    expect(ids([at("new", -900, -900), ...moved])).toEqual(["b", "a", "new"]);
  });

  it("saves only the frames whose place changed, and nothing for a move to nowhere", () => {
    const frames = [at("a", 0, 0, 0), at("b", 0, 0, 1), at("c", 0, 0, 2), at("d", 0, 0, 3)];
    expect(moveFrame(frames, 1, 2)).toEqual([
      { id: "c", patch: { order: 1 } },
      { id: "b", patch: { order: 2 } },
    ]);
    expect(moveFrame(frames, 1, 1)).toEqual([]);
    expect(moveFrame(frames, 3, 4)).toEqual([]);
  });

  it("is checked with the rest of a frame", () => {
    expect(isValidObject(at("a", 0, 0, 2))).toBe(true);
    expect(isValidObject({ ...at("a", 0, 0), order: "first" })).toBe(false);
  });
});
