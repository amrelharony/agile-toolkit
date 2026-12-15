/**
 * A dot vote on the stickies (Canvas round 2, PR 15): the board session's
 * vote slot (lib/whiteboard/dot-vote), each person's ballot on its own
 * room event (`whiteboard:ballot`, dot-vote-store, use-canvas-room), and
 * the board's dot buttons, status line and sheet (hooks/use-dot-vote).
 *
 * - What a vote covers is worked out on each client from the board as it
 *   is: a selection, frames (a sticky put into one during the vote joins
 *   it) or the whole board; never someone else's private sticky.
 * - A ballot is read and clamped as it arrives; of each sender's, the
 *   highest seq is kept; one for another vote is dropped.
 * - Before the reveal each person sees their own dots only.
 * - Editors and commenters vote, a viewer only sees the results; a voter
 *   sends at most one ballot a second, again with each heartbeat (not
 *   while hidden) and to a joiner. An old client knows none of it.
 * - The reveal stamps the counts on the stickies: on exactly one client,
 *   as one change and one undo step (three clients in the room).
 * - At 1440 x 900 with a mouse and 375 x 812 on a phone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { useMemo, type Context, type ReactNode } from "react";
import { stubBoardLayout } from "./touch-harness";
import { frameFixture, stickyFixture } from "./object-fixtures";

const wire = vi.hoisted(() => ({ room: null as unknown, ctx: null as unknown }));
// A room from the tree (a client of the three-client room, each in its own
// module graph), else the one set for the test.
vi.mock("@/lib/realtime/use-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/realtime/use-room")>();
  const { createContext, useContext } = await import("react");
  const ctx = createContext<unknown>(null);
  wire.ctx = ctx;
  type UseRoom = typeof actual.useRoom;
  const useRoom = ((...args: Parameters<UseRoom>) => {
    const scoped = useContext(ctx);
    return (scoped ?? wire.room ?? actual.useRoom(...args)) as ReturnType<UseRoom>;
  }) as UseRoom;
  return { ...actual, useRoom };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));

import {
  chooseStamper,
  countedDots,
  dotVoteTurnout,
  newDotVote,
  rankByVotes,
  readBallotMessage,
  readDotVote,
  stampValue,
  stepDots,
  tallyDots,
  topVoted,
  type DotVote,
} from "@/lib/whiteboard/dot-vote";
import {
  myBallot,
  receiveBallot,
  resetDotVoteStoreForTest,
  setDotVoting,
  setMyDots,
  useDotVoteStore,
} from "@/lib/whiteboard/dot-vote-store";
import { defaultSession, validateSession, type WhiteboardSession } from "@/lib/whiteboard/session";
import {
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  receiveBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { describeSelection } from "@/lib/whiteboard/search";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import { FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import {
  dotVoteScopeChoices,
  resolveDotVoteScope,
  stickiesByFrame,
} from "@/app/(tools)/canvas/lib/dot-vote-scope";
import { useBoardSessionHost } from "@/app/(tools)/canvas/hooks/use-board-session";
import {
  STAMP_SETTLE_MS,
  endBoardDotVote,
  openDotVoteSheet,
  revealBoardDotVote,
  startBoardDotVote,
} from "@/app/(tools)/canvas/hooks/use-dot-vote";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import {
  objectMenuFacts,
  objectMenuGroups,
} from "@/app/(tools)/canvas/hooks/use-selection-actions";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  CONNECTOR_BANNER_ABOVE_SLOT,
  CONNECTOR_BANNER_PLACE,
} from "@/app/(tools)/canvas/components/canvas-overlays";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { boardMenuSize } from "@/app/(tools)/canvas/components/board-context-menu";
import { ToolbarTop } from "@/app/(tools)/canvas/components/toolbar-top";
import {
  WORLD_FOOT_PAIR_FIRST_CLASS,
  WORLD_FOOT_TOUCH_HIT_CLASS,
  footTouchHitBox,
} from "@/app/(tools)/canvas/lib/touch-hit";
import { FakeChannel, Peer, SessionPeer, fakeRoom } from "./room-harness";

const BOARD = "board-dot-vote";

const sticky = (id: string, extra: Partial<WhiteboardSticky> = {}) =>
  stickyFixture({
    id,
    boardId: BOARD,
    content: `Idea ${id.toUpperCase()}`,
    x: 0,
    y: 0,
    w: 120,
    h: 120,
    version: 1,
    ...extra,
  }) as WhiteboardObject;

/** Three stickies in a row: a, b, c. */
const three = () => [sticky("a", { x: 0 }), sticky("b", { x: 200 }), sticky("c", { x: 400 })];

/** The owner's record, with `cofa` a co-facilitator. */
const ownerRecord = (extra: Partial<WhiteboardSession> = {}): WhiteboardSession => ({
  ...defaultSession(BOARD, "owner"),
  epoch: 2,
  facilitators: ["cofa"],
  updatedAt: 1000,
  ...extra,
});

/** A vote on the whole board, 3 dots each, stacking, started by the owner. */
const aVote = (extra: Partial<DotVote> = {}): DotVote => ({
  ...newDotVote({ scope: { kind: "board", ids: [] }, budget: 3 }, "owner", "v1"),
  ...extra,
});

const vote = () => useBoardSessionStore.getState().session?.vote;
const board = () => screen.getByRole("application");
const slot = () => screen.getByTestId("board-status-slot");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardSticky
    | undefined;

/** Lets the room's timers run, `ms` in 10 ms steps, delivering what's sent at each. */
async function run(channel: FakeChannel, ms = 400) {
  for (let t = 0; t < ms; t += 10) {
    await act(() => new Promise((r) => setTimeout(r, 10)));
    channel.deliver();
  }
  await act(async () => {});
}

/** The ballots `channel` carried, by sender. */
function ballotsSent(sends: { mock: { calls: unknown[][] } }, from?: string) {
  return sends.mock.calls
    .filter(([by, event]) => event === "whiteboard:ballot" && (from === undefined || by === from))
    .map(([, , payload]) => payload as { by: string; dots: Record<string, number>; seq: number });
}

const peers: SessionPeer[] = [];

function sessionPeer(id: string, channel: FakeChannel, session: WhiteboardSession | null = null) {
  const p = new SessionPeer(id, channel, { boardId: BOARD, anchor: "owner", session });
  peers.push(p);
  return p;
}

beforeEach(() => {
  localStorage.clear();
  dismissBoardNote();
  resetDotVoteStoreForTest();
  useBoardChromeStore.setState({ sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [], whiteboards: [] });
});

afterEach(() => {
  cleanup();
  closeBoardSession(BOARD);
  peers.splice(0).forEach((p) => p.stop());
  wire.room = null;
  resetDotVoteStoreForTest();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ─── What a vote covers ──────────────────────────────────────────────────

describe("what a vote covers", () => {
  // Two frames side by side, a sticky in each, one loose.
  const frameL = frameFixture({
    id: "fL",
    boardId: BOARD,
    label: "Went well",
    x: 0,
    y: 0,
    w: 300,
    h: 300,
  });
  const frameR = frameFixture({
    id: "fR",
    boardId: BOARD,
    label: "To change",
    x: 400,
    y: 0,
    w: 300,
    h: 300,
  });
  const inL = sticky("l", { x: 20, y: 20, w: 100, h: 100 });
  const inR = sticky("r", { x: 420, y: 20, w: 100, h: 100 });
  const loose = sticky("o", { x: 900, y: 900, w: 100, h: 100 });
  const objects = [frameL, frameR, inL, inR, loose] as WhiteboardObject[];

  it("a selection: the stickies it named still on the board", () => {
    const scope = resolveDotVoteScope(
      { kind: "selection", ids: ["l", "o", "gone", "fL"] },
      objects,
      "me"
    );
    expect(Array.from(scope).sort()).toEqual(["l", "o"]);
  });

  it("frames: what they hold now, so a sticky put into one during the vote joins it", () => {
    const frames = { kind: "frames" as const, ids: ["fL"] };
    expect(Array.from(resolveDotVoteScope(frames, objects, "me"))).toEqual(["l"]);
    // The loose one dragged into the left frame: it counts there now.
    const moved = objects.map((o) => (o.id === "o" ? { ...o, x: 150, y: 150 } : o));
    expect(Array.from(resolveDotVoteScope(frames, moved, "me")).sort()).toEqual(["l", "o"]);
    // Out again: it leaves.
    const out = objects.map((o) => (o.id === "l" ? { ...o, x: 1500, y: 0 } : o));
    expect(Array.from(resolveDotVoteScope(frames, out, "me"))).toEqual([]);
  });

  it("the whole board: every sticky", () => {
    expect(resolveDotVoteScope({ kind: "board", ids: [] }, objects, "me").size).toBe(3);
  });

  it("never someone else's private sticky (PR 16's mark), in any scope; one's own counts", () => {
    // PR 16 adds the field; until then it is read loosely.
    const hidden = { ...inR, privateBy: "sam" } as unknown as WhiteboardObject;
    const mine = { ...inL, privateBy: "me" } as unknown as WhiteboardObject;
    const withPrivate = [frameL, frameR, mine, hidden, loose];
    for (const scope of [
      { kind: "board" as const, ids: [] },
      { kind: "selection" as const, ids: ["l", "r"] },
      { kind: "frames" as const, ids: ["fL", "fR"] },
    ]) {
      const ids = resolveDotVoteScope(scope, withPrivate, "me");
      expect(ids.has("r")).toBe(false);
      expect(ids.has("l")).toBe(true);
    }
  });

  it("the sheet's choices: two stickies or more, their frames, the whole board", () => {
    expect(dotVoteScopeChoices(["l"], objects, "me")).toEqual({
      selection: null,
      frames: { ids: ["fL"], count: 1, names: ["Went well"] },
      board: { count: 3 },
    });
    const both = dotVoteScopeChoices(["l", "r"], objects, "me");
    expect(both.selection).toEqual({ ids: ["l", "r"], count: 2 });
    expect(both.frames?.names).toEqual(["Went well", "To change"]);
    // Frames selected on their own.
    expect(dotVoteScopeChoices(["fR"], objects, "me").frames).toEqual({
      ids: ["fR"],
      count: 1,
      names: ["To change"],
    });
  });

  it("Sort by votes lays out each frame's stickies apart from the loose ones", () => {
    expect(stickiesByFrame(["l", "o", "r"], objects)).toEqual([["l"], ["o"], ["r"]]);
  });

  it("is offered on two stickies or more, or frames: Dot vote… in the menus, a viewer's too", () => {
    const facts = objectMenuFacts([inL, inR], false);
    expect(facts.dotVote).toBe(true);
    expect(objectMenuGroups(facts).find((g) => g.id === "vote")?.ids).toEqual(["dotVote"]);
    expect(objectMenuGroups(objectMenuFacts([inL, inR], true)).at(-1)?.ids).toEqual(["dotVote"]);
    expect(objectMenuFacts([frameL], false).dotVote).toBe(true);
    expect(objectMenuFacts([inL], false).dotVote).toBe(false);
  });
});

// ─── The record's vote and the stamp ─────────────────────────────────────

describe("the record's vote", () => {
  it("is read narrowly: a bad budget clamped, a bad one dropped, never saved", () => {
    expect(readDotVote(aVote())).toEqual(aVote());
    expect(readDotVote({ ...aVote(), budget: 50 })?.budget).toBe(10);
    expect(readDotVote({ ...aVote(), budget: 0 })?.budget).toBe(1);
    expect(readDotVote({ ...aVote(), stacking: undefined })?.stacking).toBe(true);
    for (const raw of [null, {}, { ...aVote(), id: "" }, { ...aVote(), scope: { kind: "all" } }]) {
      expect(readDotVote(raw)).toBeUndefined();
    }
    // The record's slot: an older client's loose shape is dropped.
    expect(validateSession({ ...ownerRecord(), vote: aVote() }, BOARD)?.vote).toEqual(aVote());
    expect(validateSession({ ...ownerRecord(), vote: { on: true } }, BOARD)).not.toHaveProperty(
      "vote"
    );
  });

  it("the stamp is an optional whole number to 999 on a sticky, 0 never kept", () => {
    expect(isValidObject(sticky("a", { dotVotes: 7 }))).toBe(true);
    expect(isValidObject(sticky("a"))).toBe(true);
    for (const bad of [-1, 1.5, 1000, Number.NaN]) {
      expect(isValidObject(sticky("a", { dotVotes: bad }))).toBe(false);
    }
    expect(stampValue(0)).toBeUndefined();
    expect(stampValue(4)).toBe(4);
    expect(stampValue(5000)).toBe(999);
  });

  it("a selected sticky says the count it shows: its stamp, or what a vote covering it shows", () => {
    expect(describeSelection([sticky("a", { dotVotes: 5 })])).toBe(
      "Sticky note: Idea A, 5 votes, selected"
    );
    expect(describeSelection([sticky("a", { dotVotes: 1, locked: true })])).toBe(
      "Sticky note: Idea A, 1 vote, locked, selected"
    );
    // A vote covering it, before its reveal: no count; once revealed, the room's.
    expect(describeSelection([sticky("a", { dotVotes: 5 })], null, 0)).toBe(
      "Sticky note: Idea A, selected"
    );
    expect(describeSelection([sticky("a")], "Sam", 3)).toBe(
      "Sticky note: Idea A, 3 votes, by Sam, selected"
    );
  });

  it("names one stamper: the revealer who edits, else the owner here, else the lowest editor facilitator here", () => {
    const base = {
      revealer: "cofa",
      revealerEdits: false,
      owner: "owner",
      present: new Set(["owner", "cofa", "zed", "amy"]),
      facilitators: ["zed", "cofa", "amy"],
      editors: new Set(["zed", "amy"]),
    };
    expect(chooseStamper({ ...base, revealerEdits: true })).toBe("cofa");
    expect(chooseStamper(base)).toBe("owner");
    const away = { ...base, present: new Set(["cofa", "zed", "amy"]) };
    expect(chooseStamper(away)).toBe("amy");
    expect(chooseStamper({ ...away, editors: new Set() })).toBeNull();
  });
});

// ─── Ballots ─────────────────────────────────────────────────────────────

describe("a ballot", () => {
  const msg = (extra: Record<string, unknown> = {}) => ({
    v: 1,
    voteId: "v1",
    by: "sam",
    seq: 5,
    dots: { a: 2 },
    ...extra,
  });

  it("is read and clamped: counts whole, 1 to 10, the rest dropped; a bad one is null", () => {
    expect(readBallotMessage(msg())).toEqual(msg());
    expect(readBallotMessage(msg({ dots: { a: 2.7, b: 40, c: 0, d: -3, e: "2" } }))?.dots).toEqual({
      a: 2,
      b: 10,
    });
    expect(readBallotMessage(msg({ edits: true }))?.edits).toBe(true);
    expect(readBallotMessage(msg({ done: true }))?.done).toBe(true);
    expect(readBallotMessage(msg({ done: "yes" }))).not.toHaveProperty("done");
    const many = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`s${i}`, 1]));
    for (const raw of [
      null,
      msg({ v: 0 }),
      msg({ voteId: "" }),
      msg({ seq: -1 }),
      msg({ seq: 1.5 }),
      msg({ dots: [] }),
      msg({ dots: many }),
    ]) {
      expect(readBallotMessage(raw)).toBeNull();
    }
  });

  it("counts within the vote: the budget in all, the most per sticky, only stickies it covers", () => {
    const scope = new Set(["a", "b", "c"]);
    const stacking = { budget: 3, stacking: true };
    // 5 on a: 3 count. An id outside the vote counts nothing; one not here
    // yet (a sticky still on its way) is kept but not counted.
    expect(Object.fromEntries(countedDots({ a: 5, z: 2 }, stacking, scope))).toEqual({ a: 3 });
    expect(Object.fromEntries(countedDots({ a: 2, b: 2 }, stacking, scope))).toEqual({
      a: 2,
      b: 1,
    });
    // Stacking off: one a sticky.
    expect(
      Object.fromEntries(countedDots({ a: 2, b: 1 }, { budget: 3, stacking: false }, scope))
    ).toEqual({ a: 1, b: 1 });
    // The sticky arrives: its dots count now.
    expect(Object.fromEntries(countedDots({ z: 1 }, stacking, new Set(["z"])))).toEqual({ z: 1 });
  });

  it("steps one dot on or off, never past the budget or the sticky's most", () => {
    const v = { budget: 2, stacking: false };
    const scope = new Set(["a", "b", "c"]);
    expect(stepDots({}, "a", 1, v, scope)).toEqual({ a: 1 });
    expect(stepDots({ a: 1 }, "a", 1, v, scope)).toBeNull();
    expect(stepDots({ a: 1, b: 1 }, "c", 1, v, scope)).toBeNull();
    expect(stepDots({ a: 1, b: 1 }, "a", -1, v, scope)).toEqual({ b: 1 });
    expect(stepDots({}, "a", -1, v, scope)).toBeNull();
    expect(stepDots({}, "out", 1, v, scope)).toBeNull();
  });

  it("is kept by its highest seq per sender; one for another or ended vote is dropped", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    act(() => void changeBoardSession({ vote: aVote() }));
    expect(receiveBallot({ v: 1, voteId: "v1", by: "sam", seq: 5, dots: { a: 2 } })).toBe(true);
    expect(receiveBallot({ v: 1, voteId: "v1", by: "sam", seq: 4, dots: { b: 2 } })).toBe(false);
    expect(receiveBallot({ v: 1, voteId: "v1", by: "sam", seq: 5, dots: { b: 2 } })).toBe(false);
    expect(useDotVoteStore.getState().ballots.get("sam")?.dots).toEqual({ a: 2 });
    expect(receiveBallot({ v: 1, voteId: "v1", by: "sam", seq: 9, dots: { b: 1 } })).toBe(true);
    expect(useDotVoteStore.getState().ballots.get("sam")?.dots).toEqual({ b: 1 });
    expect(receiveBallot({ v: 1, voteId: "old", by: "ana", seq: 9, dots: { a: 1 } })).toBe(false);
    // Ended: the ballots go, and a late one is dropped.
    act(() => void changeBoardSession({ vote: undefined }));
    expect(useDotVoteStore.getState().ballots.size).toBe(0);
    expect(receiveBallot({ v: 1, voteId: "v1", by: "sam", seq: 99, dots: { a: 1 } })).toBe(false);
  });

  it("this person's own comes back after a reload of the tab, for the same vote only", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    act(() => void changeBoardSession({ vote: aVote() }));
    act(() => void setMyDots("owner", { a: 2 }, 5_000));
    act(() => setDotVoting(false, 6_000));
    const sent = myBallot("owner", true);
    expect(sent).toMatchObject({ seq: 6_000, dots: { a: 2 }, done: true });
    // The reload: the store starts empty, the session opens again, the record comes.
    closeBoardSession(BOARD);
    useDotVoteStore.setState({ voteId: null, ballots: new Map(), mySeq: 0, voting: false });
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    act(() => void changeBoardSession({ vote: aVote() }));
    // As the room holds it: the same dots and seq, Done still said.
    expect(myBallot("owner", true)).toEqual(sent);
    expect(useDotVoteStore.getState()).toMatchObject({ mySeq: 6_000, voting: false });
    // Someone else in this tab, or another vote: nothing comes back.
    closeBoardSession(BOARD);
    openBoardSession({ boardId: BOARD, selfId: "sam", anchorOwnerId: "owner" });
    act(() => void receiveBoardSession(ownerRecord({ vote: aVote() }), "owner"));
    expect(vote()?.id).toBe("v1");
    expect(useDotVoteStore.getState().ballots.size).toBe(0);
    closeBoardSession(BOARD);
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    act(() => void changeBoardSession({ vote: aVote({ id: "v2" }) }));
    expect(useDotVoteStore.getState().ballots.size).toBe(0);
    expect(useDotVoteStore.getState().voting).toBe(true);
  });

  it("tallies who voted and each sticky's total; the top 3 takes a tie at the cut", () => {
    const scope = new Set(["a", "b", "c", "d", "e"]);
    const ballots = new Map<string, { dots: Record<string, number> }>([
      ["sam", { dots: { a: 2, b: 1 } }],
      ["ana", { dots: { b: 1, c: 1, d: 1 } }],
      ["kim", { dots: {} }],
      ["out", { dots: { z: 3 } }],
    ]);
    const { totals, voters } = tallyDots(ballots, { budget: 3, stacking: true }, scope);
    expect(Object.fromEntries(totals)).toEqual({ a: 2, b: 2, c: 1, d: 1 });
    expect(Array.from(voters).sort()).toEqual(["ana", "sam"]);
    const ranked = rankByVotes(["e", "d", "c", "b", "a"], totals);
    // Most first, a tie in the order given; none for no votes.
    expect(ranked).toEqual(["b", "a", "d", "c"]);
    expect(topVoted(ranked, totals, 3)).toEqual(["b", "a", "d", "c"]);
    expect(topVoted(["b", "a"], totals, 3)).toEqual(["b", "a"]);
  });

  it("counts who voted of those who can: Done or every dot placed, never a viewer", () => {
    const scope = new Set(["a", "b", "c"]);
    const v = { budget: 3, stacking: true };
    const ballots = new Map<string, { dots: Record<string, number>; done?: boolean }>([
      // Every dot placed.
      ["sam", { dots: { a: 2, b: 1 } }],
      // 1 of 3 placed, still choosing.
      ["ana", { dots: { c: 1 } }],
      // Done with 2.
      ["kim", { dots: { a: 2 }, done: true }],
      // Heartbeat only: a voter who hasn't placed one yet.
      ["lee", { dots: {} }],
      // Gone without voting: not waited for.
      ["gone", { dots: { a: 1 } }],
      // Gone after voting: their dots count.
      ["left", { dots: {}, done: true }],
    ]);
    // Here: a viewer (no ballot, never waited for) too.
    const present = new Set(["owner", "sam", "ana", "kim", "lee", "viewer"]);
    expect(dotVoteTurnout(ballots, v, scope, { present, self: "owner" })).toEqual({
      voted: 3,
      of: 6,
    });
    // A facilitator who doesn't vote isn't one of them.
    expect(dotVoteTurnout(ballots, v, scope, { present, self: null }).of).toBe(5);
    // Stacking off with 2 stickies: 2 dots is all that can be placed.
    const two = new Set(["a", "b"]);
    const off = { budget: 3, stacking: false };
    const placed = new Map([["sam", { dots: { a: 1, b: 1 } }]]);
    expect(dotVoteTurnout(placed, off, two, { present: new Set(["sam"]) })).toEqual({
      voted: 1,
      of: 1,
    });
  });
});

// ─── In the room ─────────────────────────────────────────────────────────

/** The real canvas room on a fake wire, as `me`. */
function mountRoom(me: string, opts: { readOnly?: boolean; canVote?: boolean } = {}) {
  vi.stubGlobal("requestAnimationFrame", undefined);
  const channel = new FakeChannel();
  const sends = vi.spyOn(channel, "send");
  wire.room = fakeRoom(channel, me);
  useWorkspaceStore.setState({
    whiteboardObjects: structuredClone(three()),
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
  renderHook(() => {
    useCanvasRoom({ roomId: BOARD, boardId: BOARD, ...opts });
    useBoardSessionHost({ boardId: BOARD, selfId: me, anchorOwnerId: "owner" });
  });
  return { channel, sends };
}

/** The owner on the wire, its record holding a running vote, sent. */
async function ownerWithVote(channel: FakeChannel, v: DotVote = aVote()) {
  const owner = sessionPeer("owner", channel, ownerRecord({ vote: v }));
  owner.sendSession();
  await run(channel, 30);
  return owner;
}

describe("in the room", () => {
  it("a commenter votes: a burst of dots goes as one ballot a second, the last dots in it", async () => {
    const { channel, sends } = mountRoom("cora", { readOnly: true, canVote: true });
    await ownerWithVote(channel);
    expect(vote()?.id).toBe("v1");
    // Its empty ballot went as it saw the vote (PR 17): a second on, dots.
    expect(ballotsSent(sends, "cora").map((b) => b.dots)).toEqual([{}]);
    await run(channel, 1_000);
    sends.mockClear();
    act(() => {
      setMyDots("cora", { a: 1 });
      setMyDots("cora", { a: 2 });
      setMyDots("cora", { a: 2, b: 1 });
    });
    await run(channel, 100);
    expect(ballotsSent(sends, "cora").map((b) => b.dots)).toEqual([{ a: 1 }]);
    await run(channel, 1_000);
    const sent = ballotsSent(sends, "cora");
    expect(sent.map((b) => b.dots)).toEqual([{ a: 1 }, { a: 2, b: 1 }]);
    expect(sent[1].seq).toBeGreaterThan(sent[0].seq);
    // A commenter's says it doesn't edit (the reveal's stamper).
    expect(sent[0]).not.toHaveProperty("edits");
  });

  it("a voter sends its ballot again with each heartbeat, not while the tab is hidden", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { channel, sends } = mountRoom("eve");
    await ownerWithVote(channel);
    // Past the empty ballot it sent as it saw the vote (PR 17).
    await run(channel, 1_000);
    sends.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    await run(channel, 30);
    // No dots yet: an empty one, saying this editor can edit.
    expect(ballotsSent(sends, "eve")).toEqual([
      expect.objectContaining({ voteId: "v1", by: "eve", dots: {}, edits: true }),
    ]);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    await run(channel, 30);
    expect(ballotsSent(sends, "eve")).toHaveLength(1);
    hidden.mockRestore();
  });

  it("a voter sends an empty ballot as it first sees a vote, so a facilitator counts them at once (PR 17)", async () => {
    const { channel, sends } = mountRoom("eve");
    await ownerWithVote(channel);
    // No heartbeat yet, no dot placed: one empty ballot, its seq on.
    const sent = ballotsSent(sends, "eve");
    expect(sent).toEqual([
      expect.objectContaining({ voteId: "v1", by: "eve", dots: {}, edits: true }),
    ]);
    expect(sent[0].seq).toBeGreaterThan(0);
    // The facilitator's "N of M voted" has Eve among those it waits for.
    const ballots = new Map([["eve", { dots: sent[0].dots }]]);
    const scope = new Set(["a", "b", "c"]);
    expect(
      dotVoteTurnout(ballots, aVote(), scope, { present: new Set(["eve"]), self: "owner" })
    ).toEqual({ voted: 0, of: 2 });
    // Seen again (its record re-sent), nothing more.
    sends.mockClear();
    await run(channel, 1_100);
    expect(ballotsSent(sends, "eve")).toEqual([]);
  });

  it("a facilitator who starts a vote sends its record first, then its empty ballot (PR 17)", async () => {
    const { channel, sends } = mountRoom("cofa");
    const owner = sessionPeer("owner", channel, ownerRecord());
    owner.sendSession();
    await run(channel, 30);
    act(() => void changeBoardSession({ vote: aVote({ id: "v2" }) }));
    await run(channel, 30);
    const order = sends.mock.calls
      .filter(([by]) => by === "cofa")
      .map(([, event, payload]) =>
        event === "whiteboard:session"
          ? (payload as { session: WhiteboardSession }).session.vote?.id
            ? "record"
            : "other"
          : event === "whiteboard:ballot"
            ? "ballot"
            : "other"
      )
      .filter((e) => e !== "other");
    expect(order).toEqual(["record", "ballot"]);
    // A peer that learns of the vote from that record took the ballot.
    expect(ballotsSent(sends, "cofa")[0]).toMatchObject({ voteId: "v2", dots: {} });
  });

  it("a voter sends its ballot to a joiner, after the record has gone", async () => {
    const { channel, sends } = mountRoom("cora", { readOnly: true, canVote: true });
    await ownerWithVote(channel);
    act(() => void setMyDots("cora", { c: 1 }));
    await run(channel, 1_100);
    sends.mockClear();
    const gus = sessionPeer("gus", channel);
    gus.join();
    await run(channel, 300);
    expect(ballotsSent(sends, "cora")).toEqual([]);
    // Its answer waits 400 ms past the join's own (643 ms in all, for
    // these two), then the ballot's 1 s gap since its last one: sent
    // just before Gus joined, that ends about 900 ms after the join.
    // `run` counts 10 ms steps of real time, at least that long each.
    await run(channel, 800);
    expect(ballotsSent(sends, "cora").map((b) => b.dots)).toEqual([{ c: 1 }]);
  });

  it("a viewer takes ballots in and sends none, not even to a joiner", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { channel, sends } = mountRoom("vic", { readOnly: true, canVote: false });
    await ownerWithVote(channel);
    channel.send("cora", "whiteboard:ballot", {
      v: 1,
      voteId: "v1",
      by: "cora",
      seq: 3,
      dots: { a: 1 },
    });
    await run(channel, 30);
    expect(useDotVoteStore.getState().ballots.get("cora")?.dots).toEqual({ a: 1 });
    sessionPeer("gus", channel).join();
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    await run(channel, 900);
    expect(ballotsSent(sends, "vic")).toEqual([]);
  });

  it("an old client ignores ballots: its board and its answers are as they were", async () => {
    const { channel } = mountRoom("cora", { readOnly: true, canVote: true });
    const start = three();
    const old = new Peer("old", channel, "old", start);
    await ownerWithVote(channel);
    act(() => void setMyDots("cora", { a: 2 }));
    channel.send("sam", "whiteboard:ballot", {
      v: 1,
      voteId: "v1",
      by: "sam",
      seq: 1,
      dots: { b: 1 },
    });
    await run(channel, 1_100);
    expect(old.objects).toEqual(start);
    expect(channel.patches.filter((p) => p.from === "old")).toEqual([]);
    // Its own edits still reach the room as ever.
    old.update("c", { x: 444 });
    await run(channel, 30);
    expect(find("c")?.x).toBe(444);
  });
});

// ─── On the board ────────────────────────────────────────────────────────

function stubMedia(match: (query: string) => boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: match(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList
  );
}

function setScreen(w: number, h: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: h });
}

describe("on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      presentationFrameIndex: null,
      followUserId: null,
      drag: null,
      resize: null,
      rotation: null,
      marquee: null,
      drawing: null,
      tagFilter: [],
    });
  });
  afterEach(() => restoreLayout());

  /** The board on a fake room, as its owner, or a guest of the owner on it. */
  function openBoard(
    opts: {
      as?: "owner" | "cora" | "vic" | "eve";
      bottomRow?: boolean;
      objects?: WhiteboardObject[];
    } = {}
  ) {
    const me = opts.as ?? "owner";
    // Frames as timeouts: the bottom row's focus waits for one.
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now()), 0)
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    const channel = new FakeChannel();
    const sends = vi.spyOn(channel, "send");
    wire.room = fakeRoom(channel, me);
    useWorkspaceStore.setState({
      whiteboardObjects: opts.objects ?? three(),
      whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
    });
    const guest = me !== "owner";
    render(
      <BoardPortalHost>
        {guest ? (
          // Eve: a guest who edits.
          <WhiteboardCanvas
            boardId={BOARD}
            isGuest
            ownerId="owner"
            readOnly={me !== "eve"}
            canComment={me === "cora"}
          />
        ) : (
          <WhiteboardCanvas boardId={BOARD} />
        )}
        {opts.bottomRow && (
          <BoardBottomRow side="right">
            <BottomRowBar
              role={
                me === "owner" || me === "eve" ? "editor" : me === "cora" ? "commenter" : "viewer"
              }
            />
          </BoardBottomRow>
        )}
      </BoardPortalHost>
    );
    return { channel, sends };
  }

  describe("at 1440 x 900, with a mouse", () => {
    beforeEach(() => {
      setScreen(1440, 900);
      stubMedia((q) => q === "(pointer: fine)" || q === "(orientation: landscape)");
    });

    it("a facilitator starts one on two stickies from their menu, in the Dot vote sheet", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => useCanvasStore.getState().setSelection(["a", "b"]));
      fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", { name: "Dot vote…" })
      );
      const sheet = screen.getByTestId("dot-vote-sheet");
      expect(sheet).toHaveAttribute("data-sheet-placement", "panel");
      expect(within(sheet).getByRole("radio", { name: /^Selection/ })).toBeChecked();
      expect(within(sheet).getByRole("radio", { name: /^Whole board/ })).not.toBeChecked();
      fireEvent.click(within(sheet).getByRole("button", { name: "More dots" }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Several dots on one sticky" }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Start for everyone" }));
      expect(vote()).toMatchObject({
        scope: { kind: "selection", ids: ["a", "b"] },
        budget: 4,
        stacking: false,
        revealed: false,
        startedBy: "owner",
      });
      expect(screen.queryByTestId("dot-vote-sheet")).toBeNull();
      // Dot buttons on the two it covers only.
      expect(
        within(objectEl("a")).getByRole("button", {
          name: "0 of your dots on Idea A, add one, 4 left",
        })
      ).toBeTruthy();
      expect(within(objectEl("c")).queryByRole("button", { name: /dot/ })).toBeNull();
    });

    it("a click adds a dot, Shift-click or − takes one off; the slot counts who voted, with Reveal", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      const add = () =>
        within(objectEl("a")).getByRole("button", { name: / of your dots on Idea A, add one/ });
      expect(add()).toHaveAccessibleName("0 of your dots on Idea A, add one, 3 left");
      expect(add()).toHaveTextContent("●0");
      expect(add()).toHaveAttribute("data-board-control");
      fireEvent.click(add());
      fireEvent.click(add());
      expect(add()).toHaveAccessibleName("2 of your dots on Idea A, add one, 1 left");
      expect(add()).toHaveTextContent("●2");
      // Another note's says the dots left too.
      expect(
        within(objectEl("b")).getByRole("button", {
          name: "0 of your dots on Idea B, add one, 1 left",
        })
      ).toBeTruthy();
      fireEvent.click(add(), { shiftKey: true });
      expect(add()).toHaveTextContent("●1");
      fireEvent.click(
        within(objectEl("a")).getByRole("button", { name: "Take a dot off Idea A, 1 on it" })
      );
      expect(add()).toHaveTextContent("●0");
      expect(within(objectEl("a")).queryByRole("button", { name: /^Take a dot off/ })).toBeNull();
      // The press is the button's: the note isn't selected.
      expect(useCanvasStore.getState().selection).toEqual([]);
      fireEvent.click(add());
      expect(slot()).toHaveAttribute("data-status", "dotVote");
      // One of three placed: not voted yet; every dot placed, voted.
      expect(slot()).toHaveTextContent("0/1 voted · 2 left");
      fireEvent.click(add());
      fireEvent.click(add());
      expect(slot()).toHaveTextContent("1/1 voted · 0 left");
      expect(within(slot()).getByRole("button", { name: "Reveal everyone's votes" })).toBeTruthy();
    });

    it("Tab walks each sticky's dot buttons in turn, the selection following; the board's keys stay off them", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      const add = (id: string) =>
        within(objectEl(id)).getByRole("button", { name: / of your dots on .*, add one/ });
      const take = (id: string) =>
        within(objectEl(id)).getByRole("button", { name: /^Take a dot off/ });
      const tab = (shiftKey = false) =>
        act(() => void fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey }));
      const selected = () => useCanvasStore.getState().selection;
      // Out of the page's own Tab order: the board's Tab reaches them.
      expect(add("a")).toHaveAttribute("tabindex", "-1");
      act(() => useCanvasStore.getState().setSelection(["a"]));
      board().focus();
      tab();
      expect(document.activeElement).toBe(add("a"));
      expect(selected()).toEqual(["a"]);
      // On to the next sticky: it is selected, and its add button has focus.
      tab();
      expect(selected()).toEqual(["b"]);
      expect(document.activeElement).toBe(add("b"));
      fireEvent.click(add("b"));
      // Its "−" next, then the sticky after it.
      tab();
      expect(document.activeElement).toBe(take("b"));
      expect(selected()).toEqual(["b"]);
      tab();
      expect(selected()).toEqual(["c"]);
      expect(document.activeElement).toBe(add("c"));
      // Back: the last of the one before.
      tab(true);
      expect(selected()).toEqual(["b"]);
      expect(document.activeElement).toBe(take("b"));
      tab(true);
      expect(document.activeElement).toBe(add("b"));
      // Delete and the arrows do nothing on a dot button.
      fireEvent.keyDown(add("b"), { key: "Delete" });
      fireEvent.keyDown(add("b"), { key: "ArrowRight" });
      expect(find("b")).toBeDefined();
      expect(find("b")?.x).toBe(200);
      // Escape: the board, the sticky still selected; Tab goes back in.
      fireEvent.keyDown(add("b"), { key: "Escape" });
      expect(document.activeElement).toBe(board());
      expect(selected()).toEqual(["b"]);
      tab();
      expect(document.activeElement).toBe(add("b"));
      // A click on another sticky's button leaves the selection; Tab goes on from that sticky.
      act(() => add("a").focus());
      tab();
      expect(selected()).toEqual(["b"]);
      expect(document.activeElement).toBe(add("b"));
      // Past the last: the selection goes, and focus is the board's to pass on.
      act(() => add("c").focus());
      tab();
      expect(selected()).toEqual([]);
      expect(document.activeElement).toBe(board());
    });

    it("Tab to a sticky off the board lands on its dot buttons once the pan draws them", async () => {
      const { channel } = openBoard({ objects: [...three(), sticky("d", { x: 3000 })] });
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      const add = (id: string) =>
        within(objectEl(id)).getByRole("button", { name: / of your dots on .*, add one/ });
      // Past the board's edge: not drawn until it is selected.
      expect(objectEl("d")).toBeNull();
      act(() => useCanvasStore.getState().setSelection(["c"]));
      act(() => add("c").focus());
      act(() => void fireEvent.keyDown(add("c"), { key: "Tab" }));
      expect(useCanvasStore.getState().selection).toEqual(["d"]);
      expect(document.activeElement).toBe(add("d"));
    });

    it("a Tab's landing on dot buttons never waits for a vote to start or a zoom in", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      const tab = () => act(() => void fireEvent.keyDown(board(), { key: "Tab" }));
      // No vote: Tab selects a sticky, which has no dot buttons.
      board().focus();
      tab();
      expect(useCanvasStore.getState().selection).toEqual(["a"]);
      expect(document.activeElement).toBe(board());
      // A vote starts later: its buttons come, and focus stays on the board,
      // where Delete still deletes and Enter still edits.
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      expect(
        within(objectEl("a")).getByRole("button", { name: / of your dots on Idea A, add one/ })
      ).toBeTruthy();
      expect(document.activeElement).toBe(board());
      // Zoomed out too far for the buttons: Tab selects the next sticky,
      // and zooming back in draws them without moving focus.
      act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.1 }));
      expect(within(objectEl("b")).queryByRole("button", { name: /dot/ })).toBeNull();
      tab();
      expect(useCanvasStore.getState().selection).toEqual(["b"]);
      expect(document.activeElement).toBe(board());
      act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 1 }));
      expect(
        within(objectEl("b")).getByRole("button", { name: / of your dots on Idea B, add one/ })
      ).toBeTruthy();
      expect(document.activeElement).toBe(board());
    });

    it("focus on a dot button never falls to the page as it goes", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      const add = () =>
        within(objectEl("a")).getByRole("button", { name: / of your dots on .*, add one/ });
      fireEvent.click(add());
      const take = within(objectEl("a")).getByRole("button", { name: /^Take a dot off/ });
      act(() => take.focus());
      fireEvent.click(take);
      // The last dot off: "−" goes, and focus is on the add button.
      expect(within(objectEl("a")).queryByRole("button", { name: /^Take a dot off/ })).toBeNull();
      expect(document.activeElement).toBe(add());
      // The reveal takes the buttons away: focus goes to the board.
      act(() => void revealBoardDotVote(true));
      expect(within(objectEl("a")).queryByRole("button", { name: /dot/ })).toBeNull();
      expect(document.activeElement).toBe(board());
    });

    it("the board never stays scrolled: focus past its edge can't shift what it draws", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      const viewport = board();
      const scrolled = { left: 0, top: 0 };
      Object.defineProperty(viewport, "scrollLeft", {
        configurable: true,
        get: () => scrolled.left,
        set: (v: number) => void (scrolled.left = v),
      });
      Object.defineProperty(viewport, "scrollTop", {
        configurable: true,
        get: () => scrolled.top,
        set: (v: number) => void (scrolled.top = v),
      });
      scrolled.left = 120;
      scrolled.top = 40;
      fireEvent.scroll(viewport);
      expect(scrolled).toEqual({ left: 0, top: 0 });
    });

    it("hides the room's dots until the reveal, then shows every count and stamps it", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      await run(channel, 30);
      channel.send("sam", "whiteboard:ballot", {
        v: 1,
        voteId: vote()!.id,
        by: "sam",
        seq: 1,
        dots: { b: 2 },
        done: true,
      });
      await run(channel, 30);
      expect(
        within(objectEl("b")).getByRole("button", { name: / of your dots on Idea B, add one/ })
      ).toHaveTextContent("●0");
      expect(within(objectEl("b")).queryByRole("img", { name: /votes?$/ })).toBeNull();
      expect(slot()).toHaveTextContent("1/2 voted · 3 left");
      // Selected before the reveal, a sticky says no count: the dots there are mine.
      const liveRegion = () => board().querySelector('[role="status"]') as HTMLElement;
      act(() => useCanvasStore.getState().setSelection(["b"]));
      expect(liveRegion()).toHaveTextContent(/^Sticky note: Idea B, selected$/);
      fireEvent.click(within(slot()).getByRole("button", { name: "Reveal everyone's votes" }));
      expect(vote()).toMatchObject({ revealed: true, stamper: "owner" });
      expect(within(objectEl("b")).getByRole("img", { name: "2 votes" })).toHaveTextContent("●2");
      // Once revealed, it says its count.
      act(() => useCanvasStore.getState().setSelection([]));
      act(() => useCanvasStore.getState().setSelection(["b"]));
      expect(liveRegion()).toHaveTextContent("Sticky note: Idea B, 2 votes, selected");
      expect(within(objectEl("b")).queryByRole("button", { name: /dot/ })).toBeNull();
      expect(slot()).toHaveTextContent("Votes revealed");
      await run(channel, STAMP_SETTLE_MS + 200);
      expect(find("b")?.dotVotes).toBe(2);
      expect(find("a")).not.toHaveProperty("dotVotes");
      expect(vote()?.stamped).toBe(true);
      // Results: the sheet's sort, top 3 and Retro actions (the owner's own board).
      fireEvent.click(within(slot()).getByRole("button", { name: /^Results/ }));
      const sheet = screen.getByTestId("dot-vote-sheet");
      expect(sheet).toHaveTextContent("End keeps each sticky's count on it");
      expect(within(sheet).getByRole("button", { name: "Sort by votes" })).toBeTruthy();
      expect(within(sheet).getByRole("button", { name: "Top 3 → Retro actions" })).toBeTruthy();
      fireEvent.click(within(sheet).getByRole("button", { name: "Select top 3" }));
      expect(useCanvasStore.getState().selection).toEqual(["b"]);
      await act(async () => {});
      expect(getBoardNote()?.text).toBe("Only 1 sticky has votes");
    });

    it("End right after the reveal still keeps each sticky's count, stamped once", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      await run(channel, 30);
      channel.send("sam", "whiteboard:ballot", {
        v: 1,
        voteId: vote()!.id,
        by: "sam",
        seq: 1,
        dots: { b: 2, c: 1 },
      });
      await run(channel, 30);
      fireEvent.click(within(slot()).getByRole("button", { name: "Reveal everyone's votes" }));
      fireEvent.click(within(slot()).getByRole("button", { name: /^Results/ }));
      fireEvent.click(
        within(screen.getByTestId("dot-vote-sheet")).getByRole("button", { name: "End" })
      );
      expect(vote()).toBeUndefined();
      await run(channel, 30);
      expect(find("b")?.dotVotes).toBe(2);
      expect(find("c")?.dotVotes).toBe(1);
      expect(find("a")).not.toHaveProperty("dotVotes");
      // Once: nothing more as the reveal's moment passes.
      const version = find("b")!.version;
      await run(channel, STAMP_SETTLE_MS + 200);
      expect(find("b")?.version).toBe(version);
      expect(vote()).toBeUndefined();
    });

    it("its setup keeps focus at the steppers' ends, and each opening starts on its selection", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => useCanvasStore.getState().setSelection(["a", "b"]));
      act(() => openDotVoteSheet());
      let sheet = screen.getByTestId("dot-vote-sheet");
      const dots = () => sheet.querySelector("output")?.textContent;
      const more = within(sheet).getByRole("button", { name: "More dots" });
      act(() => more.focus());
      for (let i = 0; i < 9; i += 1) fireEvent.click(more);
      expect(dots()).toBe("10");
      // At its end: dimmed and a no-op, never disabled, so focus stays on it.
      expect(more).toHaveAttribute("aria-disabled", "true");
      expect(more).toBeEnabled();
      expect(document.activeElement).toBe(more);
      fireEvent.click(more);
      expect(dots()).toBe("10");
      const fewer = within(sheet).getByRole("button", { name: "Fewer dots" });
      for (let i = 0; i < 9; i += 1) fireEvent.click(fewer);
      expect(dots()).toBe("1");
      expect(fewer).toHaveAttribute("aria-disabled", "true");
      expect(more).not.toHaveAttribute("aria-disabled");
      // Whole board picked, then the sheet put away: the next opening, on
      // the same two stickies, starts on them again.
      fireEvent.click(within(sheet).getByRole("radio", { name: /^Whole board/ }));
      expect(within(sheet).getByRole("radio", { name: /^Whole board/ })).toBeChecked();
      act(() => useBoardChromeStore.getState().closeSheet("dotVote"));
      act(() => openDotVoteSheet());
      sheet = screen.getByTestId("dot-vote-sheet");
      expect(within(sheet).getByRole("radio", { name: /^Selection/ })).toBeChecked();
    });

    it("once revealed, the sheet says End clears the counts when nobody here can keep them", async () => {
      // A commenter the owner made co-facilitator, the owner gone: the
      // reveal named no stamper.
      const { channel } = openBoard({ as: "cora" });
      const owner = sessionPeer("owner", channel, ownerRecord({ facilitators: ["cora"] }));
      owner.sendSession({
        ...ownerRecord({ facilitators: ["cora"], vote: aVote({ revealed: true }) }),
        updatedAt: 2000,
      });
      await run(channel, 30);
      act(() => openDotVoteSheet());
      const sheet = screen.getByTestId("dot-vote-sheet");
      expect(sheet).toHaveTextContent("End clears the counts: nobody here can save them");
      expect(sheet).not.toHaveTextContent("End keeps each sticky's count");
    });

    it("refuses a new vote while private writing is on, with a board note", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => void changeBoardSession({ privateWriting: { id: "w1", startedBy: "owner" } }));
      act(() => openDotVoteSheet());
      await act(async () => {});
      expect(useBoardChromeStore.getState().sheet).toBeNull();
      expect(getBoardNote()?.text).toBe("Reveal the private notes first");
      expect(
        startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      ).toBe(false);
      expect(vote()).toBeUndefined();
    });

    it("the connector's banner shows just above the vote while the tool is armed, the vote's button still there (PR 17)", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      expect(slot()).toHaveAttribute("data-status", "dotVote");
      act(() => useCanvasStore.getState().setTool("connector"));
      const banner = screen.getByTestId("connector-banner");
      expect(banner).toHaveTextContent("Click the source object, then click the target");
      // Above the slot, never in its place: Reveal is the vote's way on.
      expect(banner.className).toContain(CONNECTOR_BANNER_ABOVE_SLOT);
      expect(banner.className).not.toContain(CONNECTOR_BANNER_PLACE);
      expect(slot()).toHaveAttribute("data-status", "dotVote");
      fireEvent.click(within(slot()).getByRole("button", { name: /^Reveal/ }));
      await run(channel, 30);
      expect(vote()?.revealed).toBe(true);
      expect(slot()).toHaveAttribute("data-status", "dotVote");
      expect(within(slot()).getByRole("button", { name: /^Results/ })).toBeInTheDocument();
      expect(screen.getByTestId("connector-banner")).toBeInTheDocument();
      act(() => useCanvasStore.getState().setTool("select"));
      expect(screen.queryByTestId("connector-banner")).toBeNull();
      expect(slot()).toHaveAttribute("data-status", "dotVote");
    });

    it("the connector's banner takes the slot's place again once the vote ends", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      act(() => useCanvasStore.getState().setTool("connector"));
      act(() => void endBoardDotVote());
      await run(channel, 30);
      expect(screen.queryByTestId("board-status-slot")).toBeNull();
      expect(screen.getByTestId("connector-banner").className).toContain(CONNECTOR_BANNER_PLACE);
    });

    it("Dot vote… from the object menu or the bar's ⋯ leaves focus in the sheet", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => useCanvasStore.getState().setSelection(["a", "b"]));
      fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", { name: "Dot vote…" })
      );
      let sheet = screen.getByTestId("dot-vote-sheet");
      // Past the menu's own focus move, made a moment after it closes.
      await run(channel, 30);
      expect(sheet.contains(document.activeElement)).toBe(true);
      act(() => useBoardChromeStore.getState().closeSheet("dotVote"));
      await run(channel, 30);

      // The bar's ⋯, a modal menu: its trap holds focus as the row runs.
      const bar = screen.getByRole("toolbar", { name: "Object properties" });
      fireEvent.pointerDown(within(bar).getByRole("button", { name: "More options" }), {
        button: 0,
        ctrlKey: false,
        pointerType: "mouse",
      });
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", { name: "Dot vote…" })
      );
      await run(channel, 30);
      sheet = screen.getByTestId("dot-vote-sheet");
      expect(document.activeElement).toBe(
        within(sheet).getByRole("button", { name: "Close dot vote" })
      );
      // And it goes back to the board as the sheet closes.
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      await run(channel, 30);
      expect(screen.queryByTestId("dot-vote-sheet")).toBeNull();
      expect(document.activeElement).toBe(board());
    });

    it("the board's own menu has Dot vote… for its facilitators, under Session timer…", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
      const rows = within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((r) => r.textContent);
      expect(rows[rows.indexOf("Session timer…") + 1]).toBe("Dot vote…");
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", { name: "Dot vote…" })
      );
      expect(
        within(screen.getByTestId("dot-vote-sheet")).getByRole("radio", { name: /^Whole board/ })
      ).toBeChecked();
      // Measured for where it opens: one separator, a row each.
      expect(boardMenuSize("editor", { sessionTimer: true, dotVote: true }).height).toBe(
        boardMenuSize("editor").height + 9 + 44 + 44
      );
    });

    it("the board toolbar's Board menu has Dot vote…, a facilitator's only", async () => {
      openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
      render(<ToolbarTop />);
      fireEvent.pointerDown(screen.getByRole("button", { name: "Board" }), {
        button: 0,
        pointerType: "mouse",
      });
      act(() => {
        fireEvent.click(screen.getByRole("menuitem", { name: "Dot vote…" }));
      });
      // Once the menu has gone (its close is a timeout).
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(useBoardChromeStore.getState().sheet).toBe("dotVote");
      cleanup();
      closeBoardSession(BOARD);
      openBoardSession({ boardId: BOARD, selfId: "gus", anchorOwnerId: "owner" });
      render(<ToolbarTop />);
      fireEvent.pointerDown(screen.getByRole("button", { name: "Board" }), {
        button: 0,
        pointerType: "mouse",
      });
      expect(screen.queryByRole("menuitem", { name: "Dot vote…" })).toBeNull();
    });

    it("a guest who doesn't run the board has no Dot vote… and no sheet", async () => {
      const { channel } = openBoard({ as: "cora" });
      await ownerWithVote(channel);
      act(() => useBoardChromeStore.getState().openSheet("dotVote"));
      expect(screen.queryByTestId("dot-vote-sheet")).toBeNull();
      fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
      expect(
        within(screen.getByRole("menu")).queryByRole("menuitem", { name: "Dot vote…" })
      ).toBeNull();
    });
  });

  describe("on a phone, 375 x 812", () => {
    beforeEach(() => {
      localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
      setScreen(375, 812);
      stubMedia((q) => q === "(pointer: coarse)");
    });

    it("voting is a mode: the selection bar steps aside until Done, the slot has the status", async () => {
      const { channel } = openBoard({ as: "eve", bottomRow: true });
      const owner = sessionPeer("owner", channel, ownerRecord());
      await run(channel, 30);
      act(() => useCanvasStore.getState().setSelection(["a"]));
      expect(screen.getByTestId("selection-action-bar")).toBeTruthy();
      owner.sendSession({ ...ownerRecord({ vote: aVote() }), updatedAt: 2000 });
      await run(channel, 30);
      expect(screen.queryByTestId("selection-action-bar")).toBeNull();
      expect(screen.getByTestId("thumb-dock")).toBeTruthy();
      expect(slot()).toHaveAttribute("data-status", "dotVote");
      fireEvent.click(within(slot()).getByRole("button", { name: "Done voting" }));
      expect(screen.getByTestId("selection-action-bar")).toBeTruthy();
    });

    it("a facilitator keeps the selection bar while the room votes; the slot has Reveal", async () => {
      const { channel } = openBoard({ bottomRow: true });
      await run(channel, 30);
      act(() => useCanvasStore.getState().setSelection(["a"]));
      expect(screen.getByTestId("selection-action-bar")).toBeTruthy();
      act(
        () =>
          void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
      );
      expect(screen.getByTestId("selection-action-bar")).toBeTruthy();
      expect(slot()).toHaveAttribute("data-status", "dotVote");
      expect(slot()).toHaveTextContent("0/1 voted · 3 left");
      expect(within(slot()).getByRole("button", { name: "Reveal everyone's votes" })).toBeTruthy();
      // A fingertip's 44 px for each dot button, at any zoom, grown into
      // its own note: to the left, and never more than its 12 px inset
      // under it, so never out over the next note.
      const add = within(objectEl("a")).getByRole("button", {
        name: / of your dots on Idea A, add one/,
      });
      expect(add).toHaveClass(...WORLD_FOOT_TOUCH_HIT_CLASS.split(" "));
      expect(add).toHaveClass(
        "pointer-coarse:before:right-0",
        "pointer-coarse:before:bottom-[max(-12px,(100%_-_max(100%,44px/var(--board-zoom,1)))/2)]",
        "pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))]",
        "pointer-coarse:before:w-[max(100%,44px/var(--board-zoom,1))]"
      );
      fireEvent.click(add);
      const take = within(objectEl("a")).getByRole("button", {
        name: "Take a dot off Idea A, 1 on it",
      });
      // With "−" beside it, it still grows left, never right past the note's edge.
      expect(add).toHaveClass(...WORLD_FOOT_TOUCH_HIT_CLASS.split(" "));
      expect(add.className).not.toContain("left-[-2px]");
      // "−" grows left from half the gap, over the add button's growth.
      expect(take).toHaveClass(...WORLD_FOOT_PAIR_FIRST_CLASS.split(" "));
      expect(take.style.zIndex).toBe("1");
      // A finger's handles give way to where both take presses.
      expect(footTouchHitBox({ x: 100, y: 100, w: 36, h: 11 }, 6)).toEqual({
        x: 48,
        y: 73,
        w: 88,
        h: 44,
      });
    });

    it("two stickies' More sheet has Dot vote…, which opens its sheet", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => useCanvasStore.getState().setSelection(["a", "b"]));
      act(() => useBoardChromeStore.getState().openSheet("more"));
      fireEvent.click(
        within(screen.getByTestId("more-sheet")).getByRole("button", { name: "Dot vote…" })
      );
      const sheet = screen.getByTestId("dot-vote-sheet");
      expect(within(sheet).getByRole("radio", { name: /^Selection/ })).toBeChecked();
    });

    it("its setup is a sheet from the bottom, every control 44 px", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => openDotVoteSheet());
      const sheet = screen.getByTestId("dot-vote-sheet");
      expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
      for (const name of [
        "Fewer dots",
        "More dots",
        "Several dots on one sticky",
        "Start for everyone",
      ]) {
        expect(within(sheet).getByRole("button", { name })).toHaveClass("min-h-11");
      }
      const radio = within(sheet).getByRole("radio", { name: /^Whole board/ });
      expect(radio.closest("label")).toHaveClass("min-h-11");
    });

    it("a commenter votes: Voting · Done, then the way back in", async () => {
      const { channel, sends } = openBoard({ as: "cora", bottomRow: true });
      await ownerWithVote(channel);
      expect(slot()).toHaveTextContent("Voting · 3 left");
      // Counted from the start (PR 17): an empty ballot as it saw the vote.
      expect(ballotsSent(sends, "cora").map((b) => b.dots)).toEqual([{}]);
      await run(channel, 1_000);
      fireEvent.click(
        within(objectEl("a")).getByRole("button", { name: / of your dots on Idea A, add one/ })
      );
      expect(slot()).toHaveTextContent("Voting · 2 left");
      await run(channel, 30);
      expect(ballotsSent(sends, "cora").map((b) => b.dots)).toEqual([{}, { a: 1 }]);
      fireEvent.click(within(slot()).getByRole("button", { name: "Done voting" }));
      expect(within(objectEl("a")).queryByRole("button", { name: /dot/ })).toBeNull();
      expect(slot()).toHaveTextContent("Dot vote on");
      // Done goes to the room on the ballot: the facilitator counts it.
      await run(channel, 1_100);
      expect(ballotsSent(sends, "cora").at(-1)).toMatchObject({ dots: { a: 1 }, done: true });
      fireEvent.click(within(slot()).getByRole("button", { name: "Vote, change your dots" }));
      await run(channel, 1_100);
      expect(ballotsSent(sends, "cora").at(-1)).not.toHaveProperty("done");
      expect(
        within(objectEl("a")).getByRole("button", { name: / of your dots on Idea A, add one/ })
      ).toHaveTextContent("●1");
    }, 15_000);

    it("a viewer has no dots to place, and sees the results once revealed", async () => {
      const { channel, sends } = openBoard({ as: "vic", bottomRow: true });
      const owner = await ownerWithVote(channel);
      expect(within(objectEl("a")).queryByRole("button", { name: /dot/ })).toBeNull();
      expect(screen.queryByTestId("board-status-slot")?.getAttribute("data-status")).not.toBe(
        "dotVote"
      );
      channel.send("cora", "whiteboard:ballot", {
        v: 1,
        voteId: "v1",
        by: "cora",
        seq: 1,
        dots: { a: 2 },
      });
      owner.sendSession({ ...ownerRecord({ vote: aVote({ revealed: true }) }), updatedAt: 2000 });
      await run(channel, 30);
      expect(within(objectEl("a")).getByRole("img", { name: "2 votes" })).toBeTruthy();
      expect(slot()).toHaveTextContent("Votes revealed");
      fireEvent.click(within(slot()).getByRole("button", { name: "OK, dismiss" }));
      expect(screen.queryByTestId("board-status-slot")?.getAttribute("data-status")).not.toBe(
        "dotVote"
      );
      expect(ballotsSent(sends, "vic")).toEqual([]);
    });
  });
});

// ─── Three clients: the stamp, once ──────────────────────────────────────

/** A client in its own module graph: its own stores, room and board. */
async function clientGraph() {
  vi.resetModules();
  return {
    room: await import("@/lib/whiteboard/use-canvas-room"),
    session: await import("@/app/(tools)/canvas/hooks/use-board-session"),
    sessionStore: await import("@/lib/whiteboard/session-store"),
    dotVote: await import("@/app/(tools)/canvas/hooks/use-dot-vote"),
    ballots: await import("@/lib/whiteboard/dot-vote-store"),
    workspace: await import("@/lib/stores/workspace-store"),
    people: await import("@/app/(tools)/canvas/lib/board-people"),
  };
}
type Graph = Awaited<ReturnType<typeof clientGraph>>;

/** `me` on the room in graph `g`, its own copy of the board and the people here. */
function mountClient(
  g: Graph,
  channel: FakeChannel,
  me: string,
  opts: { readOnly: boolean; canVote: boolean }
) {
  const pushSnapshot = vi.fn(() => null);
  const upserts: WhiteboardObject[][] = [];
  g.workspace.useWorkspaceStore.setState({
    whiteboardObjects: structuredClone(three()),
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
  const here = ["owner", "cofa", "cora"].map((id) => ({ id, name: id, color: "#000" }));
  g.people.useBoardPeopleStore.setState({
    key: "here",
    people: new Map(here.map((p) => [p.id, p])),
    byRoomId: new Map(),
  });
  const room = fakeRoom(channel, me);
  const Room = wire.ctx as Context<unknown>;
  const hook = renderHook(
    () => {
      g.room.useCanvasRoom({ roomId: BOARD, boardId: BOARD, ...opts });
      g.session.useBoardSessionHost({ boardId: BOARD, selfId: me, anchorOwnerId: "owner" });
      const facilitating = g.session.useIsFacilitator();
      const all = g.workspace.useWorkspaceStore((s) => s.whiteboardObjects);
      const objects = useMemo(() => (all ?? []).filter((o) => o.boardId === BOARD), [all]);
      const objectsById = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);
      return g.dotVote.useDotVote({
        boardId: BOARD,
        selfId: me,
        objects,
        objectsById,
        canVote: opts.canVote,
        canEdit: !opts.readOnly,
        facilitating,
        upsertMany: (xs) => {
          upserts.push(xs);
          g.workspace.useWorkspaceStore.getState().upsertWhiteboardObjects(xs);
        },
        pushSnapshot,
        setSelection: () => {},
        sortByVotes: () => {},
      });
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Room.Provider value={room}>{children}</Room.Provider>
      ),
    }
  );
  const stickyOf = (id: string) =>
    (g.workspace.useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
      | WhiteboardSticky
      | undefined;
  return { hook, pushSnapshot, upserts, stickyOf, g };
}

describe("three clients in the room", () => {
  it("the reveal is stamped once, by one client, as one change and one undo step; nobody saw anyone's dots before", async () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    const channel = new FakeChannel();
    const sends = vi.spyOn(channel, "send");
    // The owner edits; Cofa runs the board with them but only views it;
    // Cora comments. An old client watches.
    const owner = mountClient(await clientGraph(), channel, "owner", {
      readOnly: false,
      canVote: true,
    });
    const cofa = mountClient(await clientGraph(), channel, "cofa", {
      readOnly: true,
      canVote: false,
    });
    const cora = mountClient(await clientGraph(), channel, "cora", {
      readOnly: true,
      canVote: true,
    });
    const old = new Peer("old", channel, "old", three());
    await run(channel, 30);
    act(() => void owner.g.session.setCoFacilitator("cofa", true));
    await run(channel, 30);
    expect(cofa.hook.result.current.status).toBeNull();
    act(
      () =>
        void owner.g.dotVote.startBoardDotVote({
          scope: { kind: "board", ids: [] },
          budget: 3,
          stacking: true,
        })
    );
    await run(channel, 30);
    for (const c of [owner, cofa, cora]) {
      expect(c.g.sessionStore.useBoardSessionStore.getState().session?.vote?.budget).toBe(3);
    }
    // The owner puts 2 on a; Cora 1 on a and 1 on b. The viewer can't.
    act(() => {
      owner.hook.result.current.keys!.cast("a", 1);
      owner.hook.result.current.keys!.cast("a", 1);
    });
    act(() => {
      cora.hook.result.current.keys!.cast("a", 1);
      cora.hook.result.current.keys!.cast("b", 1);
    });
    expect(cofa.hook.result.current.keys).toBeNull();
    await run(channel, 1_200);
    // Before the reveal, each sees their own dots only; the viewer none.
    expect(owner.hook.result.current.view?.counts.get("a")).toBe(2);
    expect(owner.hook.result.current.view?.counts.get("b")).toBe(0);
    expect(cora.hook.result.current.view?.counts.get("a")).toBe(1);
    expect(cofa.hook.result.current.view?.counts.get("a")).toBe(0);
    // The facilitators see who voted, of those who can (not the viewer
    // co-facilitator): Cora says Done; the owner still has a dot to place.
    expect(cofa.hook.result.current.status).toMatchObject({ voted: 0, voters: 2 });
    act(() => cora.g.ballots.setDotVoting(false));
    await run(channel, 1_100);
    expect(cofa.hook.result.current.status).toMatchObject({ voted: 1, voters: 2 });
    expect(owner.hook.result.current.status).toMatchObject({ voted: 1, voters: 2 });
    expect(ballotsSent(sends, "cofa")).toEqual([]);

    // Cofa reveals: it can't edit, so the owner here stamps.
    act(() => void cofa.g.dotVote.revealBoardDotVote(false));
    await run(channel, 30);
    expect(owner.g.sessionStore.useBoardSessionStore.getState().session?.vote).toMatchObject({
      revealed: true,
      stamper: "owner",
    });
    // Everyone's counts now, the viewer's too.
    for (const c of [owner, cofa, cora]) {
      expect(c.hook.result.current.view?.counts.get("a")).toBe(3);
      expect(c.hook.result.current.view?.counts.get("b")).toBe(1);
    }
    expect(owner.upserts).toEqual([]);
    await run(channel, STAMP_SETTLE_MS + 300);

    // Stamped once: one patch with the counts, from the owner alone, one undo step.
    const stamps = channel.patches.filter((p) =>
      p.patch.upserted.some((o) => (o as WhiteboardSticky).dotVotes !== undefined)
    );
    expect(stamps.map((p) => p.from)).toEqual(["owner"]);
    expect(owner.pushSnapshot).toHaveBeenCalledTimes(1);
    expect(owner.upserts).toHaveLength(1);
    expect(cofa.pushSnapshot).not.toHaveBeenCalled();
    expect(cora.pushSnapshot).not.toHaveBeenCalled();
    expect(cofa.upserts).toEqual([]);
    expect(cora.upserts).toEqual([]);
    for (const c of [owner, cofa, cora]) {
      expect(c.stickyOf("a")?.dotVotes).toBe(3);
      expect(c.stickyOf("b")?.dotVotes).toBe(1);
      expect(c.stickyOf("c")).not.toHaveProperty("dotVotes");
      expect(c.g.sessionStore.useBoardSessionStore.getState().session?.vote?.stamped).toBe(true);
    }
    // The old client takes the stamp as data, and keeps it through its own edit.
    expect((old.find("a") as WhiteboardSticky).dotVotes).toBe(3);
    old.update("a", { x: 7 });
    await run(channel, 30);
    expect(cora.stickyOf("a")).toMatchObject({ x: 7, dotVotes: 3 });

    // End after the reveal: the stamps stay, and show.
    act(() => void owner.g.dotVote.endBoardDotVote());
    await run(channel, 30);
    expect(cora.hook.result.current.view).toBeNull();
    expect(cora.stickyOf("a")?.dotVotes).toBe(3);
    // A new vote hides them while it runs, where it covers them.
    act(
      () =>
        void owner.g.dotVote.startBoardDotVote({
          scope: { kind: "selection", ids: ["a", "b"] },
          budget: 2,
          stacking: false,
        })
    );
    await run(channel, 30);
    expect(cora.hook.result.current.view?.counts.get("a")).toBe(0);
    expect(cora.hook.result.current.view?.counts.has("c")).toBe(false);
    // End before its reveal: nothing stamped, the old stamps as they were.
    act(() => void owner.g.dotVote.endBoardDotVote());
    await run(channel, STAMP_SETTLE_MS + 100);
    expect(owner.pushSnapshot).toHaveBeenCalledTimes(1);
    expect(cora.stickyOf("a")?.dotVotes).toBe(3);
  }, 30_000);

  it("a voter's second tab (the same room id) seeing the vote first never puts its empty ballot over the dots placed in the first", async () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    const channel = new FakeChannel();
    const sends = vi.spyOn(channel, "send");
    // Cofa runs the board with the owner and watches who has voted.
    const cofa = mountClient(await clientGraph(), channel, "cofa", {
      readOnly: false,
      canVote: true,
    });
    const owner = sessionPeer("owner", channel, ownerRecord({ vote: aVote() }));
    owner.sendSession();
    await run(channel, 30);
    // Eve placed all 3 of her dots a minute ago in her first tab.
    channel.send("eve", "whiteboard:ballot", {
      v: 1,
      voteId: "v1",
      by: "eve",
      seq: Date.now() - 60_000,
      dots: { a: 1, b: 1, c: 1 },
      edits: true,
    });
    await run(channel, 30);
    const eveAtCofa = () => cofa.g.ballots.useDotVoteStore.getState().ballots.get("eve")?.dots;
    expect(eveAtCofa()).toEqual({ a: 1, b: 1, c: 1 });
    expect(cofa.hook.result.current.status).toMatchObject({ voted: 1, voters: 2 });
    // She opens the board in a second tab: one room id, none of the first
    // tab's ballot (the room drops its own id's), and the vote is new there.
    sends.mockClear();
    mountClient(await clientGraph(), channel, "eve", { readOnly: false, canVote: true });
    owner.sendSession();
    await run(channel, 1_100);
    // It said it votes, as it saw the vote: an empty ballot went.
    expect(ballotsSent(sends, "eve").map((b) => b.dots)).toEqual([{}]);
    // A peer holding her dots keeps them: her first sight is no change of hers.
    expect(eveAtCofa()).toEqual({ a: 1, b: 1, c: 1 });
    expect(cofa.hook.result.current.status).toMatchObject({ voted: 1, voters: 2 });
  }, 15_000);
});
