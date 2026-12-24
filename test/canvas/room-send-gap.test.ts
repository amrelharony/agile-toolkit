/**
 * A change made here inside the room's 100 ms gap between patches, as a
 * teammate's patch lands, still goes out.
 *
 * The canvas room sends a local change at once, or at the end of a
 * 100 ms gap after the last patch it sent. A teammate's patch landing
 * meanwhile used to re-prime the sent-board baseline with the whole
 * board, the waiting change too, so that change was taken as sent and
 * reached peers only when a heartbeat's drift request brought it, up to
 * 10 s on. A private writer's reveal could miss its words that long,
 * when the reveal came just ahead of the room's answer to their join.
 * Now the baseline takes only what the teammate's patch changed here
 * (and what its removals cascaded to); the rest waits its turn.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { createDiffer, type WhiteboardPatch } from "@/lib/whiteboard/diff-sync";
import { onRemoteChange } from "@/lib/whiteboard/remote-changes";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { stickyFixture, votingFixture } from "./object-fixtures";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-send-gap";

const sticky = (id: string, extra: Partial<WhiteboardObject> = {}) =>
  stickyFixture({ id, boardId: BOARD, x: 0, y: 0, version: 1, ...extra } as Partial<
    Extract<WhiteboardObject, { type: "sticky" }>
  >) as WhiteboardObject;

const board = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const find = (id: string) => board().find((o) => o.id === id);

/** An edit made here: one version on. */
function edit(id: string, patch: Partial<WhiteboardObject>) {
  const o = find(id)!;
  act(() =>
    useWorkspaceStore
      .getState()
      .upsertWhiteboardObjects([{ ...o, ...patch, version: o.version + 1 } as WhiteboardObject])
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Differ.settle", () => {
  it("takes what an inbound merge changed as sent, and keeps a waiting local change to send", () => {
    const a1 = sticky("a");
    const b1 = sticky("b");
    const c1 = sticky("c");
    const differ = createDiffer([a1, b1, c1]);
    // Here: `a` changed, not sent yet. Then a teammate's patch moves `b`
    // and removes `c`.
    const a2 = { ...a1, x: 20, version: 2 };
    const before = [a2, b1, c1];
    const b2 = { ...b1, x: 50, version: 2 };
    const after = [a2, b2];
    differ.settle(before, after, [b2]);
    const out = differ.diff(after, "me");
    expect(out.empty).toBe(false);
    if (out.empty) return;
    expect(out.value.upserted.map((o) => o.id)).toEqual(["a"]);
    expect(out.value.removed).toEqual([]);
    // Sent: nothing left over.
    expect(differ.diff(after, "me").empty).toBe(true);
  });

  it("takes an object the merge added, and a cascade's change, as sent too", () => {
    const frame = sticky("f");
    const child = sticky("k", { frameId: "f" } as Partial<WhiteboardObject>);
    const differ = createDiffer([frame, child]);
    const before = [frame, child];
    // The teammate removes the frame (its child is cleared of it, one
    // version on, by the store's cascade) and adds `n`.
    const n = sticky("n");
    const after = [{ ...child, frameId: undefined, version: 2 } as WhiteboardObject, n];
    differ.settle(before, after, [n]);
    expect(differ.diff(after, "me").empty).toBe(true);
  });

  it("a cascade to an object with a change of mine still waiting sends both", () => {
    const frame = sticky("f");
    const child = sticky("k", { frameId: "f" } as Partial<WhiteboardObject>);
    const differ = createDiffer([frame, child]);
    // Here: the child moved, not sent yet. The teammate removes the frame.
    const moved = { ...child, x: 70, version: 2 } as WhiteboardObject;
    const cleared = { ...moved, frameId: undefined, version: 3 } as WhiteboardObject;
    differ.settle([frame, moved], [cleared], []);
    const out = differ.diff([cleared], "me");
    expect(out.empty).toBe(false);
    if (!out.empty) expect(out.value.upserted).toEqual([cleared]);
  });

  it("an open vote with my ballot still waiting, merged with a teammate's, goes again", () => {
    const v1 = votingFixture({ id: "v", boardId: BOARD, version: 1 }) as WhiteboardObject;
    const differ = createDiffer([v1]);
    const mine = { ...v1, votes: { me: "3" }, version: 2 } as WhiteboardObject;
    // Sam voted from v1 too: the merge keeps my slot and takes his.
    const merged = { ...v1, votes: { me: "3", sam: "5" }, version: 2 } as WhiteboardObject;
    differ.settle([mine], [merged], [merged]);
    const out = differ.diff([merged], "me");
    expect(out.empty).toBe(false);
    if (!out.empty) expect(out.value.upserted).toEqual([merged]);
  });

  it("a vote merged with nothing of mine waiting is taken as sent", () => {
    const v1 = votingFixture({ id: "v", boardId: BOARD, version: 1 }) as WhiteboardObject;
    const quiet = createDiffer([v1]);
    const theirs = { ...v1, votes: { sam: "5" }, version: 2 } as WhiteboardObject;
    expect(quiet.settle([v1], [theirs], [theirs])).toBe(false);
    expect(quiet.diff([theirs], "me").empty).toBe(true);
  });

  it("my reveal kept over a teammate's later ballot goes, one version past it, waiting or sent", () => {
    const v1 = votingFixture({ id: "v", boardId: BOARD, version: 1 }) as WhiteboardObject;
    const mine = { ...v1, votes: { me: "3" }, revealed: true, version: 2 } as WhiteboardObject;
    // Sam's v3 came in unrevealed: the merge kept my reveal, at v4 (mergeVoting).
    const kept = { ...mine, version: 4 } as WhiteboardObject;
    for (const sent of [v1, mine]) {
      const differ = createDiffer([sent]);
      expect(differ.settle([mine], [kept], [kept])).toBe(true);
      const out = differ.diff([kept], "me");
      expect(out.empty).toBe(false);
      if (!out.empty) expect(out.value.upserted).toEqual([kept]);
    }
  });

  it("a revealed vote merged with a teammate's revealed copy is taken as sent", () => {
    const v1 = votingFixture({ id: "v", boardId: BOARD, version: 1 }) as WhiteboardObject;
    const revealing = createDiffer([v1]);
    // My reveal still waiting; Sam revealed too, later: the tallies join.
    const mine = { ...v1, votes: { me: "3" }, revealed: true, version: 2 } as WhiteboardObject;
    const joined = {
      ...v1,
      votes: { me: "3", sam: "5" },
      revealed: true,
      version: 3,
      updatedBy: "sam",
    } as WhiteboardObject;
    expect(revealing.settle([mine], [joined], [joined])).toBe(false);
    expect(revealing.diff([joined], "me").empty).toBe(true);
  });

  it("the teammate's copy wins over a change of mine still waiting: nothing to send", () => {
    const a1 = sticky("a");
    const differ = createDiffer([a1]);
    const mine = { ...a1, x: 5, version: 2 };
    const theirs = { ...a1, x: 9, version: 4 };
    differ.settle([mine], [theirs], [theirs]);
    expect(differ.diff([theirs], "me").empty).toBe(true);
  });

  it("an object the merge kept as it was here keeps its waiting change", () => {
    const a1 = sticky("a");
    const differ = createDiffer([a1]);
    const a3 = { ...a1, x: 30, version: 3 };
    // The teammate's copy of `a` was older: the merge kept ours, unchanged.
    differ.settle([a3], [a3], []);
    const out = differ.diff([a3], "me");
    expect(out.empty).toBe(false);
    if (!out.empty) expect(out.value.upserted).toEqual([a3]);
  });
});

describe("the canvas room on a fake wire", () => {
  /** Lets `ms` pass, then hands over what was sent and lets the room merge it. */
  const wait = async (channel: FakeChannel, ms: number) => {
    await act(() => new Promise((r) => setTimeout(r, ms)));
    channel.deliver();
    await act(async () => {});
  };

  function mount(start: WhiteboardObject[]) {
    // The room's inbound merge in a microtask, not a frame.
    vi.stubGlobal("requestAnimationFrame", undefined);
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "me");
    act(() => useWorkspaceStore.setState({ whiteboardObjects: structuredClone(start) }));
    const sam = new Peer("sam", channel, "new", start);
    renderHook(() => useCanvasRoom({ roomId: BOARD, boardId: BOARD }));
    return { channel, sam };
  }

  const mine = (channel: FakeChannel) =>
    channel.patches.filter((p) => p.from === "me").map((p) => p.patch as WhiteboardPatch);

  it("a change made inside the gap still goes out when a teammate's patch lands first", async () => {
    const start = [sticky("a"), sticky("b")];
    const { channel, sam } = mount(start);
    await wait(channel, 150);
    // Sent at once: past the gap.
    edit("a", { x: 10 });
    expect(mine(channel)).toHaveLength(1);
    // Inside the gap: waits.
    edit("a", { x: 20 });
    expect(mine(channel)).toHaveLength(1);
    // Sam's patch lands before the gap is over.
    sam.update("b", { x: 99 });
    channel.deliver();
    await act(async () => {});
    expect(find("b")).toMatchObject({ x: 99 });
    // The gap ends: the waiting change goes, and Sam has it.
    await wait(channel, 150);
    expect(sam.find("a")).toMatchObject({ x: 20, version: 3 });
    // Sam's own change isn't sent back.
    const echoed = mine(channel).flatMap((p) => p.upserted.map((o) => o.id));
    expect(echoed).not.toContain("b");
  });

  it("a vote cast inside the gap reaches a teammate whose own vote landed first", async () => {
    const start = [sticky("a"), votingFixture({ id: "v", boardId: BOARD, version: 1 })];
    const { channel, sam } = mount(start as WhiteboardObject[]);
    await wait(channel, 150);
    edit("a", { x: 10 });
    // Inside the gap: my vote waits.
    edit("v", { votes: { me: "3" } } as Partial<WhiteboardObject>);
    // Sam voted from the same copy; his lands first.
    sam.update("v", { votes: { sam: "5" } } as Partial<WhiteboardObject>);
    channel.deliver();
    await act(async () => {});
    expect(find("v")).toMatchObject({ votes: { me: "3", sam: "5" } });
    await wait(channel, 150);
    expect(sam.find("v")).toMatchObject({ votes: { me: "3", sam: "5" } });
  });

  it("a Reveal made inside the gap reaches a teammate who voted twice meanwhile", async () => {
    const start = [sticky("a"), votingFixture({ id: "v", boardId: BOARD, version: 1 })];
    const { channel, sam } = mount(start as WhiteboardObject[]);
    const heard: string[] = [];
    const stop = onRemoteChange((c) => heard.push(...c.changes.map((x) => x.id)));
    await wait(channel, 150);
    edit("a", { x: 10 });
    // Inside the gap: my Reveal (v2) waits.
    edit("v", { revealed: true } as Partial<WhiteboardObject>);
    // Sam votes twice (v2, v3) before it reaches him; both land here first.
    sam.update("v", { votes: { sam: "5" } } as Partial<WhiteboardObject>);
    sam.update("v", { votes: { sam: "8" } } as Partial<WhiteboardObject>);
    channel.deliver();
    await act(async () => {});
    // My reveal stays, its tally frozen, one version past his.
    expect(find("v")).toMatchObject({ revealed: true, votes: {}, version: 4 });
    // His ballots changed nothing here: no teammate's change for my undo to keep.
    expect(heard).toEqual([]);
    stop();
    // The gap ends: it goes, and Sam takes it over his own.
    await wait(channel, 150);
    expect(sam.find("v")).toMatchObject({ revealed: true, version: 4 });
  });

  it("a Reveal a teammate dropped, his vote being newer, goes again past it", async () => {
    const start = [sticky("a"), votingFixture({ id: "v", boardId: BOARD, version: 1 })];
    const { channel, sam } = mount(start as WhiteboardObject[]);
    await wait(channel, 150);
    // Sam votes twice (v2, v3); my Reveal (v2) goes at once, before they land.
    sam.update("v", { votes: { sam: "5" } } as Partial<WhiteboardObject>);
    sam.update("v", { votes: { sam: "8" } } as Partial<WhiteboardObject>);
    edit("v", { revealed: true } as Partial<WhiteboardObject>);
    expect(mine(channel)).toHaveLength(1);
    channel.deliver();
    await act(async () => {});
    // He kept his copy, mine is older; here his merged into my reveal.
    expect(sam.find("v")).toMatchObject({ revealed: false, version: 3 });
    expect(find("v")).toMatchObject({ revealed: true, version: 4 });
    // No change of mine waits to carry it, and no heartbeat comes: the room sends it.
    await wait(channel, 150);
    expect(mine(channel)).toHaveLength(2);
    expect(sam.find("v")).toMatchObject({ revealed: true, version: 4 });
  });

  it("a Reveal goes again past a teammate's newer vote with his stamp on it, stamp and all", async () => {
    const start = [sticky("a"), votingFixture({ id: "v", boardId: BOARD, version: 1 })];
    const { channel, sam } = mount(start as WhiteboardObject[]);
    const heard: string[] = [];
    const stop = onRemoteChange((c) => heard.push(...c.changes.map((x) => x.id)));
    await wait(channel, 150);
    // Sam votes (v2) and stamps the vote (v3); my Reveal (v2) goes at once.
    const stamps = { sam: { e: ["🎉"], at: 1 } };
    sam.update("v", { votes: { sam: "5" } } as Partial<WhiteboardObject>);
    sam.update("v", { stamps } as Partial<WhiteboardObject>);
    edit("v", { revealed: true } as Partial<WhiteboardObject>);
    channel.deliver();
    await act(async () => {});
    // His stamp is on it here, and my undo of the Reveal isn't held back for it.
    expect(find("v")).toMatchObject({ revealed: true, votes: {}, stamps, version: 4 });
    expect(heard).toEqual([]);
    stop();
    await wait(channel, 150);
    expect(mine(channel)).toHaveLength(2);
    expect(sam.find("v")).toMatchObject({ revealed: true, stamps, version: 4 });
  });

  it("a Reveal kept as my words on a note are too: both go, with no heartbeat", async () => {
    const start = [
      sticky("n", { text: "Old words" } as Partial<WhiteboardObject>),
      votingFixture({ id: "v", boardId: BOARD, version: 1 }),
    ];
    const { channel, sam } = mount(start as WhiteboardObject[]);
    await wait(channel, 150);
    // Sam moves the note twice and votes twice while my words and my Reveal are on their way.
    sam.update("n", { x: 10 });
    sam.update("n", { x: 20 });
    sam.update("v", { votes: { sam: "5" } } as Partial<WhiteboardObject>);
    sam.update("v", { votes: { sam: "8" } } as Partial<WhiteboardObject>);
    edit("n", { text: "New words" } as Partial<WhiteboardObject>);
    edit("v", { revealed: true } as Partial<WhiteboardObject>);
    await wait(channel, 150);
    await wait(channel, 150);
    for (const at of [find, (id: string) => sam.find(id)]) {
      expect(at("n")).toMatchObject({ text: "New words", x: 20 });
      expect(at("v")).toMatchObject({ revealed: true });
    }
    expect(sam.find("v")?.version).toBe(find("v")?.version);
  });

  it("a teammate's patch landing with nothing waiting here is never sent back", async () => {
    const start = [sticky("a"), sticky("b")];
    const { channel, sam } = mount(start);
    await wait(channel, 150);
    sam.update("b", { x: 42 });
    sam.remove("a");
    await wait(channel, 150);
    expect(find("b")).toMatchObject({ x: 42 });
    expect(find("a")).toBeUndefined();
    await wait(channel, 150);
    expect(mine(channel)).toEqual([]);
  });
});
