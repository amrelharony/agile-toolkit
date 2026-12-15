/**
 * The board session and a guest's join in a live room (Canvas round 2,
 * PR 13): the real canvas room (use-canvas-room) on a fake wire
 * (room-harness), with new clients that know the session (SessionPeer)
 * and an OLD one that knows none of it.
 *
 * - A join (`whiteboard:request {all: true}`) is answered by ONE peer, the
 *   board's facilitator first: the whole board in runs of at most 500,
 *   and the session record. The others hold theirs.
 * - A viewer hands on the record, never an object.
 * - A facilitator's record goes out with every heartbeat, a co-facilitator
 *   viewer's too; the owner wins back a record it rejects.
 * - The owner back in a live room takes the room's newer record.
 * - The old client answers a join with nothing and keeps its board.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import { useBoardSessionHost } from "@/app/(tools)/canvas/hooks/use-board-session";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardVoting } from "@/lib/stores/workspace-types";
import type { WhiteboardRequest } from "@/lib/whiteboard/diff-sync";
import {
  answerDelayMs,
  changeSession,
  defaultSession,
  savedSession,
  type SessionMessage,
  type WhiteboardSession,
} from "@/lib/whiteboard/session";
import {
  changeBoardSession,
  receiveBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";
import type { SessionTimer } from "@/lib/whiteboard/session-timer";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { stickyFixture, votingFixture } from "./object-fixtures";
import { FakeChannel, Peer, SessionPeer, fakeRoom } from "./room-harness";

const BOARD = "board-session-room";

const sticky = (id: string) =>
  stickyFixture({ id, boardId: BOARD, x: 0, y: 0, version: 1 }) as WhiteboardObject;
const many = (n: number) => Array.from({ length: n }, (_, i) => sticky(`s${i}`));

const board = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);

/** The owner's record, with `cofa` a co-facilitator. */
const ownerRecord = (extra: Partial<WhiteboardSession> = {}): WhiteboardSession => ({
  ...defaultSession(BOARD, "owner"),
  epoch: 2,
  facilitators: ["cofa"],
  updatedAt: 1000,
  ...extra,
});

/**
 * A session timer (PR 14's slot), paused: what goes on the wire is the
 * record as it is (a running one's time left is the sender's, as sent).
 */
const aTimer = (extra: Partial<SessionTimer> = {}): SessionTimer => ({
  id: "t1",
  change: "c1",
  running: false,
  durationMs: 300_000,
  remainingMs: 300_000,
  ...extra,
});

/** Lets the room's timers run, `ms` in 10 ms steps, delivering what's sent at each. */
async function run(channel: FakeChannel, ms = 400) {
  for (let t = 0; t < ms; t += 10) {
    await act(() => new Promise((r) => setTimeout(r, 10)));
    channel.deliver();
  }
  await act(async () => {});
}

const peers: SessionPeer[] = [];

function mount(opts: {
  me: string;
  anchor: string | null;
  readOnly?: boolean;
  join?: boolean;
  start?: WhiteboardObject[];
  saved?: WhiteboardSession;
}) {
  // The room's inbound merge in a microtask, not a frame.
  vi.stubGlobal("requestAnimationFrame", undefined);
  const channel = new FakeChannel();
  wire.room = fakeRoom(channel, opts.me);
  useWorkspaceStore.setState({
    whiteboardObjects: structuredClone(opts.start ?? []),
    whiteboards: [
      {
        id: BOARD,
        name: "Retro",
        createdAt: "2026-12-01",
        updatedAt: "2026-12-01",
        ...(opts.saved ? { session: savedSession(opts.saved) } : {}),
      },
    ],
  });
  const hook = renderHook(() => {
    const room = useCanvasRoom({
      roomId: BOARD,
      boardId: BOARD,
      readOnly: opts.readOnly,
      join: opts.join,
    });
    useBoardSessionHost({ boardId: BOARD, selfId: opts.me, anchorOwnerId: opts.anchor });
    return room;
  });
  return { channel, hook };
}

function sessionPeer(
  id: string,
  channel: FakeChannel,
  opts: { initial?: WhiteboardObject[]; session?: WhiteboardSession | null } = {}
) {
  const p = new SessionPeer(id, channel, { boardId: BOARD, anchor: "owner", ...opts });
  peers.push(p);
  return p;
}

const answersFor = (channel: FakeChannel, requester: string) =>
  channel.patches.filter((p) => p.patch.for === requester);

beforeEach(() => {
  useWorkspaceStore.setState({ whiteboardObjects: [], whiteboards: [] });
});

afterEach(() => {
  cleanup();
  peers.splice(0).forEach((p) => p.stop());
  wire.room = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a join, answered by one peer", () => {
  it("the owner answers first: the board in runs of at most 500, and its record; the rest hold theirs", async () => {
    // The pair's delays, fixed: the owner (a facilitator) well before Sam.
    expect(answerDelayMs("owner", "gus", true) + 40).toBeLessThan(
      answerDelayMs("sam", "gus", false)
    );
    const start = many(1201);
    const { channel } = mount({ me: "owner", anchor: "owner", start });
    act(() => void changeBoardSession({ facilitators: ["cofa"] }));
    const sam = sessionPeer("sam", channel, { initial: start });
    const old = new Peer("old", channel, "old", start);
    await run(channel, 50);
    // Gus comes after the owner's first heartbeat: all he has is the join.
    const gus = sessionPeer("gus", channel);
    gus.join();
    await run(channel);

    const answers = answersFor(channel, "gus");
    expect(answers.map((a) => a.from)).toEqual(["owner", "owner", "owner"]);
    expect(answers.map((a) => a.patch.upserted.length)).toEqual([500, 500, 201]);
    expect(gus.objects).toHaveLength(1201);
    expect(gus.session).toEqual(useBoardSessionStore.getState().session);
    // Nobody else answered, the old client least of all.
    expect(channel.patches.filter((p) => p.from !== "owner")).toEqual([]);
    expect(gus.received.filter((m) => m.for === "gus").map((m) => m.by)).toEqual(["owner"]);
    expect(old.objects).toHaveLength(1201);
    expect(sam.objects).toHaveLength(1201);
  });

  it("among peers that don't run the board, the first to answer is the only one", async () => {
    // Sam's delay before mine, by a clear margin.
    expect(answerDelayMs("sam", "gus", false) + 40).toBeLessThan(answerDelayMs("me", "gus", false));
    const start = many(3);
    const { channel } = mount({ me: "me", anchor: "owner", start });
    const sam = sessionPeer("sam", channel, { initial: start, session: ownerRecord() });
    const gus = sessionPeer("gus", channel);
    await run(channel, 50);
    gus.join();
    await run(channel);
    expect(answersFor(channel, "gus").map((a) => a.from)).toEqual(["sam"]);
    expect(gus.objects.map((o) => o.id)).toEqual(["s0", "s1", "s2"]);
    // My record came from the room, so it goes on as the room's.
    expect(gus.session).toEqual(sam.session);
  });

  it("a guest whose own board hasn't come leaves the answer to a peer that has it", async () => {
    // My delay before Cal's: I would answer first.
    expect(answerDelayMs("abe", "bea", false) + 40).toBeLessThan(
      answerDelayMs("cal", "bea", false)
    );
    const { channel, hook } = mount({ me: "abe", anchor: "owner", join: true });
    // My join went out before anyone was here: my board hasn't come.
    await run(channel, 20);
    expect(hook.result.current.synced).toBe(false);
    sessionPeer("cal", channel, { initial: many(3), session: ownerRecord() });
    const bea = sessionPeer("bea", channel);
    bea.join();
    await run(channel);
    expect(answersFor(channel, "bea").map((a) => a.from)).toEqual(["cal"]);
    expect(bea.objects.map((o) => o.id)).toEqual(["s0", "s1", "s2"]);
  });

  it("a guest who came first hands its own notes to the next guest's join", async () => {
    const { channel, hook } = mount({ me: "abe", anchor: "owner", join: true });
    // Nobody answered my join; I wrote the board's notes on my own.
    await run(channel, 20);
    act(() => useWorkspaceStore.getState().upsertWhiteboardObjects(many(3)));
    await run(channel, 20);
    expect(hook.result.current.synced).toBe(false);
    const requests: WhiteboardRequest[] = [];
    channel.subscribe("spy", "whiteboard:request", (r) => requests.push(r as WhiteboardRequest));
    const bea = sessionPeer("bea", channel);
    bea.join();
    await run(channel);
    // My answer brought them, and no heartbeat's drift request did.
    expect(answersFor(channel, "bea").map((a) => a.from)).toEqual(["abe"]);
    expect(bea.objects.map((o) => o.id)).toEqual(["s0", "s1", "s2"]);
    expect(requests.filter((r) => r.by === "bea")).toEqual([{ ids: [], by: "bea", all: true }]);
  });

  it("a viewer hands on the record, never an object", async () => {
    const start = many(2);
    const { channel } = mount({ me: "viewer", anchor: "owner", readOnly: true, start });
    // The owner's record came earlier; the owner has gone.
    act(() => void receiveBoardSession(ownerRecord(), "owner"));
    const gus = sessionPeer("gus", channel);
    gus.join();
    await run(channel);
    expect(answersFor(channel, "gus")).toEqual([]);
    expect(gus.received.filter((m) => m.for === "gus").map((m) => m.by)).toEqual(["viewer"]);
    expect(gus.session).toEqual(ownerRecord());
  });

  it("a guest joining gets the board through the room's merge, and is synced", async () => {
    const start = many(2);
    const { channel, hook } = mount({ me: "gus", anchor: "owner", readOnly: true, join: true });
    const requests: unknown[] = [];
    channel.subscribe("spy", "whiteboard:request", (r) => requests.push(r));
    expect(hook.result.current.synced).toBe(false);
    const owner = sessionPeer("owner", channel, { initial: start, session: ownerRecord() });
    const old = new Peer("old", channel, "old", start);
    await run(channel);
    expect(board().map((o) => o.id)).toEqual(["s0", "s1"]);
    // Stamped as any patch's objects are: the carrier recorded.
    expect(board()[0]).toMatchObject({ updatedBy: "owner" });
    expect(useBoardSessionStore.getState().session).toEqual(ownerRecord());
    expect(hook.result.current.synced).toBe(true);
    // The join went out with no ids: the old client answered nothing, and
    // kept its board.
    expect(requests).toEqual([{ ids: [], by: "gus", all: true }]);
    expect(channel.patches.filter((p) => p.from === "old")).toEqual([]);
    expect(old.objects).toHaveLength(2);
    expect(owner.objects).toHaveLength(2);
  });

  describe("a vote's ballots", () => {
    // Owner, Sam and Ana (an OLD client) have each voted. A receiver takes
    // only its sender's own ballot from a vote it hasn't seen
    // (diff-sync), so the one answer to a join brings the owner's alone.
    const ballots = { owner: "3", sam: "5", ana: "8" };
    const poll = (extra: Partial<WhiteboardVoting> = {}) =>
      votingFixture({ id: "v1", boardId: BOARD, version: 7, votes: ballots, ...extra });
    const vote = () => board().find((o) => o.id === "v1") as WhiteboardVoting | undefined;

    async function joinVotedRoom(start: WhiteboardObject[]) {
      const { channel } = mount({ me: "gus", anchor: "owner", join: true });
      const asked: WhiteboardRequest[] = [];
      channel.subscribe("spy", "whiteboard:request", (r) => asked.push(r as WhiteboardRequest));
      const owner = sessionPeer("owner", channel, { initial: start, session: ownerRecord() });
      sessionPeer("sam", channel, { initial: start, session: ownerRecord() });
      new Peer("ana", channel, "old", start);
      await run(channel, 600);
      return { channel, owner, asked };
    }

    it("the joiner asks every peer for the votes once the board comes, so it holds every ballot", async () => {
      const { channel, owner, asked } = await joinVotedRoom([poll(), sticky("s0")]);
      // One answer to the join: the owner's.
      expect(answersFor(channel, "gus").map((a) => a.from)).toEqual(["owner"]);
      // Then a plain request for the votes alone, which old clients answer too.
      expect(asked).toEqual([
        { ids: [], by: "gus", all: true },
        { ids: ["v1"], by: "gus" },
      ]);
      expect(vote()?.votes).toEqual(ballots);
      // The facilitator's reveal freezes the tally this screen holds: all three.
      owner.update("v1", { revealed: true } as Partial<WhiteboardObject>);
      await run(channel, 50);
      expect(vote()).toMatchObject({ revealed: true, votes: ballots });
    });

    it("a vote revealed before the join comes whole too", async () => {
      await joinVotedRoom([poll({ revealed: true })]);
      expect(vote()).toMatchObject({ revealed: true, votes: ballots });
    });
  });

  it("an empty board's answer still says the board has come", async () => {
    const { channel, hook } = mount({ me: "gus", anchor: "owner", join: true });
    sessionPeer("owner", channel, { session: ownerRecord() });
    await run(channel);
    expect(answersFor(channel, "gus").map((a) => a.patch.upserted.length)).toEqual([0]);
    expect(hook.result.current.synced).toBe(true);
  });
});

describe("the record on the wire", () => {
  it("a co-facilitator viewer sends the record with every heartbeat, and never an object", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { channel } = mount({ me: "cofa", anchor: "owner", readOnly: true, start: many(1) });
    const owner = sessionPeer("owner", channel, { session: ownerRecord() });
    await run(channel, 30);
    owner.sendSession();
    await run(channel, 30);
    // Now a co-facilitator: its record goes out with the next heartbeat.
    const late = sessionPeer("late", channel);
    expect(late.session).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    await run(channel, 30);
    expect(late.received.map((m) => m.by)).toContain("cofa");
    expect(late.session).toEqual(ownerRecord());
    expect(channel.patches.filter((p) => p.from === "cofa")).toEqual([]);
  });

  it("a co-facilitator's change reaches the owner; the owner wins back a record it rejects", async () => {
    const { channel } = mount({ me: "owner", anchor: "owner" });
    act(() => void changeBoardSession({ facilitators: ["cofa"] }));
    const cofa = sessionPeer("cofa", channel);
    const sam = sessionPeer("sam", channel);
    const old = new Peer("old", channel, "old", []);
    await run(channel, 50);
    expect(cofa.session).toEqual(useBoardSessionStore.getState().session);
    // The co-facilitator starts a timer.
    cofa.sendSession(changeSession(cofa.session!, { timer: aTimer() }, "cofa", 2000));
    await run(channel, 50);
    expect(useBoardSessionStore.getState().session).toMatchObject({ timer: aTimer() });
    // A guest names itself co-facilitator, far ahead.
    const forged = changeSession(
      { ...cofa.session!, epoch: 50 },
      { facilitators: ["cofa", "gus"] },
      "gus",
      3000
    );
    const gus = sessionPeer("gus", channel);
    gus.sendSession(forged);
    await run(channel, 50);
    const mine = useBoardSessionStore.getState().session!;
    expect(mine).toMatchObject({ epoch: 52, facilitators: ["cofa"], updatedBy: "owner" });
    for (const p of [cofa, sam, gus]) expect(p.session, p.id).toEqual(mine);
    expect(old.objects).toEqual([]);
  });

  it("the owner back in a live room takes the room's newer record over the one it saved", async () => {
    const live = ownerRecord({ epoch: 5, timer: aTimer(), updatedBy: "cofa" });
    const { channel } = mount({ me: "owner", anchor: "owner", saved: ownerRecord() });
    // Opened with what the board saved, at time 0.
    expect(useBoardSessionStore.getState().session).toEqual({ ...ownerRecord(), updatedAt: 0 });
    sessionPeer("cofa", channel, { session: live });
    await run(channel);
    expect(useBoardSessionStore.getState().session).toEqual(live);
  });

  it("the owner takes the room's newer record from a plain guest's answer, and sends no epoch over it", async () => {
    const live = ownerRecord({ epoch: 5, timer: aTimer(), updatedBy: "cofa" });
    const { channel } = mount({ me: "owner", anchor: "owner", saved: ownerRecord() });
    const sent: SessionMessage[] = [];
    channel.subscribe("spy", "whiteboard:session", (m) => sent.push(m as SessionMessage));
    // Only Sam is here: no co-facilitator, so the answer is his to hand on.
    const sam = sessionPeer("sam", channel, { session: live });
    await run(channel);
    expect(sent.filter((m) => m.for === "owner").map((m) => m.by)).toEqual(["sam"]);
    expect(useBoardSessionStore.getState().session).toEqual(live);
    // Nothing went out past the room's epoch: the timer runs on for everyone.
    expect(sent.filter((m) => m.by === "owner").every((m) => m.session.epoch <= 5)).toBe(true);
    expect(sam.session).toEqual(live);
  });

  it("the owner's phone takes its own later change from a guest, over the older copy it saved", async () => {
    // The laptop turned authors off (epoch 3) and left; the guests kept it.
    const laptop = ownerRecord({ epoch: 3, settings: { showAuthors: false }, updatedBy: "owner" });
    const { channel } = mount({ me: "owner", anchor: "owner", saved: ownerRecord() });
    const sent: SessionMessage[] = [];
    channel.subscribe("spy", "whiteboard:session", (m) => sent.push(m as SessionMessage));
    sessionPeer("gus", channel, { session: laptop });
    await run(channel);
    expect(useBoardSessionStore.getState().session).toEqual(laptop);
    expect(sent.filter((m) => m.by === "owner").every((m) => m.session.epoch <= 3)).toBe(true);
  });

  it("the owner keeps a co-facilitator's live run a guest hands on, over an owner's part its stale copy rejects (PR 17)", async () => {
    // The laptop turned authors off (epoch 3), the co-facilitator started a
    // timer on that (epoch 4), and both left: only Gus holds the record.
    const room = ownerRecord({
      epoch: 4,
      settings: { showAuthors: false },
      timer: aTimer(),
      updatedBy: "cofa",
      updatedAt: 4000,
    });
    // The phone opens with what it saved before either.
    const { channel } = mount({ me: "owner", anchor: "owner", saved: ownerRecord() });
    const gus = sessionPeer("gus", channel, { session: room });
    await run(channel);
    const mine = useBoardSessionStore.getState().session!;
    // The owner's part is its own again (a co-facilitator's record can't
    // change it), past the room's epoch, and the timer runs on for everyone.
    expect(mine).toMatchObject({ updatedBy: "owner", facilitators: ["cofa"], timer: aTimer() });
    expect(mine.epoch).toBeGreaterThan(4);
    expect(gus.session).toEqual(mine);
    // A guest's own live run, with an owner's part it may not make, is never kept.
    const forged = changeSession(
      { ...gus.session!, epoch: 60 },
      { facilitators: ["cofa", "gus"], timer: aTimer({ id: "t-gus", change: "c-gus" }) },
      "gus",
      9000
    );
    gus.sendSession(forged);
    await run(channel, 50);
    expect(useBoardSessionStore.getState().session).toMatchObject({
      epoch: 62,
      facilitators: ["cofa"],
      timer: aTimer(),
    });
  });

  it("the owner's board takes a newer record its cloud copy brings, the live run kept", async () => {
    const { channel } = mount({ me: "owner", anchor: "owner", saved: ownerRecord() });
    await run(channel, 20);
    act(() => void changeBoardSession({ timer: aTimer() }));
    const timerEpoch = useBoardSessionStore.getState().session!.epoch;
    expect(timerEpoch).toBe(3);
    // The laptop's change (epoch 5) lands in the board's saved copy.
    const laptop = savedSession(
      ownerRecord({ epoch: 5, settings: { showAuthors: false }, updatedAt: 4000 })
    );
    act(() => {
      const ws = useWorkspaceStore.getState();
      ws.upsertWhiteboard({ ...ws.whiteboards![0], session: laptop });
    });
    expect(useBoardSessionStore.getState().session).toEqual({
      ...laptop,
      updatedAt: 0,
      timer: aTimer(),
    });
    // This device's next change builds on it, and saves over nothing newer.
    act(() => void changeBoardSession({ facilitators: ["cofa", "sam"] }));
    expect(useWorkspaceStore.getState().whiteboards?.[0]?.session).toMatchObject({
      epoch: 6,
      settings: { showAuthors: false },
      facilitators: ["cofa", "sam"],
    });
    // An older copy changes nothing.
    act(() => {
      const ws = useWorkspaceStore.getState();
      ws.upsertWhiteboard({ ...ws.whiteboards![0], session: savedSession(ownerRecord()) });
    });
    expect(useBoardSessionStore.getState().session).toMatchObject({ epoch: 6 });
  });

  it("the owner saves the lasting part with the board, never the live run", async () => {
    const { channel } = mount({ me: "owner", anchor: "owner" });
    await run(channel, 20);
    act(() => void changeBoardSession({ settings: { showAuthors: false } }));
    const saved = () => useWorkspaceStore.getState().whiteboards?.[0]?.session;
    expect(saved()).toMatchObject({ settings: { showAuthors: false }, epoch: 1 });
    act(() => void changeBoardSession({ timer: aTimer() }));
    // The timer's run is nothing to save.
    expect(saved()).toMatchObject({ epoch: 1 });
    expect(saved()).not.toHaveProperty("timer");
  });
});
