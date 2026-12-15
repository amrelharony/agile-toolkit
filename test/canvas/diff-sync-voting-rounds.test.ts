/**
 * A vote's rounds on the wire (Canvas round 2, PR 11). "New round", a new
 * scale or custom options start the next round with no ballots, and a
 * peer takes a higher round over its own whatever the versions (a reset
 * reaches everyone), never a lower one (an old client, which knows no
 * rounds, can't put an old round back). Within a round the old rules
 * hold: a peer writes only its own ballot, and a reveal freezes the tally.
 * An undone "New round" brings back the ballots each receiver saw.
 */
import { describe, expect, it } from "vitest";
import {
  applyPatch,
  mergeInbound,
  voteRound,
  type WhiteboardPatch,
} from "@/lib/whiteboard/diff-sync";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import type { WhiteboardObject, WhiteboardVoting } from "@/lib/stores/workspace-types";
import { newRoundPatch } from "@/app/(tools)/canvas/lib/vote-stats";
import { votingFixture } from "./object-fixtures";
import { FakeChannel, Peer } from "./room-harness";
import { oldApplyPatch } from "./old-diff-sync";

const vote = (extra: Partial<WhiteboardVoting> = {}): WhiteboardVoting =>
  votingFixture({ id: "v", boardId: "b", createdBy: "fac", ...extra });

const patch = (over: Partial<WhiteboardPatch>): WhiteboardPatch => ({
  upserted: [],
  removed: [],
  by: "fac",
  at: "2026-12-14T10:00:00.000Z",
  ...over,
});

const only = (list: WhiteboardObject[]) => list[0] as WhiteboardVoting;

describe("the round field", () => {
  it("is optional, and a whole number from 0 when there", () => {
    expect(isValidObject(vote())).toBe(true);
    expect(isValidObject(vote({ round: 0 }))).toBe(true);
    expect(isValidObject(vote({ round: 7 }))).toBe(true);
    for (const round of [-1, 1.5, Number.NaN, 2 ** 40, "2" as unknown as number]) {
      expect(isValidObject(vote({ round }))).toBe(false);
    }
  });

  it("unset is round 0; New round is the next, with no ballots and hidden", () => {
    expect(voteRound(vote())).toBe(0);
    expect(newRoundPatch(vote({ round: 2 }))).toEqual({ votes: {}, revealed: false, round: 3 });
    expect(newRoundPatch(vote(), { options: ["S", "M"] })).toEqual({
      options: ["S", "M"],
      votes: {},
      revealed: false,
      round: 1,
    });
  });
});

describe("applyPatch with rounds", () => {
  const revealed = vote({ version: 6, revealed: true, votes: { ana: "3", sam: "5", fac: "5" } });

  it("a New round reaches a peer that revealed (it used to keep its frozen tally)", () => {
    const next = { ...revealed, ...newRoundPatch(revealed), version: 7 } as WhiteboardVoting;
    const got = only(applyPatch([revealed], patch({ upserted: [next] })));
    expect(got).toMatchObject({ round: 1, revealed: false, votes: {}, version: 7 });
    // An old client keeps its frozen copy, as it always did.
    expect(only(oldApplyPatch([revealed], patch({ upserted: [next] })))).toMatchObject({
      revealed: true,
      votes: revealed.votes,
    });
  });

  it("a higher round wins at a lower version, and moves the version on past the receiver's", () => {
    // Ana's ballot reached this peer (v8) but not the facilitator, whose reset is v7.
    const here = vote({ version: 8, votes: { ana: "3", sam: "5" } });
    const reset = vote({ version: 7, round: 1, votes: {} });
    const got = only(applyPatch([here], patch({ upserted: [reset] })));
    expect(got).toMatchObject({ round: 1, votes: {}, version: 9 });
  });

  it("a lower round never comes back, whatever its version", () => {
    const here = vote({ version: 3, round: 2, votes: { ana: "8" } });
    const stale = vote({ version: 40, round: 1, revealed: true, votes: { sam: "1" } });
    expect(applyPatch([here], patch({ upserted: [stale], by: "sam" }))).toEqual([here]);
    // Nor an old client's copy, which carries no round at all.
    const noRound: WhiteboardVoting = { ...stale };
    delete noRound.round;
    expect(applyPatch([here], patch({ upserted: [noRound] }))).toEqual([here]);
  });

  it("a new round's ballots: the sender's own, and only those this peer already holds", () => {
    const here = vote({ version: 4, revealed: true, votes: { ana: "3", sam: "5" } });
    // The sender's own goes in; Ana's matches what this peer has; Sam's is forged.
    const incoming = vote({
      version: 5,
      round: 1,
      votes: { fac: "8", ana: "3", sam: "13", lee: "2" },
    });
    expect(only(applyPatch([here], patch({ upserted: [incoming] }))).votes).toEqual({
      fac: "8",
      ana: "3",
    });
  });

  it("equal rounds keep the old rules: only the sender's ballot, and the reveal freezes", () => {
    const here = vote({ version: 2, round: 1, votes: { ana: "3" } });
    const sams = vote({ version: 3, round: 1, votes: { ana: "1", sam: "5" } });
    expect(only(applyPatch([here], patch({ upserted: [sams], by: "sam" }))).votes).toEqual({
      ana: "3",
      sam: "5",
    });
    const shown = vote({ version: 4, round: 1, revealed: true, votes: { ana: "3" } });
    const late = vote({ version: 5, round: 1, revealed: false, votes: { ana: "3", sam: "8" } });
    expect(only(applyPatch([shown], patch({ upserted: [late], by: "sam" })))).toMatchObject({
      revealed: true,
      votes: { ana: "3" },
    });
  });

  it("a change of round alone is a change (it isn't skipped as the same vote)", () => {
    const here = vote({ version: 2, round: 1 });
    const same = vote({ version: 2, round: 2 });
    expect(only(applyPatch([here], patch({ upserted: [same] }))).round).toBe(2);
  });
});

describe("mergeInbound: an undone New round brings back what each peer saw", () => {
  it("remembers a round's ballots as a new one clears them, and takes them back", () => {
    const prior = new Map<string, Record<string, string>>();
    const here = vote({ version: 4, revealed: true, votes: { ana: "3", sam: "5", fac: "5" } });
    const reset = vote({ version: 5, round: 1, votes: {} });
    const first = mergeInbound([here], [patch({ upserted: [reset] })], prior);
    expect(only(first.merged).votes).toEqual({});
    expect(first.upserted.map((o) => o.id)).toEqual(["v"]);
    expect(prior.get("v")).toEqual({ ana: "3", sam: "5", fac: "5" });
    // The facilitator's undo: the next round, with the old ballots and the reveal.
    const undone = vote({
      version: 6,
      round: 2,
      revealed: true,
      votes: { ana: "3", sam: "5", fac: "5", lee: "1" },
    });
    const back = mergeInbound(first.merged, [patch({ upserted: [undone] })], prior);
    // Lee's wasn't here: the facilitator's word for it isn't taken.
    expect(only(back.merged)).toMatchObject({
      round: 2,
      revealed: true,
      votes: { ana: "3", sam: "5", fac: "5" },
    });
  });

  it("a New round and its undo in one batch (a tab in the background) keep every ballot", () => {
    const prior = new Map<string, Record<string, string>>();
    const ballots = { ana: "3", sam: "5", fac: "5", lee: "8", me: "3" };
    const here = vote({ version: 4, votes: ballots });
    const reset = vote({ version: 5, round: 1, votes: {} });
    const undone = vote({ version: 6, round: 2, votes: ballots });
    const out = mergeInbound(
      [here],
      [patch({ upserted: [reset] }), patch({ upserted: [undone] })],
      prior
    );
    // This screen's own ballot among them.
    expect(only(out.merged)).toMatchObject({ round: 2, votes: ballots });
    expect(prior.get("v")).toEqual(ballots);
  });

  it("a ballot taken at the same version is a change to write, and an unchanged copy none", () => {
    const here = vote({ version: 7, votes: { fac: "3" } });
    // Sam's copy of the same version: his own ballot comes in, nothing else.
    const sams = vote({ version: 7, votes: { fac: "3", sam: "5", ana: "8" } });
    const out = mergeInbound([here], [patch({ by: "sam", upserted: [sams] })]);
    expect(only(out.merged)).toMatchObject({ version: 7, votes: { fac: "3", sam: "5" } });
    expect(out.upserted.map((o) => o.id)).toEqual(["v"]);
    // The same copy again brings nothing new: nothing to write.
    const again = mergeInbound(out.merged, [patch({ by: "sam", upserted: [sams] })]);
    expect(again.upserted).toEqual([]);
  });

  it("says what went: removals and new objects", () => {
    const here = vote({ createdBy: "fac", updatedBy: "fac" });
    const out = mergeInbound([here], [patch({ removed: ["v"] })]);
    expect(out.merged).toEqual([]);
    expect(out.removed).toEqual(["v"]);
  });
});

describe("in a room, with an old client", () => {
  const start = vote({ version: 1, votes: {} });

  function room() {
    const channel = new FakeChannel();
    const fac = new Peer("fac", channel, "new", [start]);
    const ana = new Peer("ana", channel, "new", [start]);
    const sam = new Peer("sam", channel, "new", [start]);
    const old = new Peer("old", channel, "old", [start]);
    return { channel, fac, ana, sam, old };
  }
  const cast = (p: Peer, choice: string) => {
    const v = p.find("v") as WhiteboardVoting;
    p.update("v", { votes: { ...v.votes, [p.id]: choice } } as Partial<WhiteboardVoting>);
  };
  const v = (p: Peer) => p.find("v") as WhiteboardVoting;

  it("'New round' reaches every new client, even one ahead of the facilitator's version", () => {
    const { channel, fac, ana, sam, old } = room();
    cast(ana, "3");
    cast(sam, "5");
    channel.deliver();
    fac.update("v", { revealed: true } as Partial<WhiteboardVoting>);
    channel.deliver();
    for (const p of [fac, ana, sam]) expect(v(p).votes).toEqual({ ana: "3", sam: "5" });
    // Sam votes again, unseen by the facilitator, who starts the next round.
    sam.update("v", { votes: { ana: "3", sam: "8" } } as Partial<WhiteboardVoting>);
    fac.update("v", newRoundPatch(v(fac)));
    channel.deliver();
    for (const p of [fac, ana, sam]) {
      expect(v(p)).toMatchObject({ round: 1, revealed: false, votes: {} });
    }
    // The heartbeats settle the versions, and nobody goes back a round.
    for (const p of [fac, ana, sam, old]) p.heartbeat();
    channel.deliver();
    for (const p of [fac, ana, sam]) expect(v(p)).toMatchObject({ round: 1, votes: {} });
  });

  it("an old client can't overwrite a newer round, by its Reset or by a vote", () => {
    const { channel, fac, ana, old } = room();
    cast(ana, "3");
    channel.deliver();
    fac.update("v", { revealed: true } as Partial<WhiteboardVoting>);
    channel.deliver();
    fac.update("v", newRoundPatch(v(fac)));
    channel.deliver();
    // The old client still shows its frozen reveal (it knows no rounds).
    expect(v(old)).toMatchObject({ revealed: true, votes: { ana: "3" } });
    // Its Hide, its Reset, a ballot: each a higher version, in round 0.
    old.update("v", { revealed: false } as Partial<WhiteboardVoting>);
    old.update("v", { votes: {}, revealed: false } as Partial<WhiteboardVoting>);
    cast(old, "13");
    channel.deliver();
    for (const p of [fac, ana]) expect(v(p)).toMatchObject({ round: 1, votes: {} });
    for (const p of [fac, ana, old]) p.heartbeat();
    channel.deliver();
    for (const p of [fac, ana]) expect(v(p)).toMatchObject({ round: 1, votes: {} });
  });

  it("an old client that hadn't revealed follows, and its next ballot is its own only", () => {
    const { channel, fac, ana, old } = room();
    cast(ana, "3");
    channel.deliver();
    fac.update("v", newRoundPatch(v(fac)));
    channel.deliver();
    // It took the new copy's fields (round included) but kept its stale ballots.
    expect(v(old).round).toBe(1);
    cast(old, "5");
    channel.deliver();
    for (const p of [fac, ana]) expect(v(p).votes).toEqual({ old: "5" });
  });
});
