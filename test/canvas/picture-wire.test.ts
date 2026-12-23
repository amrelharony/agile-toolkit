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
import { imageFixture, stickyFixture } from "./object-fixtures";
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
const size = (o: unknown) => JSON.stringify(o).length;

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
