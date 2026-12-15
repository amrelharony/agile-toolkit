/**
 * diff-sync removal authority: the creator must be able to delete an object
 * even after a DIFFERENT peer was the last to edit it.
 *
 * applyPatch records `createdBy` (anchored to the carrier `patch.by`, like
 * `updatedBy`) on the local copy. Without it, a received object carried
 * `updatedBy = <last editor>` and `createdBy = undefined`, so the creator's
 * removal patch was dropped by the ownership check and the object resurrected.
 *
 * The security guarantee is unchanged: a peer who is neither the recorded
 * creator nor the last writer still cannot remove an object.
 */

import { describe, it, expect } from "vitest";
import {
  MAX_PATCH_ITEMS,
  REMOVAL_CHUNK,
  applyPatch,
  createDiffer,
  outgoingPatches,
  type WhiteboardPatch,
} from "@/lib/whiteboard/diff-sync";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { oldApplyPatch } from "./old-diff-sync";
import { FakeChannel, Peer } from "./room-harness";

const sticky = (
  id: string,
  version: number,
  extra: Partial<WhiteboardObject> = {}
): WhiteboardObject =>
  ({
    id,
    boardId: "b1",
    type: "sticky",
    x: 0,
    y: 0,
    w: 10,
    h: 10,
    z: 1,
    version,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    content: "",
    color: "#fff",
    ...extra,
  }) as WhiteboardObject;

const patch = (over: Partial<WhiteboardPatch>): WhiteboardPatch => ({
  upserted: [],
  removed: [],
  by: "X",
  at: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("applyPatch — createdBy stamping", () => {
  it("stamps createdBy from the carrier on first sight when the object lacks it", () => {
    const merged = applyPatch([], patch({ upserted: [sticky("o1", 1)], by: "A" }));
    expect(merged[0].createdBy).toBe("A");
    expect(merged[0].updatedBy).toBe("A");
  });

  it("preserves a createdBy the broadcast object already carries", () => {
    const merged = applyPatch(
      [],
      patch({ upserted: [sticky("o1", 1, { createdBy: "A" })], by: "B" })
    );
    // The drift-recovery answerer (B) is not the creator (A) — keep A.
    expect(merged[0].createdBy).toBe("A");
    expect(merged[0].updatedBy).toBe("B");
  });

  it("never lets a later writer reassign createdBy", () => {
    const local = [sticky("o1", 1, { createdBy: "A", updatedBy: "A" })];
    // C edits to v2 and (maliciously or not) claims createdBy: "C".
    const merged = applyPatch(
      local,
      patch({ upserted: [sticky("o1", 2, { createdBy: "C" })], by: "C" })
    );
    expect(merged[0].createdBy).toBe("A"); // original creator preserved
    expect(merged[0].updatedBy).toBe("C");
  });
});

describe("applyPatch — removal authority (resurrect fix)", () => {
  it("honors the creator's delete even after a different peer last edited it", () => {
    // A creates o1 → receiver records createdBy=A, updatedBy=A.
    let local = applyPatch([], patch({ upserted: [sticky("o1", 1)], by: "A" }));
    expect(local[0].createdBy).toBe("A");

    // C edits o1 (carrying the createdBy=A it learned) → updatedBy becomes C.
    local = applyPatch(local, patch({ upserted: [sticky("o1", 2, { createdBy: "A" })], by: "C" }));
    expect(local[0].updatedBy).toBe("C");
    expect(local[0].createdBy).toBe("A");

    // A deletes o1. Creator match on createdBy → removed (previously dropped).
    local = applyPatch(local, patch({ removed: ["o1"], by: "A" }));
    expect(local.find((o) => o.id === "o1")).toBeUndefined();
  });

  it("still rejects a removal from a peer who is neither creator nor last writer", () => {
    const local = [sticky("o1", 1, { createdBy: "A", updatedBy: "A" })];
    const merged = applyPatch(local, patch({ removed: ["o1"], by: "H" }));
    // The hostile peer H owns nothing here → object survives.
    expect(merged.find((o) => o.id === "o1")).toBeDefined();
  });

  it("honors the last writer's delete (updatedBy match)", () => {
    const local = [sticky("o1", 1, { createdBy: "A", updatedBy: "B" })];
    const merged = applyPatch(local, patch({ removed: ["o1"], by: "B" }));
    expect(merged.find((o) => o.id === "o1")).toBeUndefined();
  });
});

// Canvas round 2, PR 11: a removal goes with its tombstone (the object's
// last copy one version on) in the same patch. Every receiver, an old
// client too, takes the copy first, recording the sender as its last
// writer, and then the removal: a teammate's delete sticks.
describe("deletes that stick", () => {
  it("the differ hands back the baseline's copy of each removed object", () => {
    const differ = createDiffer([sticky("a", 3), sticky("b", 1)]);
    const out = differ.diff([sticky("b", 1)], "me");
    expect(out.empty).toBe(false);
    if (out.empty) return;
    expect(out.value.removed).toEqual(["a"]);
    expect(out.removedCopies.map((o) => [o.id, o.version])).toEqual([["a", 3]]);
  });

  it("sends a removal with its tombstone, one version on and written now", () => {
    const sent = outgoingPatches(
      patch({
        upserted: [sticky("kept", 2)],
        removed: ["a"],
        by: "me",
        at: "2026-12-14T10:00:00.000Z",
      }),
      [sticky("a", 3, { updatedBy: "sam", createdBy: "sam" })]
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].removed).toEqual(["a"]);
    expect(sent[0].upserted.map((o) => [o.id, o.version])).toEqual([
      ["kept", 2],
      ["a", 4],
    ]);
    expect(sent[0].upserted[1].updatedAt).toBe("2026-12-14T10:00:00.000Z");
  });

  it("a patch that removes nothing goes as it is", () => {
    const p = patch({ upserted: [sticky("a", 2)] });
    expect(outgoingPatches(p, [])).toEqual([p]);
  });

  it("chunks a big removal at REMOVAL_CHUNK ids, every patch under a receiver's cap", () => {
    const n = REMOVAL_CHUNK * 2 + 10;
    const ids = Array.from({ length: n }, (_, i) => `o${i}`);
    const copies = ids.map((id) => sticky(id, 1));
    const lead = Array.from({ length: 3200 }, (_, i) => sticky(`u${i}`, 2));
    const sent = outgoingPatches(patch({ upserted: lead, removed: ids }), copies);
    // The edits alone first (with a chunk they'd pass the cap), then three chunks.
    expect(sent.map((p) => [p.upserted.length, p.removed.length])).toEqual([
      [3200, 0],
      [REMOVAL_CHUNK, REMOVAL_CHUNK],
      [REMOVAL_CHUNK, REMOVAL_CHUNK],
      [10, 10],
    ]);
    for (const p of sent) {
      expect(p.upserted.length).toBeLessThanOrEqual(MAX_PATCH_ITEMS);
      expect(p.removed.length).toBeLessThanOrEqual(REMOVAL_CHUNK);
      // Each removal's tombstone rides in its own patch.
      for (const id of p.removed) expect(p.upserted.some((o) => o.id === id)).toBe(true);
    }
  });

  // Sam made the sticky; Me (neither its maker nor its last writer on
  // the receivers) deletes it.
  const made = () => sticky("s", 1, { createdBy: "sam", updatedBy: "sam" });

  it.each([
    ["a new receiver", applyPatch],
    ["an old receiver (master's rules)", oldApplyPatch],
  ])("%s takes a teammate's delete", (_, apply) => {
    const local = [made()];
    // Bare, as before this PR, the removal is dropped: the sticky came back.
    expect(apply(local, patch({ removed: ["s"], by: "me" }))).toHaveLength(1);
    const [sent] = outgoingPatches(patch({ removed: ["s"], by: "me" }), [made()]);
    expect(apply(local, sent)).toEqual([]);
  });

  it("a receiver that never had it keeps nothing", () => {
    const [sent] = outgoingPatches(patch({ removed: ["s"], by: "me" }), [made()]);
    expect(applyPatch([], sent)).toEqual([]);
    expect(oldApplyPatch([], sent)).toEqual([]);
  });

  it("a teammate's newer edit, not yet seen by the deleter, keeps the object there", () => {
    const edited = sticky("s", 3, { createdBy: "sam", updatedBy: "ana", content: "edited" });
    const [sent] = outgoingPatches(patch({ removed: ["s"], by: "me" }), [made()]);
    expect(applyPatch([edited], sent)).toEqual([edited]);
  });

  it("in a room: a delete sticks on new and old clients, and survives the heartbeats", () => {
    const channel = new FakeChannel();
    const board = [made(), sticky("t", 1, { createdBy: "sam", updatedBy: "sam" })];
    const me = new Peer("me", channel, "new", board);
    const ana = new Peer("ana", channel, "new", board);
    const old = new Peer("old", channel, "old", board);
    me.remove("s");
    channel.deliver();
    for (const peer of [me, ana, old]) expect(peer.find("s")).toBeUndefined();
    // Nobody holds it, so no heartbeat brings it back.
    for (const peer of [me, ana, old]) peer.heartbeat();
    channel.deliver();
    for (const peer of [me, ana, old]) {
      expect(peer.find("s")).toBeUndefined();
      expect(peer.find("t")).toBeDefined();
    }
  });

  it("an old client's own delete still reaches the maker's copy, as before", () => {
    const channel = new FakeChannel();
    const mine = sticky("m", 1, { createdBy: "old", updatedBy: "old" });
    const me = new Peer("me", channel, "new", [mine]);
    const old = new Peer("old", channel, "old", [mine]);
    old.remove("m");
    channel.deliver();
    expect(me.find("m")).toBeUndefined();
  });
});
