/**
 * What was deleted on a shared board stays deleted for everyone: a big
 * removal reaches the others (a message over the room's limit is dropped),
 * and a teammate who was away when it happened is told, instead of
 * bringing the objects back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { LAST_RESTORE_KEY } from "@/lib/data/backup-meta";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { WhiteboardPatch } from "@/lib/whiteboard/diff-sync";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import {
  cardFixture,
  embedFixture,
  frameFixture,
  freehandFixture,
  kanbanFixture,
  stickyFixture,
  votingFixture,
} from "./object-fixtures";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-deletes";

const mine = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const ids = (list: readonly WhiteboardObject[]) => list.map((o) => o.id).sort();
const remove = (...gone: string[]) =>
  act(() => useWorkspaceStore.getState().removeWhiteboardObjects(gone));

const note = (id: string, extra: Partial<WhiteboardObject> = {}) =>
  stickyFixture({ id, boardId: BOARD, version: 1, ...extra } as Partial<
    Extract<WhiteboardObject, { type: "sticky" }>
  >);
const upsert = (o: WhiteboardObject) =>
  act(() => useWorkspaceStore.getState().upsertWhiteboardObjects([o]));

/** The real room for me, with `start` on the board. */
function mount(
  channel: FakeChannel,
  start: readonly WhiteboardObject[],
  opts: { readOnly?: boolean; join?: boolean } = {}
) {
  wire.room = fakeRoom(channel, "me");
  act(() => useWorkspaceStore.setState({ whiteboardObjects: structuredClone(start.slice()) }));
  return renderHook(() => useCanvasRoom({ roomId: BOARD, boardId: BOARD, ...opts }));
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

describe("a teammate away while something was deleted", () => {
  const board = [note("gone1"), note("gone2"), note("keep")];

  it.each(["new", "old"] as const)(
    "is told when back, on a %s build, and brings nothing back",
    async (rules) => {
      const channel = new FakeChannel();
      const sam = new Peer("sam", channel, rules, board);
      mount(channel, board);
      await pass(channel, 150);
      channel.away.add("sam");
      remove("gone1", "gone2");
      await pass(channel, 5_000);
      channel.away.clear();
      expect(ids(sam.objects)).toEqual(["gone1", "gone2", "keep"]);
      sam.heartbeat();
      await pass(channel, 1_000);
      expect(ids(mine())).toEqual(["keep"]);
      expect(ids(sam.objects)).toEqual(["keep"]);
      // And it stays that way.
      sam.heartbeat();
      await pass(channel, 11_000);
      expect(ids(mine())).toEqual(["keep"]);
      expect(ids(sam.objects)).toEqual(["keep"]);
    }
  );

  it("the same when I was the one away", async () => {
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("me");
    sam.remove("gone1");
    await pass(channel, 5_000);
    expect(ids(mine())).toContain("gone1");
    channel.away.clear();
    await pass(channel, 11_000);
    expect(ids(mine())).toEqual(["gone2", "keep"]);
    expect(ids(sam.objects)).toEqual(["gone2", "keep"]);
  });

  it("one who heard of it from someone else's removal says so too", async () => {
    const channel = new FakeChannel();
    const ana = new Peer("ana", channel, "new", board);
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("sam");
    ana.remove("gone1");
    await pass(channel, 150);
    // Ana leaves for good: only I know of it now.
    channel.away.add("ana");
    channel.away.delete("sam");
    sam.heartbeat();
    await pass(channel, 1_000);
    expect(ids(mine())).toEqual(["gone2", "keep"]);
    expect(ids(sam.objects)).toEqual(["gone2", "keep"]);
  });

  it("a viewer, who sends no heartbeat, is told as it joins again", async () => {
    const channel = new FakeChannel();
    const viewer = new Peer("viewer", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("viewer");
    remove("gone1");
    await pass(channel, 150);
    channel.away.clear();
    channel.send("viewer", "whiteboard:request", { ids: [], by: "viewer", all: true });
    await pass(channel, 1_000);
    expect(ids(viewer.objects)).toEqual(["gone2", "keep"]);
  });

  it("what they changed meanwhile comes back, their words in it", async () => {
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("sam");
    remove("gone1", "gone2");
    await pass(channel, 150);
    sam.update("gone1", { content: "Sam's words" } as Partial<WhiteboardObject>);
    channel.away.clear();
    sam.heartbeat();
    await pass(channel, 1_000);
    expect(ids(mine())).toEqual(["gone1", "keep"]);
    expect(mine().find((o) => o.id === "gone1")).toMatchObject({ content: "Sam's words" });
    expect(ids(sam.objects)).toEqual(["gone1", "keep"]);
  });
});

describe("a teammate back from being away joins the room again", () => {
  // As a guest's page does the moment it connects: the whole board, asked for.
  const joinAgain = (channel: FakeChannel, id: string) =>
    channel.send(id, "whiteboard:request", { ids: [], by: id, all: true });

  it("keeps what they wrote in my note meanwhile, and so does everyone", async () => {
    const board = ["gone", "edited", "keep"].map((id) =>
      note(id, { createdBy: "me", updatedBy: "me" })
    );
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("sam");
    remove("gone", "edited");
    await pass(channel, 150);
    sam.update("edited", { content: "Sam's words" } as Partial<WhiteboardObject>);
    channel.away.clear();
    joinAgain(channel, "sam");
    await pass(channel, 1_000);
    expect(sam.find("edited")).toMatchObject({ content: "Sam's words" });
    sam.heartbeat();
    await pass(channel, 11_000);
    for (const list of [mine(), sam.objects]) {
      expect(ids(list)).toEqual(["edited", "keep"]);
      expect(list.find((o) => o.id === "edited")).toMatchObject({ content: "Sam's words" });
    }
  });

  it("and takes nothing from a third who brought it back while I was away", async () => {
    const board = [note("a", { createdBy: "me", updatedBy: "me" }), note("keep")];
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    remove("a");
    await pass(channel, 150);
    channel.away.add("me");
    sam.edit((list) => [...list, { ...board[0], version: 2, updatedAt: new Date().toISOString() }]);
    channel.deliver();
    channel.away.clear();
    // I answer the guest before I hear of it.
    joinAgain(channel, "guest");
    await pass(channel, 1_000);
    expect(ids(sam.objects)).toEqual(["a", "keep"]);
  });

  it("a note they wrote with a clock running ahead still stays deleted", async () => {
    const ahead = new Date(Date.now() + 3 * 60_000).toISOString();
    const board = [note("gone", { createdBy: "sam", updatedAt: ahead }), note("keep")];
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("sam");
    remove("gone");
    await pass(channel, 150);
    channel.away.clear();
    sam.heartbeat();
    await pass(channel, 1_000);
    expect(ids(mine())).toEqual(["keep"]);
    expect(ids(sam.objects)).toEqual(["keep"]);
  });

  it("a guest who comes after a deletion isn't sent the words that were deleted", async () => {
    const tag = ["secret"];
    const board = [
      note("s", { content: "secret", tags: tag, createdByName: "secret" }),
      cardFixture({ id: "c", boardId: BOARD, title: "secret", assignee: "secret" }),
      frameFixture({ id: "f", boardId: BOARD, label: "secret" }),
      votingFixture({ id: "v", boardId: BOARD, question: "secret", options: ["secret"] }),
      kanbanFixture({ id: "k", boardId: BOARD, label: "secret", columnLabels: ["secret"] }),
      embedFixture({ id: "e", boardId: BOARD, src: "https://example.com/secret" }),
      note("keep"),
    ];
    const channel = new FakeChannel();
    mount(channel, board);
    await pass(channel, 150);
    remove("s", "c", "f", "v", "k", "e");
    await pass(channel, 150);
    const before = channel.patches.length;
    joinAgain(channel, "guest");
    await pass(channel, 1_000);
    const sent = channel.patches.slice(before);
    expect(sent.flatMap((p) => p.patch.removed).sort()).toEqual(["c", "e", "f", "k", "s", "v"]);
    expect(JSON.stringify(sent)).not.toContain("secret");
    expect(sent.every((p) => p.patch.upserted.every(isValidObject))).toBe(true);
  });
});

describe("deleted, then back on the board", () => {
  const board = [note("a", { version: 4 }), note("keep")];

  it("by an Undo, one version on, it is back for everyone", async () => {
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    remove("a");
    await pass(channel, 150);
    expect(ids(sam.objects)).toEqual(["keep"]);
    upsert({ ...board[0], version: 5, updatedAt: new Date().toISOString() });
    await pass(channel, 11_000);
    expect(ids(sam.objects)).toEqual(["a", "keep"]);
    expect(ids(mine())).toEqual(["a", "keep"]);
  });

  it("made again from version 1 (a live board's card), it goes on from where it was", async () => {
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    const away = new Peer("ana", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    channel.away.add("ana");
    remove("a");
    await pass(channel, 150);
    const again = { ...board[0], version: 1, content: "Again" } as WhiteboardObject;
    upsert({ ...again, updatedAt: "2020-01-01T00:00:00.000Z" });
    await pass(channel, 300);
    expect(sam.find("a")).toMatchObject({ content: "Again", version: 5 });
    // The old copy of someone who missed all of it doesn't win over it.
    channel.away.clear();
    away.heartbeat();
    await pass(channel, 11_000);
    for (const o of [sam.find("a"), away.find("a"), mine().find((x) => x.id === "a")]) {
      expect(o).toMatchObject({ content: "Again", version: 5 });
    }
  });

  it("made again by an old build from version 1, it is taken, not removed again", async () => {
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "old", board);
    mount(channel, board);
    await pass(channel, 150);
    remove("a");
    await pass(channel, 150);
    const at = new Date(Date.now() + 1_000).toISOString();
    sam.edit((list) => [...list, note("a", { version: 1, updatedAt: at })]);
    await pass(channel, 150);
    sam.heartbeat();
    await pass(channel, 11_000);
    expect(ids(mine())).toEqual(["a", "keep"]);
    expect(ids(sam.objects)).toEqual(["a", "keep"]);
  });
});

describe("deleted, then put back by a backup restored here", () => {
  const board = [
    note("a", { version: 2, updatedAt: "2026-12-01T08:00:00.000Z" }),
    note("keep", { updatedAt: "2026-12-01T08:00:00.000Z" }),
  ];
  /** The page reloaded after the restore, on `board`, sam's page open since the deletion. */
  async function restore(opts: { join?: boolean } = {}) {
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    sam.remove("a");
    channel.deliver();
    await vi.advanceTimersByTimeAsync(60_000);
    localStorage.setItem(LAST_RESTORE_KEY, new Date().toISOString());
    mount(channel, board, opts);
    await pass(channel, 25_000);
    return { channel, sam };
  }
  afterEach(() => localStorage.removeItem(LAST_RESTORE_KEY));

  it("a teammate whose page remembers the deletion gets it back too", async () => {
    const { channel, sam } = await restore();
    expect(ids(mine())).toEqual(["a", "keep"]);
    expect(ids(sam.objects)).toEqual(["a", "keep"]);
    // And that is the end of it.
    const sent = channel.patches.length;
    await pass(channel, 25_000);
    expect(channel.patches.length).toBe(sent);
    // Deleted after the restore, it goes, and stays gone.
    sam.remove("a");
    await pass(channel, 25_000);
    expect(ids(mine())).toEqual(["keep"]);
    expect(ids(sam.objects)).toEqual(["keep"]);
  });

  it("a guest's own restore brings nothing back on a board of somebody else's", async () => {
    const { sam } = await restore({ join: true });
    expect(ids(mine())).toEqual(["keep"]);
    expect(ids(sam.objects)).toEqual(["keep"]);
  });
});

describe("with my tab in the background, where no frame runs", () => {
  it("whoever asks gets the board as it is now, not as it was when I looked away", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const board = [note("gone"), note("moved"), note("keep")];
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    sam.remove("gone");
    sam.update("moved", { x: 700 });
    channel.deliver();
    // Sam has left; a guest opens the invite, and only I can answer.
    channel.away.add("sam");
    const got = new Map<string, WhiteboardObject>();
    channel.subscribe("guest", "whiteboard:patch", (raw) => {
      const { upserted, removed } = raw as WhiteboardPatch;
      for (const o of upserted) if (!removed.includes(o.id)) got.set(o.id, o);
    });
    channel.send("guest", "whiteboard:request", { ids: [], by: "guest", all: true });
    await pass(channel, 400);
    expect(Array.from(got.keys()).sort()).toEqual(["keep", "moved"]);
    expect(got.get("moved")).toMatchObject({ x: 700, version: 2 });
  });

  it("and so does one who asks for an object by its id", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const board = [note("moved")];
    const channel = new FakeChannel();
    const sam = new Peer("sam", channel, "new", board);
    mount(channel, board);
    await pass(channel, 150);
    sam.update("moved", { x: 700 });
    channel.deliver();
    channel.away.add("sam");
    const guest = new Peer("guest", channel, "new", []);
    channel.send("guest", "whiteboard:request", { ids: ["moved"], by: "guest" });
    await pass(channel, 0);
    expect(guest.find("moved")).toMatchObject({ x: 700, version: 2 });
  });
});
