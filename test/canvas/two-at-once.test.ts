/**
 * Two people on one object at the same moment: every screen ends with the
 * same board, and with what each of them did.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { mergeInbound } from "@/lib/whiteboard/diff-sync";
import { RECENT_EDIT_MS, createRecentEdits } from "@/lib/whiteboard/recent-edits";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { imageFixture, stickyFixture, timerFixture } from "./object-fixtures";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-two";
const note = (extra: Record<string, unknown> = {}) =>
  stickyFixture({ id: "n", boardId: BOARD, x: 0, y: 0, version: 1, content: "", ...extra });

const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
function edit(id: string, patch: Partial<WhiteboardObject>) {
  const o = find(id)!;
  act(() =>
    useWorkspaceStore.getState().upsertWhiteboardObjects([
      {
        ...o,
        ...patch,
        version: o.version + 1,
        updatedAt: new Date().toISOString(),
      } as WhiteboardObject,
    ])
  );
}

beforeEach(() => {
  useWorkspaceStore.setState({
    whiteboardObjects: [],
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("mergeInbound", () => {
  it("saves the later of two edits made from the same copy", () => {
    const mine = note({ x: 10, version: 2, updatedAt: "2026-12-23T10:00:00.000Z" });
    const theirs = note({ x: 90, version: 2, updatedAt: "2026-12-23T10:00:01.000Z" });
    const patch = (o: WhiteboardObject, by: string) => ({ upserted: [o], removed: [], by, at: "" });
    expect(mergeInbound([mine], [patch(theirs, "sam")]).upserted).toMatchObject([{ x: 90 }]);
    // Sam's screen keeps his, so both show the same.
    expect(mergeInbound([theirs], [patch(mine, "me")]).upserted).toEqual([]);
  });
});

describe("the canvas room", () => {
  const wait = async (channel: FakeChannel, ms: number) => {
    await act(() => new Promise((r) => setTimeout(r, ms)));
    channel.deliver();
    await act(async () => {});
  };
  function mount(start: WhiteboardObject[]) {
    vi.stubGlobal("requestAnimationFrame", undefined);
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "me");
    act(() => useWorkspaceStore.setState({ whiteboardObjects: structuredClone(start) }));
    const sam = new Peer("sam", channel, "new", start);
    renderHook(() => useCanvasRoom({ roomId: BOARD, boardId: BOARD }));
    return { channel, sam };
  }

  it("keeps the words I wrote while a teammate drags the note", async () => {
    const { channel, sam } = mount([note()]);
    await wait(channel, 150);
    // Sam is three frames into a drag when my words go out.
    edit("n", { content: "Ship weekly" } as Partial<WhiteboardObject>);
    sam.update("n", { x: 10 });
    sam.update("n", { x: 20 });
    sam.update("n", { x: 30 });
    await wait(channel, 0);
    await wait(channel, 150);
    expect(find("n")).toMatchObject({ content: "Ship weekly", x: 30 });
    expect(sam.find("n")).toMatchObject({ content: "Ship weekly", x: 30 });
  });

  it("keeps a move of mine that was still waiting to go", async () => {
    const { channel, sam } = mount([note()]);
    await wait(channel, 150);
    edit("n", { x: 5 });
    // Inside the gap after that one: not sent yet.
    edit("n", { x: 40 });
    sam.update("n", { color: "#a5f3fc" } as Partial<WhiteboardObject>);
    sam.update("n", { color: "#fca5a5" } as Partial<WhiteboardObject>);
    sam.update("n", { color: "#bef264" } as Partial<WhiteboardObject>);
    channel.deliver();
    await wait(channel, 150);
    await wait(channel, 150);
    expect(find("n")).toMatchObject({ x: 40, color: "#bef264" });
    expect(sam.find("n")).toMatchObject({ x: 40, color: "#bef264" });
  });

  it("takes a teammate's change to the same thing as it is", async () => {
    const { channel, sam } = mount([note()]);
    await wait(channel, 150);
    edit("n", { x: 40 });
    sam.update("n", { x: 70 });
    sam.update("n", { x: 80 });
    channel.deliver();
    await wait(channel, 150);
    expect(find("n")).toMatchObject({ x: 80 });
    expect(sam.find("n")).toMatchObject({ x: 80 });
  });
});

describe("recent edits", () => {
  it("are news for a moment only", () => {
    const recent = createRecentEdits();
    const before = note();
    const after = note({ content: "Mine", version: 2 });
    recent.note(before, after, 1_000);
    const theirs = note({ x: 50, version: 5 });
    expect(recent.keep(theirs, after, 1_000 + RECENT_EDIT_MS)).toMatchObject({
      content: "Mine",
      x: 50,
      version: 5,
    });
    expect(recent.keep(theirs, after, 1_001 + RECENT_EDIT_MS)).toBeNull();
  });

  it("know an old value that comes back with its fields in another order", () => {
    const recent = createRecentEdits();
    const crop = { x: 0.1, y: 0.1, w: 0.5, h: 0.5, r: 1.5 };
    const picture = imageFixture({ id: "i", boardId: BOARD, version: 1, crop });
    const mine = { ...picture, crop: { ...crop, w: 0.8 }, version: 2 };
    recent.note(picture, mine, 0);
    // A teammate whose copy came from the account (jsonb: h, r, w, x, y) drags the picture.
    const theirCrop = { h: 0.5, r: 1.5, w: 0.5, x: 0.1, y: 0.1 };
    const theirs = { ...picture, crop: theirCrop, x: 50, version: 5 };
    expect(recent.keep(theirs, mine, 1)).toMatchObject({ crop: mine.crop, x: 50 });
  });

  it("leave a timer's clock to whoever set it last", () => {
    const recent = createRecentEdits();
    const before = timerFixture({ id: "t", boardId: BOARD, version: 1 });
    const after = { ...before, label: "Mine", version: 2 };
    recent.note(before, after, 0);
    expect(recent.keep({ ...before, version: 5 }, after, 1)).toBeNull();
  });
});
