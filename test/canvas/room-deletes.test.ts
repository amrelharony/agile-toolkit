/**
 * What was deleted on a shared board stays deleted for everyone: a big
 * removal reaches the others (a message over the room's limit is dropped).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { freehandFixture } from "./object-fixtures";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-deletes";

const mine = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const ids = (list: readonly WhiteboardObject[]) => list.map((o) => o.id).sort();
const remove = (...gone: string[]) =>
  act(() => useWorkspaceStore.getState().removeWhiteboardObjects(gone));

/** The real room for me, with `start` on the board. */
function mount(channel: FakeChannel, start: readonly WhiteboardObject[]) {
  wire.room = fakeRoom(channel, "me");
  act(() => useWorkspaceStore.setState({ whiteboardObjects: structuredClone(start.slice()) }));
  return renderHook(() => useCanvasRoom({ roomId: BOARD, boardId: BOARD }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", undefined);
  useWorkspaceStore.setState({
    whiteboardObjects: [],
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Lets `ms` go by, everything sent handed on as it goes. */
async function pass(channel: FakeChannel, ms: number) {
  for (let left = ms; left >= 0; left -= 50) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(50, left));
      channel.deliver();
    });
  }
}

describe("deleting many at once", () => {
  it("thirty drawings go from a teammate's board too, and stay gone", async () => {
    const strokes = Array.from({ length: 30 }, (_, i) =>
      freehandFixture({
        id: `d${i}`,
        boardId: BOARD,
        points: Array.from({ length: 540 }, (_, k) => 100 + k * 1.123456789012345),
        createdBy: "sam",
        updatedBy: "sam",
      })
    );
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", strokes);
    mount(channel, strokes);
    await pass(channel, 150);
    remove(...ids(strokes));
    await pass(channel, 150);
    expect(sam.objects).toEqual([]);
    sam.heartbeat();
    await pass(channel, 1_000);
    expect(mine()).toEqual([]);
  });
});
