/**
 * The board session record (Canvas round 2, PR 13): lib/whiteboard/session
 * and the open board's store (session-store). A peer's record is read
 * loosely and never throws; records merge by epoch, then time, then a
 * fixed tiebreak, the same whatever the order; the owner changes
 * everything, a co-facilitator only the live slots, anyone else nothing;
 * a known owner (the anchor) always wins, and with none the first record
 * is trusted until its owner corrects it.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  JOIN_CHUNK,
  MAX_FACILITATORS,
  answerDelayMs,
  authorise,
  authoriseReceived,
  authorsShown,
  changeSession,
  chunked,
  compareSessions,
  defaultSession,
  isFacilitator,
  mergeSession,
  readSessionMessage,
  restoreSession,
  sameSaved,
  savedSession,
  validateSession,
  type WhiteboardSession,
} from "@/lib/whiteboard/session";
import type { SessionTimer } from "@/lib/whiteboard/session-timer";
import { newDotVote, type DotVote } from "@/lib/whiteboard/dot-vote";
import type { PrivateWriting } from "@/lib/whiteboard/private-writing";
import {
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  reassertBoardSession,
  receiveBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";

const BOARD = "board-session";

/** A session timer (PR 14's slot), paused at five minutes unless said. */
const aTimer = (extra: Partial<SessionTimer> = {}): SessionTimer => ({
  id: "t1",
  change: "c1",
  running: false,
  durationMs: 300_000,
  remainingMs: 300_000,
  ...extra,
});

/** A dot vote (PR 15's slot) on the whole board, hidden. */
const aVote = (): DotVote => newDotVote({ scope: { kind: "board", ids: [] } }, "cofa", "v1");

/** Private writing (PR 16's slot), on unless revealed. */
const aWriting = (extra: Partial<PrivateWriting> = {}): PrivateWriting => ({
  id: "w1",
  startedBy: "cofa",
  ...extra,
});

function record(extra: Partial<WhiteboardSession> = {}): WhiteboardSession {
  return {
    ...defaultSession(BOARD, "owner"),
    epoch: 3,
    facilitators: ["cofa"],
    updatedAt: 1000,
    ...extra,
  };
}

describe("reading a record", () => {
  it("keeps a good one, and drops the keys it doesn't know", () => {
    const raw = {
      ...record({ settings: { showAuthors: false } }),
      extra: "x",
      settings: { showAuthors: false, colour: "red" },
    };
    expect(validateSession(raw, BOARD)).toEqual(record({ settings: { showAuthors: false } }));
  });

  it("drops what isn't a record, or one for another board", () => {
    for (const raw of [null, undefined, 3, "s", [], { v: 1 }]) {
      expect(validateSession(raw)).toBeNull();
    }
    expect(validateSession(record(), "another")).toBeNull();
    expect(validateSession({ ...record(), epoch: -1 })).toBeNull();
    expect(validateSession({ ...record(), epoch: 1.5 })).toBeNull();
    expect(validateSession({ ...record(), ownerId: "" })).toBeNull();
    expect(validateSession({ ...record(), ownerId: "o".repeat(65) })).toBeNull();
    expect(validateSession({ ...record(), updatedAt: Number.NaN })).toBeNull();
    expect(validateSession({ ...record(), facilitators: "cofa" })).toBeNull();
  });

  it("holds at most 20 co-facilitators of at most 64 characters, never the owner, each once", () => {
    const many = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const read = validateSession(
      record({
        facilitators: ["owner", "p0", "p0", "x".repeat(65), 7 as unknown as string, ...many],
      })
    );
    expect(read?.facilitators).toHaveLength(MAX_FACILITATORS);
    expect(read?.facilitators.slice(0, 2)).toEqual(["p0", "p1"]);
    expect(read?.facilitators).not.toContain("owner");
  });

  it("reads each live slot by its own reader: no slot is loose", () => {
    // The timer's reader is PR 14's (test/canvas/session-timer), the
    // vote's PR 15's (test/canvas/dot-vote), private writing's PR 16's
    // (test/canvas/private-writing): what they can't read is dropped.
    const read = validateSession({
      ...record(),
      privateWriting: {
        id: "w1",
        startedBy: "cofa",
        startedAt: 5000,
        revealed: true,
        label: "Retro",
        who: ["a", "b"],
      },
      vote: "not a record",
    });
    expect(read?.privateWriting).toEqual({
      id: "w1",
      startedBy: "cofa",
      startedAt: 5000,
      revealed: true,
    });
    expect(read).not.toHaveProperty("vote");
    for (const loose of [{ on: true }, { id: "w1" }, { id: "", startedBy: "x" }, "on", 1]) {
      expect(validateSession({ ...record(), privateWriting: loose })).not.toHaveProperty(
        "privateWriting"
      );
    }
  });

  it("never throws, whatever a peer sends", () => {
    const hostile = Object.defineProperty({}, "v", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(validateSession(hostile)).toBeNull();
    const cyclic: Record<string, unknown> = { ...record() };
    cyclic.timer = cyclic;
    expect(() => validateSession(cyclic)).not.toThrow();
    expect(readSessionMessage({ session: hostile, by: "x" }, BOARD)).toBeNull();
  });

  it("reads a message: who sent it, and the joiner it answers", () => {
    expect(readSessionMessage({ session: record(), by: "owner", for: "gus" }, BOARD)).toEqual({
      session: record(),
      by: "owner",
      for: "gus",
    });
    expect(readSessionMessage({ session: record(), by: "" }, BOARD)).toBeNull();
    expect(readSessionMessage({ session: record(), by: "o", for: 3 }, BOARD)).toBeNull();
  });
});

describe("merging records", () => {
  it("takes the higher epoch, whatever the order", () => {
    const a = record({ epoch: 4, updatedAt: 1 });
    const b = record({ epoch: 3, updatedAt: 9999 });
    expect(mergeSession(a, b)).toBe(a);
    expect(mergeSession(b, a)).toBe(a);
  });

  it("on the same epoch, the newer change, then a fixed tiebreak", () => {
    const older = record({ updatedAt: 1000 });
    const newer = record({ updatedAt: 2000 });
    expect(mergeSession(older, newer)).toBe(newer);
    expect(mergeSession(newer, older)).toBe(newer);
    const byAna = record({ updatedBy: "ana" });
    const bySam = record({ updatedBy: "sam" });
    expect(mergeSession(byAna, bySam)).toBe(bySam);
    expect(mergeSession(bySam, byAna)).toBe(bySam);
    const one = record({ timer: aTimer({ remainingMs: 1 }) });
    const two = record({ timer: aTimer({ remainingMs: 2 }) });
    expect(mergeSession(one, two)).toBe(mergeSession(two, one));
    expect(compareSessions(one, two)).toBe(-compareSessions(two, one));
  });

  it("keeps its own on the same record, and takes any over none", () => {
    const a = record();
    expect(mergeSession(a, { ...a })).toBe(a);
    expect(mergeSession(null, a)).toBe(a);
    expect(mergeSession(a, null)).toBe(a);
  });
});

describe("who may change what", () => {
  const prev = record();
  const next = (change: Parameters<typeof changeSession>[1], by: string) =>
    changeSession(prev, change, by, 2000);

  it("the owner changes everything", () => {
    expect(
      authorise(next({ facilitators: ["cofa", "sam"] }, "owner"), prev, "owner", "owner")
    ).toBe(true);
    expect(
      authorise(next({ settings: { showAuthors: false } }, "owner"), prev, "owner", "owner")
    ).toBe(true);
    expect(authorise(next({ timer: aTimer() }, "owner"), prev, "owner", "owner")).toBe(true);
  });

  it("a co-facilitator changes only the timer, the vote and private writing", () => {
    for (const change of [{ timer: aTimer() }, { vote: aVote() }, { privateWriting: aWriting() }]) {
      expect(authorise(next(change, "cofa"), prev, "cofa", "owner"), Object.keys(change)[0]).toBe(
        true
      );
    }
    expect(authorise(next({ facilitators: ["cofa", "me"] }, "cofa"), prev, "cofa", "owner")).toBe(
      false
    );
    expect(
      authorise(next({ settings: { showAuthors: false } }, "cofa"), prev, "cofa", "owner")
    ).toBe(false);
  });

  it("everyone else is ignored", () => {
    expect(authorise(next({ timer: aTimer() }, "gus"), prev, "gus", "owner")).toBe(false);
    expect(authorise(next({ facilitators: ["gus"] }, "gus"), prev, "gus", "owner")).toBe(false);
  });

  it("a first record is taken from anyone, for the owner the anchor names", () => {
    expect(authorise(prev, null, "gus", "owner")).toBe(true);
    expect(authorise(record({ ownerId: "gus" }), null, "gus", "owner")).toBe(false);
  });

  it("the anchor wins: a record naming another owner never is, even from its sender", () => {
    const forged = record({ ownerId: "gus", epoch: 99, updatedBy: "gus" });
    expect(authorise(forged, prev, "gus", "owner")).toBe(false);
    expect(authorise(forged, null, "gus", "owner")).toBe(false);
  });

  it("with no anchor, the first record is trusted, and its owner's own corrects it", () => {
    const forged = record({ ownerId: "gus", updatedBy: "gus", epoch: 5 });
    // Trust on first use.
    expect(authorise(forged, null, "gus", null)).toBe(true);
    // Another owner's record, sent by someone else: ignored.
    expect(authorise(record({ epoch: 9 }), forged, "sam", null)).toBe(false);
    // The owner it names, sending it newer: taken.
    expect(authorise(record({ epoch: 6, updatedBy: "owner" }), forged, "owner", null)).toBe(true);
    // Not newer: ignored.
    expect(authorise(record({ epoch: 5, updatedBy: "owner" }), forged, "owner", null)).toBe(false);
  });

  it("a record handed on is judged by who made it: a relay is as good as the change it carries", () => {
    // Sam, no facilitator, hands on the owner's change and a co-facilitator's.
    const owners = next({ settings: { showAuthors: false } }, "owner");
    const cofas = next({ timer: aTimer() }, "cofa");
    expect(authorise(owners, prev, "sam", "owner")).toBe(false);
    expect(authoriseReceived(owners, prev, "sam", "owner")).toBe(true);
    expect(authoriseReceived(cofas, prev, "sam", "owner")).toBe(true);
    // A change its maker may not make stays out, whoever hands it on.
    const cofaNaming = next({ facilitators: ["cofa", "sam"] }, "cofa");
    expect(authoriseReceived(cofaNaming, prev, "sam", "owner")).toBe(false);
    expect(authoriseReceived(next({ timer: aTimer() }, "gus"), prev, "sam", "owner")).toBe(false);
  });

  it("says who runs the board: the owner and the co-facilitators", () => {
    expect(isFacilitator(prev, "owner", null)).toBe(true);
    expect(isFacilitator(prev, "cofa", null)).toBe(true);
    expect(isFacilitator(prev, "gus", null)).toBe(false);
    expect(isFacilitator(null, "owner", "owner")).toBe(true);
  });
});

describe("what the board saves and shows", () => {
  it("never saves the live run, and opens a saved record at time 0", () => {
    const live = record({
      timer: aTimer(),
      vote: aVote(),
      privateWriting: aWriting(),
    });
    const saved = savedSession(live);
    expect(saved).not.toHaveProperty("timer");
    expect(saved).not.toHaveProperty("vote");
    expect(saved).not.toHaveProperty("privateWriting");
    const restored = restoreSession({ ...live }, BOARD);
    expect(restored).toEqual({ ...saved, updatedAt: 0 });
    // So a live record of the same epoch wins over it.
    expect(mergeSession(restored, live)).toBe(live);
    expect(restoreSession({ junk: 1 }, BOARD)).toBeNull();
  });

  it("has nothing new to save when only the live run moved on", () => {
    const saved = savedSession(record());
    expect(sameSaved(saved, savedSession(record({ epoch: 7, timer: aTimer() })))).toBe(true);
    expect(sameSaved(saved, savedSession(record({ facilitators: [] })))).toBe(false);
    expect(sameSaved(saved, savedSession(record({ settings: { showAuthors: false } })))).toBe(
      false
    );
    expect(sameSaved(undefined, saved)).toBe(false);
  });

  it("shows who wrote stickies unless the owner turned it off, and never in private writing", () => {
    expect(authorsShown(null)).toBe(true);
    expect(authorsShown(record())).toBe(true);
    expect(authorsShown(record({ settings: { showAuthors: false } }))).toBe(false);
    // Private writing hides them whatever the setting, until its reveal.
    expect(authorsShown(record({ privateWriting: aWriting() }))).toBe(false);
    expect(authorsShown(record({ privateWriting: aWriting({ revealed: true }) }))).toBe(true);
  });
});

describe("a join's answer", () => {
  it("waits the same for a pair every time: facilitators first, then everyone else", () => {
    expect(answerDelayMs("owner", "gus", true)).toBe(answerDelayMs("owner", "gus", true));
    for (const me of ["a", "b", "owner", "sam-1234"]) {
      const fac = answerDelayMs(me, "gus", true);
      const other = answerDelayMs(me, "gus", false);
      expect(fac).toBeGreaterThanOrEqual(0);
      expect(fac).toBeLessThan(100);
      expect(other).toBeGreaterThanOrEqual(100);
      expect(other).toBeLessThanOrEqual(300);
    }
  });

  it("goes in runs of at most 500", () => {
    const runs = chunked(Array.from({ length: 1201 }, (_, i) => i));
    expect(runs.map((r) => r.length)).toEqual([JOIN_CHUNK, JOIN_CHUNK, 201]);
    expect(chunked([])).toEqual([]);
  });
});

describe("the open board's record", () => {
  afterEach(() => closeBoardSession(BOARD));

  it("opens the owner's board with its saved record or a new one; a guest's waits", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    expect(useBoardSessionStore.getState().session).toEqual(defaultSession(BOARD, "owner"));
    closeBoardSession(BOARD);
    const saved = restoreSession(record(), BOARD);
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner", restored: saved });
    expect(useBoardSessionStore.getState().session).toBe(saved);
    closeBoardSession(BOARD);
    openBoardSession({ boardId: BOARD, selfId: "gus", anchorOwnerId: "owner" });
    expect(useBoardSessionStore.getState().session).toBeNull();
  });

  it("changes as this client may: the owner anything, a co-facilitator the live slots, a guest nothing", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    expect(changeBoardSession({ facilitators: ["cofa"] })).toBe(true);
    const st = useBoardSessionStore.getState();
    expect(st.session).toMatchObject({ epoch: 1, facilitators: ["cofa"], updatedBy: "owner" });
    expect(st.localSeq).toBe(1);
    const owned = st.session!;
    closeBoardSession(BOARD);

    openBoardSession({ boardId: BOARD, selfId: "cofa", anchorOwnerId: "owner" });
    expect(changeBoardSession({ timer: aTimer() })).toBe(false); // no record yet
    expect(receiveBoardSession(owned, "owner")).toBe("taken");
    expect(changeBoardSession({ timer: aTimer() })).toBe(true);
    expect(changeBoardSession({ settings: { showAuthors: false } })).toBe(false);
    closeBoardSession(BOARD);

    openBoardSession({ boardId: BOARD, selfId: "gus", anchorOwnerId: "owner" });
    receiveBoardSession(owned, "owner");
    expect(changeBoardSession({ timer: aTimer() })).toBe(false);
    expect(useBoardSessionStore.getState().localSeq).toBe(0);
  });

  it("takes the room's newer record, ignores an older one, and rejects one it may not take", () => {
    openBoardSession({ boardId: BOARD, selfId: "gus", anchorOwnerId: "owner" });
    expect(receiveBoardSession(record({ epoch: 3 }), "sam")).toBe("taken");
    expect(receiveBoardSession(record({ epoch: 2 }), "owner")).toBe("stale");
    // Sam's own change to who runs the board: not his to make.
    expect(
      receiveBoardSession(record({ epoch: 4, facilitators: ["gus"], updatedBy: "sam" }), "sam")
    ).toBe("rejected");
    expect(receiveBoardSession(record({ epoch: 4, ownerId: "sam" }), "sam")).toBe("rejected");
    expect(useBoardSessionStore.getState().session?.epoch).toBe(3);
    // The owner's change, handed on by Sam: taken.
    expect(receiveBoardSession(record({ epoch: 4, settings: { showAuthors: false } }), "sam")).toBe(
      "taken"
    );
  });

  it("the owner wins the room back over a record it rejects", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    changeBoardSession({ facilitators: ["cofa"] });
    const forged = record({ epoch: 40, facilitators: ["gus"], updatedBy: "gus" });
    expect(receiveBoardSession(forged, "gus")).toBe("rejected");
    expect(reassertBoardSession(forged)).toBe(true);
    const mine = useBoardSessionStore.getState().session!;
    expect(mine).toMatchObject({ epoch: 41, facilitators: ["cofa"], ownerId: "owner" });
    expect(mergeSession(forged, mine)).toBe(mine);
    closeBoardSession(BOARD);
    // Nobody else does.
    openBoardSession({ boardId: BOARD, selfId: "gus", anchorOwnerId: "owner" });
    expect(reassertBoardSession(forged)).toBe(false);
  });

  it("keeps the record as the owner's id resolves only if the anchor still owns it", () => {
    openBoardSession({ boardId: BOARD, selfId: "device", anchorOwnerId: "device" });
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    expect(useBoardSessionStore.getState().session?.ownerId).toBe("owner");
  });
});
