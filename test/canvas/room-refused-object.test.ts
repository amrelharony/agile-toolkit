/**
 * One object a shared board can't hold (a table of 501 rows, imported
 * before the Import window cut them) no longer keeps the rest of the board
 * from a guest: it stays behind on its own. A line drawn level with the pen
 * is one they can hold, and goes with the rest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { WhiteboardHeartbeat, WhiteboardPatch } from "@/lib/whiteboard/diff-sync";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { straightStroke } from "@/app/(tools)/canvas/lib/straight-stroke";
import { freehandFixture, stickyFixture, tableFixture } from "./object-fixtures";
import { FakeChannel, fakeRoom } from "./room-harness";

const BOARD = "board-refused";
const note = (id: string) => stickyFixture({ id, boardId: BOARD, version: 1 });
const table = tableFixture({
  id: "big",
  boardId: BOARD,
  rows: Array.from({ length: 501 }, () => ["a", "b"]),
});
const board: WhiteboardObject[] = [note("n1"), table, note("n2")];

const mine = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const ids = (list: readonly WhiteboardObject[]) => list.map((o) => o.id);

function mount(start: WhiteboardObject[], join = false) {
  const channel = new FakeChannel();
  wire.room = fakeRoom(channel, "me");
  act(() => useWorkspaceStore.setState({ whiteboardObjects: start }));
  const { result } = renderHook(() => useCanvasRoom({ roomId: BOARD, boardId: BOARD, join }));
  return { channel, result };
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", undefined);
  useWorkspaceStore.setState({
    whiteboardObjects: [],
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("an object no shared board takes", () => {
  it("a guest gets the rest of the board", async () => {
    expect(isValidObject(table)).toBe(false);
    const { channel, result } = mount([], true);
    const answer = { removed: [], by: "sam", at: new Date().toISOString(), for: "me" };
    channel.send("sam", "whiteboard:patch", { ...answer, upserted: board });
    await act(async () => channel.deliver());
    expect(ids(mine())).toEqual(["n1", "n2"]);
    expect(result.current.synced).toBe(true);
  });

  it("a guest isn't left waiting when it is all there is", async () => {
    const { channel, result } = mount([], true);
    const answer = { removed: [], by: "sam", at: new Date().toISOString(), for: "me" };
    channel.send("sam", "whiteboard:patch", { ...answer, upserted: [table] });
    await act(async () => channel.deliver());
    expect(mine()).toEqual([]);
    expect(result.current.synced).toBe(true);
  });

  it("isn't sent, so an old build, which refuses the message, gets the rest too", async () => {
    const { channel } = mount(board);
    const listed: string[][] = [];
    channel.subscribe("guest", "whiteboard:heartbeat", (raw) =>
      listed.push(Object.keys((raw as WhiteboardHeartbeat).versions))
    );
    channel.deliver();
    expect(listed).toEqual([["n1", "n2"]]);

    const sent = () => channel.patches.splice(0).map((p) => p.patch as WhiteboardPatch);
    channel.send("guest", "whiteboard:request", { ids: ["n1", "big"], by: "guest" });
    channel.deliver();
    expect(sent().map((p) => ids(p.upserted))).toEqual([["n1"]]);

    // Imported now, with a note beside it.
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardObjects([{ ...table, id: "big2" }, note("n3")])
    );
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(sent().map((p) => ids(p.upserted))).toEqual([["n3"]]);

    // Deleted, it goes from a board that has it from when it still fitted.
    act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["big"]));
    await act(() => new Promise((r) => setTimeout(r, 120)));
    const [gone] = sent();
    expect(gone.removed).toEqual(["big"]);
    expect(gone.upserted.every(isValidObject)).toBe(true);
    expect(ids(gone.upserted)).toEqual(["big"]);
  });
});

describe("a pen stroke held straight and level, which has no height", () => {
  const underline = straightStroke(freehandFixture({ id: "u", boardId: BOARD, points: [0, 40] }), {
    x: 200,
    y: 40,
  });

  it("goes to a guest with the board, and as it's drawn, brought back and deleted", async () => {
    expect(underline).toMatchObject({ w: 200, h: 0 });
    const { channel } = mount([note("n1"), underline]);
    // What an old build takes: a message with every object in it valid.
    const sent = () =>
      channel.patches.splice(0).map(({ patch }) => {
        expect(patch.upserted.every(isValidObject)).toBe(true);
        return { upserted: ids(patch.upserted), removed: patch.removed };
      });
    channel.send("guest", "whiteboard:request", { ids: ["n1", "u"], by: "guest" });
    channel.deliver();
    expect(sent()).toEqual([{ upserted: ["n1", "u"], removed: [] }]);

    const { upsertWhiteboardObject, removeWhiteboardObjects } = useWorkspaceStore.getState();
    const step = async (change: () => void) => {
      act(change);
      await act(() => new Promise((r) => setTimeout(r, 120)));
      return sent();
    };
    expect(await step(() => upsertWhiteboardObject({ ...underline, id: "u2" }))).toEqual([
      { upserted: ["u2"], removed: [] },
    ]);
    expect(await step(() => removeWhiteboardObjects(["u"]))).toEqual([
      { upserted: ["u"], removed: ["u"] },
    ]);
    // An undo of that.
    expect(await step(() => upsertWhiteboardObject({ ...underline, version: 2 }))).toEqual([
      { upserted: ["u"], removed: [] },
    ]);
    // Nothing changes on the board it was drawn on.
    expect(mine().find((o) => o.id === "u")).toMatchObject({ h: 0 });
  });
});
