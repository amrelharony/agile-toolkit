import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

/**
 * Align, distribute and Tidy up (hooks/use-align-distribute, canvas round
 * 2 PR 4). Only what moves is written, and nothing records an undo step
 * that changes nothing: a distribute of a pile that overlaps says so and
 * offers Tidy up instead. Tidy up moves a group as one, leaves locked
 * objects (and a group with one) where they are, brings a live board's
 * cards with it, and offers "Tidied N objects · Undo". What they say when
 * nothing moves is a board note (lib/board-note), not a toast. Align and
 * distribute move a group, and a frame with what it holds, as one (PR 10).
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import { toast } from "@/lib/utils/toast";
import { useAlignDistribute } from "@/app/(tools)/canvas/hooks/use-align-distribute";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { SPRINT_BOARD_TOOL } from "@/app/(tools)/canvas/lib/live-board-ids";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  cardFixture,
  frameFixture,
  freehandFixture,
  kanbanFixture,
  lineFixture,
  stickyFixture,
} from "./object-fixtures";

const note = (id: string, x: number, y: number, extra: Partial<WhiteboardObject> = {}) =>
  ({ ...stickyFixture({ id, x, y, w: 200, h: 160 }), ...extra }) as WhiteboardObject;

function setup(objects: WhiteboardObject[], selection: string[], readOnly = false) {
  const objectsById = new Map(objects.map((o) => [o.id, o]));
  const upsertMany = vi.fn();
  const pushSnapshot = vi.fn(() => ({ id: 7 }) as never);
  const log = vi.fn();
  const onUndoable = vi.fn();
  const hook = renderHook(() =>
    useAlignDistribute({
      selection,
      objectsById,
      upsertMany,
      pushSnapshot,
      log,
      onUndoable,
      readOnly,
    })
  );
  const written = () =>
    new Map<string, WhiteboardObject>(
      upsertMany.mock.calls.flatMap((c) => c[0] as WhiteboardObject[]).map((o) => [o.id, o])
    );
  return { api: () => hook.result.current, upsertMany, pushSnapshot, onUndoable, written };
}

/** The board note the press said, once its task ends. */
async function said() {
  await Promise.resolve();
  return getBoardNote();
}

afterEach(() => {
  dismissBoardNote();
  vi.mocked(toast.info).mockClear();
});

describe("distribute", () => {
  it("records no step for a pile that overlaps, and offers Tidy up instead", async () => {
    const b = setup([note("a", 0, 0), note("b", 20, 10), note("c", 40, 20)], ["a", "b", "c"]);
    act(() => b.api().onDistribute("distribute-h"));
    expect(b.pushSnapshot).not.toHaveBeenCalled();
    expect(b.upsertMany).not.toHaveBeenCalled();
    const overlap = await said();
    expect(overlap?.text).toBe("No room to space these out: they overlap");
    const action = overlap!.action!;
    expect(action).toMatchObject({ label: "Tidy up instead", name: "Tidy up instead" });
    // A note on the board, not a toast the quiet page would hold back.
    expect(toast.info).not.toHaveBeenCalled();

    act(() => action.onClick());
    expect(b.pushSnapshot).toHaveBeenCalledTimes(1);
    expect(b.written().get("b")).toMatchObject({ x: 216, y: 0 });
    expect(b.onUndoable).toHaveBeenCalledWith("Tidied 3 objects", { id: 7 });
  });

  it("says which way there's no room when nothing overlaps (a column spaced across)", async () => {
    const column = [note("a", 0, 0), note("b", 0, 200), note("c", 0, 400), note("d", 0, 600)];
    const across = setup(column, ["a", "b", "c", "d"]);
    act(() => across.api().onDistribute("distribute-h"));
    expect(across.pushSnapshot).not.toHaveBeenCalled();
    const acrossNote = await said();
    expect(acrossNote?.text).toBe("No room to space these across");
    expect(acrossNote?.action?.label).toBe("Tidy up instead");

    const row = [note("a", 0, 0), note("b", 250, 0), note("c", 500, 0)];
    const down = setup(row, ["a", "b", "c"]);
    act(() => down.api().onDistribute("distribute-v"));
    expect((await said())?.text).toBe("No room to space these down");
  });

  it("records no step when they're already evenly spaced", async () => {
    const b = setup([note("a", 0, 0), note("b", 300, 0), note("c", 600, 0)], ["a", "b", "c"]);
    act(() => b.api().onDistribute("distribute-h"));
    expect(b.pushSnapshot).not.toHaveBeenCalled();
    expect(await said()).toEqual({ text: "Already evenly spaced", seq: expect.any(Number) });
  });

  it("records no step for a second distribute, whose float sums move nothing but a hair", async () => {
    // Positions from a drag at some zoom are fractional; summing widths
    // and gaps lands a hair (~1e-13 px) off where the first run put them.
    const at = (id: string, x: number, w: number) => ({
      ...stickyFixture({ id, x, y: 0, w, h: 160 }),
    });
    const spread = [
      at("a", 343.386356180248, 167.79532857136581),
      at("b", 604.2253342243961, 219.2333781017146),
      at("c", 876.1515900847277, 68.39297815151185),
      at("d", 1009.936464466125, 133.1998713701963),
    ];
    const first = setup(spread, ["a", "b", "c", "d"]);
    act(() => first.api().onDistribute("distribute-h"));
    expect(first.pushSnapshot).toHaveBeenCalledTimes(1);
    // The ends are its anchors: they stay exactly where they were.
    expect(first.written().has("a")).toBe(false);
    expect(first.written().has("d")).toBe(false);
    const after = spread.map((o) => first.written().get(o.id) ?? o);

    const again = setup(after, ["a", "b", "c", "d"]);
    act(() => again.api().onDistribute("distribute-h"));
    expect(again.pushSnapshot).not.toHaveBeenCalled();
    expect(again.upsertMany).not.toHaveBeenCalled();
    expect((await said())?.text).toBe("Already evenly spaced");
  });

  it("writes only what it moves", () => {
    const b = setup([note("a", 0, 0), note("b", 250, 0), note("c", 600, 0)], ["a", "b", "c"]);
    act(() => b.api().onDistribute("distribute-h"));
    expect(b.pushSnapshot).toHaveBeenCalledTimes(1);
    expect(Array.from(b.written().keys())).toEqual(["b"]);
    expect(b.written().get("b")).toMatchObject({ x: 300, version: 2 });
  });
});

describe("align", () => {
  it("records no step when everything is aligned already", () => {
    const b = setup([note("a", 0, 0), note("b", 300, 0)], ["a", "b"]);
    act(() => b.api().onAlign("align-top"));
    expect(b.pushSnapshot).not.toHaveBeenCalled();
    expect(b.upsertMany).not.toHaveBeenCalled();
  });

  it("records no step for a second centre align, whose float sums move nothing but a hair", () => {
    const objects = [
      stickyFixture({ id: "a", x: 736.6116136017309, y: 0, w: 107.84745107304653, h: 160 }),
      stickyFixture({ id: "b", x: 168.440738771316, y: 300, w: 195.87413237703691, h: 160 }),
    ];
    const first = setup(objects, ["a", "b"]);
    act(() => first.api().onAlign("align-center-x"));
    expect(first.pushSnapshot).toHaveBeenCalledTimes(1);
    const after = objects.map((o) => first.written().get(o.id) ?? o);

    const again = setup(after, ["a", "b"]);
    act(() => again.api().onAlign("align-center-x"));
    expect(again.pushSnapshot).not.toHaveBeenCalled();
    expect(again.upsertMany).not.toHaveBeenCalled();
  });

  // Canvas round 2, PR 10 (N11): a group and a frame line up as units.
  it("lines a group up as one, its members keeping their places in it", () => {
    const objects = [
      note("g1", 300, 100, { groupId: "g" }),
      note("g2", 600, 300, { groupId: "g" }),
      note("s", 0, 500),
    ];
    const b = setup(objects, ["g1", "g2", "s"]);
    act(() => b.api().onAlign("align-left"));
    // The group's left edge (300) goes to the sticky's (0), the whole group by 300.
    expect(b.written().get("g1")).toMatchObject({ x: 0, y: 100 });
    expect(b.written().get("g2")).toMatchObject({ x: 300, y: 300 });
    expect(b.written().has("s")).toBe(false);
  });

  it("still lines up a group's own members when the group is all that's selected", () => {
    const objects = [
      note("g1", 300, 100, { groupId: "g" }),
      note("g2", 600, 300, { groupId: "g" }),
    ];
    const b = setup(objects, ["g1", "g2"]);
    act(() => b.api().onAlign("align-left"));
    expect(b.written().get("g2")).toMatchObject({ x: 300, y: 300 });
  });

  it("lines up a lone group's members but its locked one, which stays put", () => {
    const objects = [
      note("g1", 300, 100, { groupId: "g" }),
      note("g2", 600, 300, { groupId: "g" }),
      note("g3", 100, 500, { groupId: "g", locked: true }),
      note("g4", 450, 700, { groupId: "g" }),
    ];
    const b = setup(objects, ["g1", "g2", "g3", "g4"]);
    act(() => b.api().onAlign("align-left"));
    expect(b.written().get("g2")).toMatchObject({ x: 300, y: 300 });
    expect(b.written().get("g4")).toMatchObject({ x: 300, y: 700 });
    expect(b.written().has("g3")).toBe(false);
    // Distribute too: three unlocked, spaced down evenly.
    const d = setup(objects, ["g1", "g2", "g3", "g4"]);
    act(() => d.api().onDistribute("distribute-v"));
    expect(d.written().get("g2")).toMatchObject({ y: 400 });
  });

  it("moves a frame with what it holds, and says a frame alone has nothing to line up", async () => {
    const frame = frameFixture({ id: "f", x: 400, y: 0, w: 400, h: 300, z: 1 });
    const inside = note("in", 450, 50, { z: 2 });
    const locked = note("lk", 600, 100, { z: 3, locked: true });
    const s = note("s", 0, 400);
    const b = setup([frame, inside, locked, s], ["f", "s"]);
    act(() => b.api().onAlign("align-left"));
    expect(b.written().get("f")).toMatchObject({ x: 0 });
    expect(b.written().get("in")).toMatchObject({ x: 50, y: 50 });
    expect(b.written().has("lk")).toBe(false);

    // The frame and its contents selected: one unit, nothing to line up.
    const alone = setup([frame, inside, s], ["f", "in"]);
    act(() => alone.api().onAlign("align-left"));
    expect(alone.upsertMany).not.toHaveBeenCalled();
    expect((await said())?.text).toBe("Nothing to align: one frame holds it all");
    act(() => alone.api().onDistribute("distribute-h"));
    expect(alone.upsertMany).not.toHaveBeenCalled();
    expect((await said())?.text).toBe("Nothing to space out: one frame holds it all");
    // A board note, not a toast held until the visitor leaves /canvas.
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("moves a group that crosses a frame's edge with the frame, whole", () => {
    const frame = frameFixture({ id: "f", x: 400, y: 0, w: 400, h: 300, z: 1 });
    const inside = note("in", 450, 50, { z: 2, groupId: "g" });
    // Its centre (900, 130) is past the frame's right edge.
    const mate = note("mate", 800, 50, { z: 3, groupId: "g" });
    const s = note("s", 0, 400);
    const b = setup([frame, inside, mate, s], ["f", "s"]);
    act(() => b.api().onAlign("align-left"));
    expect(b.written().get("in")).toMatchObject({ x: 50, y: 50 });
    expect(b.written().get("mate")).toMatchObject({ x: 400, y: 50 });
  });

  it("moves a group two of the frames hold parts of once, with the one holding most of it", () => {
    const f1 = frameFixture({ id: "f1", x: 0, y: 100, w: 400, h: 300, z: 1 });
    const f2 = frameFixture({ id: "f2", x: 420, y: 200, w: 400, h: 300, z: 1 });
    // Two of the group in f1, one in f2.
    const g1 = note("g1", 200, 150, { z: 2, w: 80, h: 80, groupId: "g" });
    const g2 = note("g2", 300, 250, { z: 3, w: 80, h: 80, groupId: "g" });
    const g3 = note("g3", 440, 250, { z: 4, w: 80, h: 80, groupId: "g" });
    const s = note("s", 2000, 0);
    const b = setup([f1, f2, g1, g2, g3, s], ["f1", "f2", "s"]);
    act(() => b.api().onAlign("align-top"));
    expect(b.written().get("f1")).toMatchObject({ y: 0 });
    expect(b.written().get("f2")).toMatchObject({ y: 0 });
    // With f1, up 100 (f2 went up 200), each written once.
    expect(b.written().get("g1")).toMatchObject({ x: 200, y: 50 });
    expect(b.written().get("g3")).toMatchObject({ x: 440, y: 150 });
    const ids = (b.upsertMany.mock.calls[0][0] as WhiteboardObject[]).map((o) => o.id);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it("spaces out frames with what they hold", () => {
    const frames = [0, 500, 2000].map((x, i) =>
      frameFixture({ id: `f${i}`, x, y: 0, w: 400, h: 300, z: 1 })
    );
    const inside = note("in", 550, 50, { z: 2, w: 100, h: 100 });
    const b = setup([...frames, inside], ["f0", "f1", "f2"]);
    act(() => b.api().onDistribute("distribute-h"));
    // The middle frame goes to the middle of the gap, its sticky with it.
    expect(b.written().get("f1")).toMatchObject({ x: 1000 });
    expect(b.written().get("in")).toMatchObject({ x: 1050, y: 50 });
  });
});

describe("Tidy up", () => {
  it("lays the selection out in reading order as one undo step, with an Undo", () => {
    const b = setup(
      [note("c", 40, 30), note("a", 10, 5), note("b", 25, 20), note("d", 55, 45)],
      ["a", "b", "c", "d"]
    );
    act(() => b.api().onTidyUp());
    expect(b.pushSnapshot).toHaveBeenCalledTimes(1);
    expect(b.upsertMany).toHaveBeenCalledTimes(1);
    // Four in a heap: 2 columns, from the pile's top-left, where the
    // first one already is.
    const w = b.written();
    expect(w.has("a")).toBe(false);
    expect(w.get("b")).toMatchObject({ x: 226, y: 5 });
    expect(w.get("c")).toMatchObject({ x: 10, y: 181 });
    expect(w.get("d")).toMatchObject({ x: 226, y: 181 });
    expect(b.onUndoable).toHaveBeenCalledWith("Tidied 4 objects", { id: 7 });
  });

  it("moves a group as one, its members keeping their places in it", () => {
    const g = { groupId: "g1" };
    const b = setup(
      [note("g-a", 0, 0, g), note("g-b", 210, 0, g), note("x", 100, 40), note("y", 150, 60)],
      ["g-a", "g-b", "x", "y"]
    );
    act(() => b.api().onTidyUp());
    const w = b.written();
    const ga = w.get("g-a") ?? note("g-a", 0, 0);
    const gb = w.get("g-b") ?? note("g-b", 210, 0);
    expect(gb.x - ga.x).toBe(210);
    expect(gb.y - ga.y).toBe(0);
    // Three units (the group, x, y) in a heap: 2 columns; the group is
    // first, and its 410 px wide column puts x 16 px past it.
    expect(w.get("x")).toMatchObject({ x: 426, y: 0 });
    expect(b.onUndoable).toHaveBeenCalledWith("Tidied 4 objects", { id: 7 });
  });

  it("leaves locked objects, and a group with a locked member, where they are", () => {
    const b = setup(
      [
        note("a", 0, 0),
        note("b", 30, 30),
        note("lock", 10, 10, { locked: true }),
        note("g-a", 20, 20, { groupId: "g" }),
        note("g-b", 40, 40, { groupId: "g", locked: true }),
      ],
      ["a", "b", "lock", "g-a", "g-b"]
    );
    act(() => b.api().onTidyUp());
    const w = b.written();
    expect(w.has("lock")).toBe(false);
    expect(w.has("g-a")).toBe(false);
    expect(w.has("g-b")).toBe(false);
    expect(w.get("b")).toMatchObject({ x: 216, y: 0 });
    expect(b.onUndoable).toHaveBeenCalledWith("Tidied 2 objects, 3 locked stayed put", {
      id: 7,
    });
  });

  it("moves ink with its box and lines by their normalised box; connectors follow their ends", () => {
    const ink = freehandFixture({
      id: "ink",
      x: 300,
      y: 0,
      w: 10,
      h: 10,
      points: [300, 0, 310, 10],
    });
    // Drawn right to left: its box is x 380..400.
    const line = lineFixture("line", { id: "ln", x: 400, y: 5, w: -20, h: 0 });
    const conn = {
      ...lineFixture("line", { id: "cn" }),
      type: "connector",
      fromId: "a",
      toId: "ink",
    } as unknown as WhiteboardObject;
    const b = setup([note("a", 0, 0), ink, line, conn], ["a", "ink", "ln", "cn"]);
    act(() => b.api().onTidyUp());
    const w = b.written();
    expect(w.has("cn")).toBe(false);
    // A row of three (no heap): a, ink, then the line's box.
    expect(w.get("ink")).toMatchObject({ x: 216, y: 0, points: [216, 0, 226, 10] });
    expect(w.get("ln")).toMatchObject({ x: 216 + 26 + 20, y: 0, w: -20 });
  });

  it("brings a live board's cards along, and never tidies them on their own", () => {
    const board = kanbanFixture({
      id: "sb",
      x: 500,
      y: 0,
      w: 600,
      h: 400,
      sourceRef: { tool: SPRINT_BOARD_TOOL, entityId: "sprint-1" },
    } as Partial<WhiteboardObject> as never);
    const card = cardFixture({ id: "sb__story-1", x: 520, y: 60, w: 180, h: 100, locked: true });
    const b = setup([note("a", 0, 0), board, card], ["a", "sb", "sb__story-1"]);
    act(() => b.api().onTidyUp());
    const w = b.written();
    // The board goes 16 px right of the note; its card the same 284 px left.
    expect(w.get("sb")).toMatchObject({ x: 216, y: 0 });
    expect(w.get("sb__story-1")).toMatchObject({ x: 520 - 284, y: 60 });
    expect(b.onUndoable).toHaveBeenCalledWith("Tidied 2 objects", { id: 7 });
  });

  it("says when there's nothing to tidy, and records nothing", async () => {
    const tidy = setup([note("a", 0, 0), note("b", 216, 0)], ["a", "b"]);
    act(() => tidy.api().onTidyUp());
    expect((await said())?.text).toBe("Already tidy");
    expect(tidy.pushSnapshot).not.toHaveBeenCalled();

    const group = setup(
      [note("a", 0, 0, { groupId: "g" }), note("b", 50, 50, { groupId: "g" })],
      ["a", "b"]
    );
    act(() => group.api().onTidyUp());
    expect((await said())?.text).toBe("Nothing to tidy: a group moves as one");
    expect(group.pushSnapshot).not.toHaveBeenCalled();

    const locked = setup([note("a", 0, 0), note("b", 50, 50, { locked: true })], ["a", "b"]);
    act(() => locked.api().onTidyUp());
    expect((await said())?.text).toBe("Nothing to tidy: locked objects stay put");

    const one = setup([note("a", 0, 0)], ["a"]);
    act(() => one.api().onTidyUp());
    expect((await said())?.text).toBe("Nothing to tidy");
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("does nothing on a read-only board", () => {
    const b = setup([note("a", 0, 0), note("b", 30, 30)], ["a", "b"], true);
    act(() => b.api().onTidyUp());
    act(() => b.api().onAlign("align-left"));
    expect(b.pushSnapshot).not.toHaveBeenCalled();
    expect(b.upsertMany).not.toHaveBeenCalled();
  });
});
