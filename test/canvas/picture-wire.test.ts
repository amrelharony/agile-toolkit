/**
 * Photos in a live room. A message over the room's limit is dropped, so a
 * board's pictures go one to a message, after its notes; and moving one
 * sends where it is, not the photo again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  WIRE_CHARS,
  partMoved,
  srcKey,
  wireRuns,
  withPictures,
} from "@/lib/whiteboard/picture-wire";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { freehandFixture, imageFixture, stickyFixture } from "./object-fixtures";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-pictures";
/** A photo as the board keeps it, about 200,000 characters. */
const photo = (id: string, fill = "A", extra: Record<string, unknown> = {}) =>
  imageFixture({
    id,
    boardId: BOARD,
    version: 1,
    src: `data:image/webp;base64,${fill.repeat(200_000)}`,
    ...extra,
  });
const note = (id: string) => stickyFixture({ id, boardId: BOARD, version: 1 });
/** A long pen stroke as the board keeps it, about 22,000 characters. */
const stroke = (id: string) => freehandFixture({ id, boardId: BOARD, points: longLine });
const longLine = Array.from({ length: 1_200 }, (_, i) => 100 + i * 1.123456789012345);
const size = (o: unknown) => JSON.stringify(o).length;
const bytes = (o: unknown) => new TextEncoder().encode(JSON.stringify(o)).length;
/** Supabase's limit: a message over it is dropped without a word. */
const ROOM_LIMIT = 256 * 1024;

describe("wireRuns", () => {
  it("sends the notes first, then a picture to a message, each under the limit", () => {
    const runs = wireRuns([photo("p1"), note("n1"), photo("p2"), note("n2")], 500);
    expect(runs.map((r) => r.objects.map((o) => o.id))).toEqual([["n1", "n2"], ["p1"], ["p2"]]);
    for (const r of runs) expect(size(r.objects)).toBeLessThan(WIRE_CHARS);
  });

  it("splits words too: a big board, and one that isn't in Latin letters", () => {
    const long = Array.from({ length: 200 }, (_, i) =>
      stickyFixture({ id: `n${i}`, boardId: BOARD, content: "فكرة ".repeat(200) })
    );
    const runs = wireRuns(long, 500);
    expect(runs.length).toBeGreaterThan(1);
    expect(runs.flatMap((r) => r.objects)).toHaveLength(200);
    for (const r of runs) {
      expect(new TextEncoder().encode(JSON.stringify(r.objects)).length).toBeLessThan(256_000);
    }
  });

  it("splits a few heavy drawings as it does a big board, and keeps a few notes together", () => {
    const strokes = Array.from({ length: 14 }, (_, i) => stroke(`d${i}`));
    const runs = wireRuns(strokes, 500);
    expect(runs.flatMap((r) => r.objects.map((o) => o.id))).toEqual(strokes.map((o) => o.id));
    for (const r of runs) expect(bytes(r.objects)).toBeLessThan(WIRE_CHARS);
    expect(wireRuns([note("a"), note("b"), stroke("d")], 500)).toHaveLength(1);
  });

  it("an empty board is still one message", () => {
    expect(wireRuns([], 500)).toEqual([{ objects: [], pictures: false }]);
  });
});

describe("a picture that moved", () => {
  it("goes without itself, and gets it back from the copy that's there", () => {
    const was = photo("p");
    const is = photo("p", "A", { x: 90, version: 2 });
    const { whole, moved } = partMoved([is, note("n")], [was]);
    expect(whole.map((o) => o.id)).toEqual(["n"]);
    expect(size(moved)).toBeLessThan(1_000);
    expect(withPictures(moved, () => was.src)).toEqual([is]);
  });

  it("goes whole when the picture is new or another one", () => {
    expect(partMoved([photo("p")], []).moved).toEqual([]);
    expect(partMoved([photo("p", "B")], [photo("p")]).moved).toEqual([]);
  });

  it("is left for the heartbeat where the picture is missing or another", () => {
    const { moved } = partMoved([photo("p", "A", { version: 2 })], [photo("p")]);
    expect(withPictures(moved, () => undefined)).toEqual([]);
    expect(withPictures(moved, () => photo("p", "B").src)).toEqual([]);
    expect(srcKey("abc")).not.toBe(srcKey("abd"));
  });
});

describe("the canvas room", () => {
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    useWorkspaceStore.setState({
      whiteboardObjects: [],
      whiteboards: [{ id: BOARD, name: "Trip", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const wait = async (channel: FakeChannel, ms: number) => {
    await act(() => new Promise((r) => setTimeout(r, ms)));
    channel.deliver();
    await act(async () => {});
  };
  const find = (id: string) =>
    useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === id);
  const upsert = (list: WhiteboardObject[]) =>
    act(() => useWorkspaceStore.getState().upsertWhiteboardObjects(list));
  function mount(start: WhiteboardObject[]) {
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "me");
    act(() => useWorkspaceStore.setState({ whiteboardObjects: structuredClone(start) }));
    const sam = new Peer("sam", channel, "new", start);
    renderHook(() => useCanvasRoom({ roomId: BOARD, boardId: BOARD }));
    const mine = () => channel.patches.filter((p) => p.from === "me").map((p) => p.patch);
    return { channel, sam, mine };
  }

  it("sends photos added together in a message each", async () => {
    const { channel, sam, mine } = mount([]);
    await wait(channel, 120);
    upsert([photo("p1"), photo("p2"), photo("p3")]);
    await wait(channel, 0);
    expect(mine()).toHaveLength(3);
    for (const p of mine()) expect(size(p)).toBeLessThan(WIRE_CHARS);
    expect(sam.objects.map((o) => o.id)).toEqual(["p1", "p2", "p3"]);
  });

  it("sends a photo's move as its place, and takes a teammate's", async () => {
    const { channel, sam, mine } = mount([photo("p")]);
    await wait(channel, 120);
    upsert([photo("p", "A", { x: 40, version: 2, updatedAt: new Date().toISOString() })]);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ upserted: [], moved: [{ id: "p", x: 40, version: 2 }] });
    expect(size(mine()[0])).toBeLessThan(1_000);
    await wait(channel, 0);
    expect(sam.find("p")).toMatchObject({ x: 40, src: photo("p").src });

    const { src, ...rest } = photo("p", "A", { x: 70, version: 3 });
    channel.send("sam", "whiteboard:patch", {
      upserted: [],
      removed: [],
      moved: [{ ...rest, srcKey: srcKey(src) }],
      by: "sam",
      at: new Date().toISOString(),
    });
    await wait(channel, 0);
    expect(find("p")).toMatchObject({ x: 70, version: 3, src });
  });

  it("sends a deleted photo's last copy without the photo", async () => {
    const { channel, sam, mine } = mount([photo("p")]);
    await wait(channel, 120);
    act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["p"]));
    await wait(channel, 0);
    expect(size(mine())).toBeLessThan(2_000);
    expect(sam.objects).toEqual([]);
  });

  it("a guest who joins a board of a few long drawings gets them all", async () => {
    const strokes = Array.from({ length: 14 }, (_, i) => stroke(`d${i}`));
    const { channel } = mount(strokes);
    const got: string[] = [];
    channel.subscribe("guest", "whiteboard:patch", (raw) => {
      if (bytes(raw) > ROOM_LIMIT) return;
      got.push(...(raw as { upserted: WhiteboardObject[] }).upserted.map((o) => o.id));
    });
    channel.send("guest", "whiteboard:request", { ids: [], by: "guest", all: true });
    channel.deliver();
    await wait(channel, 350);
    expect(got).toEqual(strokes.map((o) => o.id));
  });

  it("strokes moved together all arrive", async () => {
    const strokes = Array.from({ length: 14 }, (_, i) => stroke(`d${i}`));
    const { channel, sam, mine } = mount(strokes);
    await wait(channel, 120);
    upsert(strokes.map((o) => ({ ...o, x: o.x + 40, version: 2 }) as WhiteboardObject));
    for (const p of mine()) expect(bytes(p)).toBeLessThan(ROOM_LIMIT);
    await wait(channel, 0);
    expect(sam.objects.map((o) => o.version)).toEqual(strokes.map(() => 2));
  });

  it("a drag that takes two messages sends half as often", () => {
    vi.useFakeTimers();
    try {
      const strokes = Array.from({ length: 14 }, (_, i) => stroke(`d${i}`));
      const { mine } = mount(strokes);
      const drag = (version: number) =>
        upsert(strokes.map((o) => ({ ...o, x: version, version }) as WhiteboardObject));
      const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
      pass(120);
      drag(2);
      expect(mine()).toHaveLength(2);
      drag(3);
      pass(150);
      expect(mine()).toHaveLength(2);
      pass(60);
      expect(mine()).toHaveLength(4);
      expect(mine()[3].upserted[0].version).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers a joining guest with the notes at once and every photo after", async () => {
    const { channel } = mount([photo("p1"), note("n"), photo("p2")]);
    const got: string[][] = [];
    channel.subscribe("guest", "whiteboard:patch", (raw) => {
      const patch = raw as { by: string; upserted: WhiteboardObject[] };
      if (patch.by === "me") got.push(patch.upserted.map((o) => o.id));
    });
    channel.send("guest", "whiteboard:request", { ids: ["n", "p1", "p2"], by: "guest" });
    channel.deliver();
    expect(got).toEqual([["n"]]);
    await wait(channel, 160);
    expect(got).toEqual([["n"], ["p1"], ["p2"]]);
  });
});
