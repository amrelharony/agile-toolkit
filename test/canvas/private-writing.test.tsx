/**
 * Private writing (Canvas round 2, PR 16): everyone writes their own
 * stickies before anyone reads the others'.
 *
 * - The slot is narrowed (lib/whiteboard/private-writing), and a sticky
 *   made while it is on carries `privateBy`, its writer's room id, from
 *   wherever it is made (lib/create-object, lib/whiteboard/object-author).
 * - Every send of board objects carries a writer's private notes with no
 *   words (forWire): a change's patch, the heartbeat, a join's answer, a
 *   request's answer, a removal's copy, and the activity lines.
 * - The writer keeps their words whatever comes in (guardInbound): a
 *   teammate's move, an OLD client's edit. The reveal re-sends each
 *   writer's notes one version on, which wins on an old client too.
 * - A guest's words wait in its stash across a reload; nobody else's.
 * - Notes left hidden: a facilitator reveals them while their writers are
 *   here, and deletes them once they've gone.
 * - On the board, at 1440 x 900 with a mouse and 375 x 812 on a phone: a
 *   teammate's note is colour only and never opens; authors stay hidden;
 *   the start sheet, the status slot's lines and the reveal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { useMemo } from "react";
import { stubBoardLayout } from "./touch-harness";
import { stickyFixture } from "./object-fixtures";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/realtime/use-room")>();
  type UseRoom = typeof actual.useRoom;
  const useRoom = ((...args: Parameters<UseRoom>) =>
    (wire.room ?? actual.useRoom(...args)) as ReturnType<UseRoom>) as UseRoom;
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

import type {
  WhiteboardActivityEvent,
  WhiteboardObject,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardHeartbeat, WhiteboardPatch } from "@/lib/whiteboard/diff-sync";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { withAuthor } from "@/lib/whiteboard/object-author";
import {
  PRIVATE_EDIT_SUMMARY,
  activityForWire,
  forWire,
  guardInbound,
  newPrivateWriting,
  readPrivateWriting,
  revealedPrivateWriting,
  withLivePrivacy,
  type PrivateWriting,
} from "@/lib/whiteboard/private-writing";
import {
  nextPrivateStash,
  privateStashKey,
  readPrivateStash,
} from "@/lib/whiteboard/private-stash";
import {
  authorsShown,
  defaultSession,
  privateWritingOn,
  type WhiteboardSession,
} from "@/lib/whiteboard/session";
import {
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";
import { describeSelection } from "@/lib/whiteboard/search";
import { readClipboardObjects } from "@/lib/whiteboard/clipboard";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import {
  useBoardSessionHost,
  useIsFacilitator,
} from "@/app/(tools)/canvas/hooks/use-board-session";
import {
  END_VOTE_FIRST_NOTE,
  HIDDEN_COPY_NOTE,
  HIDDEN_EDIT_NOTE,
  PRIVATE_WRITING_TIMER_LABEL,
  REVEAL_GRACE_MS,
  WROTE_FIRST_NOTE,
  openPrivateWritingSheet,
  revealPrivateWriting,
  startPrivateWriting,
  usePrivateWriting,
} from "@/app/(tools)/canvas/hooks/use-private-writing";
import { startBoardDotVote } from "@/app/(tools)/canvas/hooks/use-dot-vote";
import {
  nudgeBoardTimer,
  pauseBoardTimer,
  startBoardTimer,
  stopBoardTimer,
} from "@/app/(tools)/canvas/hooks/use-session-timer";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { canvasAuthor, setCanvasAuthorForTest } from "@/app/(tools)/canvas/lib/canvas-author";
import { makeDragDraft, makeSticky } from "@/app/(tools)/canvas/lib/create-object";
import { isBlankText } from "@/app/(tools)/canvas/lib/fresh-edits";
import { othersPrivate } from "@/app/(tools)/canvas/lib/dot-vote-scope";
import { useBoardPeopleStore } from "@/app/(tools)/canvas/lib/board-people";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { NOTES_REVEALED, pickStatus } from "@/app/(tools)/canvas/lib/pick-status";
import { authorOf } from "@/app/(tools)/canvas/components/author-tag";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { TemplateGallery } from "@/app/(tools)/canvas/components/template-gallery";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { STATUS_SLOT_COMPACT } from "@/app/(tools)/canvas/components/board-status-slot";
import {
  CONNECTOR_BANNER_ABOVE_SLOT,
  CONNECTOR_BANNER_PLACE,
} from "@/app/(tools)/canvas/components/canvas-overlays";
import { FakeChannel, Peer, SessionPeer, fakeRoom } from "./room-harness";

const BOARD = "board-private";
/** Words that must never leave their writer's client before the reveal. */
const SECRET = "Our deploys scare me";
const SECRET2 = "Nobody reads the wiki";
const TAG = "fear-tag";

const note = (id: string, extra: Partial<WhiteboardSticky> = {}) =>
  stickyFixture({
    id,
    boardId: BOARD,
    content: "",
    x: 0,
    y: 0,
    w: 120,
    h: 120,
    color: "#ffd166",
    version: 1,
    ...extra,
  });

/** The owner's two private notes, with their words, and a public one. */
const ownersBoard = (): WhiteboardObject[] => [
  note("pub", { content: "Public idea", x: 400 }),
  note("p1", { privateBy: "owner", content: SECRET, tags: [TAG], x: 0, color: "#a0e7e5" }),
  note("p2", { privateBy: "owner", content: SECRET2, x: 200 }),
];

const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardSticky
    | undefined;

const writing = (extra: Partial<PrivateWriting> = {}): PrivateWriting => ({
  id: "w1",
  startedBy: "owner",
  ...extra,
});

/** The owner's record, with `cofa` a co-facilitator. */
const ownerRecord = (extra: Partial<WhiteboardSession> = {}): WhiteboardSession => ({
  ...defaultSession(BOARD, "owner"),
  epoch: 2,
  facilitators: ["cofa"],
  updatedAt: 1000,
  ...extra,
});

/** Lets the room's timers run, `ms` in 10 ms steps, delivering what's sent at each. */
async function run(channel: FakeChannel, ms = 300) {
  for (let t = 0; t < ms; t += 10) {
    await act(() => new Promise((r) => setTimeout(r, 10)));
    channel.deliver();
  }
  await act(async () => {});
}

type Sends = { mock: { calls: unknown[][] } };

/** What `from` sent on `event`. */
function sent<T>(sends: Sends, event: string, from = "owner"): T[] {
  return sends.mock.calls
    .filter(([by, ev]) => by === from && ev === event)
    .map(([, , payload]) => payload as T);
}

/** Whether anything on the wire carries `words`. */
const onWire = (sends: Sends, words: string) => JSON.stringify(sends.mock.calls).includes(words);

const peers: SessionPeer[] = [];

beforeEach(() => {
  localStorage.clear();
  dismissBoardNote();
  useBoardChromeStore.setState({ sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [], whiteboards: [], whiteboardActivityLog: [] });
});

afterEach(() => {
  cleanup();
  closeBoardSession(BOARD);
  peers.splice(0).forEach((p) => p.stop());
  wire.room = null;
  setCanvasAuthorForTest(null);
  dismissBoardNote();
  useBoardPeopleStore.setState({ people: new Map(), byRoomId: new Map(), key: "" });
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ─── The slot and the mark ───────────────────────────────────────────────

describe("the slot and the mark", () => {
  it("reads private writing's slot: a run, revealed or not; anything else is dropped", () => {
    expect(readPrivateWriting({ id: "w1", startedBy: "o", startedAt: 5, extra: 1 })).toEqual({
      id: "w1",
      startedBy: "o",
      startedAt: 5,
    });
    expect(readPrivateWriting({ id: "w1", startedBy: "o", revealed: true })).toEqual({
      id: "w1",
      startedBy: "o",
      revealed: true,
    });
    // The session timer started with it (PR 17), by id; a bad one dropped.
    expect(readPrivateWriting({ id: "w1", startedBy: "o", timerId: "t1" })).toEqual({
      id: "w1",
      startedBy: "o",
      timerId: "t1",
    });
    expect(readPrivateWriting({ id: "w1", startedBy: "o", timerId: "t".repeat(65) })).toEqual({
      id: "w1",
      startedBy: "o",
    });
    for (const bad of [
      null,
      "on",
      { on: true },
      { id: "w1" },
      { id: "x".repeat(65), startedBy: "o" },
    ]) {
      expect(readPrivateWriting(bad)).toBeUndefined();
    }
    const on = { ...defaultSession(BOARD, "o"), privateWriting: writing() };
    expect(privateWritingOn(on)).toBe(true);
    expect(privateWritingOn({ ...on, privateWriting: writing({ revealed: true }) })).toBe(false);
    expect(privateWritingOn(defaultSession(BOARD, "o"))).toBe(false);
    // A reveal of the run on now; with none, a revealed one of its own.
    expect(revealedPrivateWriting(writing(), "cofa", 9)).toEqual({ ...writing(), revealed: true });
    expect(revealedPrivateWriting(undefined, "cofa", 9)).toMatchObject({
      startedBy: "cofa",
      startedAt: 9,
      revealed: true,
    });
    expect(newPrivateWriting("o", 1).id).not.toBe(newPrivateWriting("o", 1).id);
  });

  it("the validator takes `privateBy` as an optional id, so an old client's stickies pass", () => {
    expect(isValidObject(note("a"))).toBe(true);
    expect(isValidObject(note("a", { privateBy: "sam" }))).toBe(true);
    for (const bad of ["", 7, "x".repeat(201)]) {
      expect(isValidObject({ ...note("a"), privateBy: bad })).toBe(false);
    }
  });

  it("a sticky made while writing privately is its writer's; a copy takes its copier's mark, never the original's", () => {
    const me = { id: "eve", name: "Eve", privately: true };
    const made = makeSticky({ boardId: BOARD, z: 1, author: me }, { x: 0, y: 0, w: 120, h: 120 });
    expect(made.privateBy).toBe("eve");
    expect(isValidObject(made)).toBe(true);
    // Not writing privately: none.
    expect(
      makeSticky({ boardId: BOARD, z: 1, author: { id: "eve" } }, { x: 0, y: 0, w: 1, h: 1 })
    ).not.toHaveProperty("privateBy");
    // A paste or a duplicate (withAuthor) of Sam's note.
    const sams = note("s", { privateBy: "sam" });
    expect((withAuthor(sams, me) as WhiteboardSticky).privateBy).toBe("eve");
    expect(withAuthor(sams, { id: "eve" })).not.toHaveProperty("privateBy");
    // Only stickies are ever private.
    const frame = { ...note("f"), type: "frame", label: "F" } as unknown as WhiteboardObject;
    expect(withAuthor(frame, me)).not.toHaveProperty("privateBy");
  });

  it("the board's author writes privately only while its board's private writing is on", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    setCanvasAuthorForTest({ id: "owner", name: "Olivia" });
    expect(canvasAuthor()?.privately).toBeUndefined();
    expect(startPrivateWriting()).toBe(true);
    expect(canvasAuthor()).toEqual({ id: "owner", name: "Olivia", privately: true });
    expect(revealPrivateWriting()).toBe(true);
    expect(canvasAuthor()?.privately).toBeUndefined();
  });

  it("its reveal stops the session timer its start sheet started, paused or nudged since (PR 17)", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    expect(startPrivateWriting(300_000)).toBe(true);
    const timer = () => useBoardSessionStore.getState().session?.timer;
    expect(timer()).toMatchObject({ label: PRIVATE_WRITING_TIMER_LABEL, running: true });
    // The same run, paused and given a minute more.
    expect(pauseBoardTimer()).toBe(true);
    expect(nudgeBoardTimer(60_000)).toBe(true);
    expect(revealPrivateWriting()).toBe(true);
    expect(timer()).toBeUndefined();
    expect(useBoardSessionStore.getState().session?.privateWriting).toMatchObject({
      revealed: true,
    });
  });

  it("its reveal never stops a session timer started on its own, after it or with none (PR 17)", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    const timer = () => useBoardSessionStore.getState().session?.timer;
    // Started with its own timer, then another run started from the pill.
    expect(startPrivateWriting(300_000)).toBe(true);
    expect(startBoardTimer(120_000, "Discuss")).toBe(true);
    expect(revealPrivateWriting()).toBe(true);
    expect(timer()).toMatchObject({ label: "Discuss", durationMs: 120_000 });
    // Started with no timer, one started on its own while it runs.
    expect(stopBoardTimer()).toBe(true);
    expect(startPrivateWriting()).toBe(true);
    expect(startBoardTimer(60_000)).toBe(true);
    expect(revealPrivateWriting()).toBe(true);
    expect(timer()).toMatchObject({ durationMs: 60_000 });
  });

  it("forWire blanks the words of MY private notes only, keeping their place, size and colour", () => {
    const board = ownersBoard().concat(note("s1", { privateBy: "sam" }));
    const wire = forWire(board, "owner");
    const p1 = wire.find((o) => o.id === "p1") as WhiteboardSticky;
    expect(p1).toEqual({ ...note("p1", { privateBy: "owner", color: "#a0e7e5" }), content: "" });
    expect(p1).not.toHaveProperty("tags");
    expect((wire.find((o) => o.id === "p2") as WhiteboardSticky).content).toBe("");
    expect(wire.find((o) => o.id === "pub")).toBe(board[0]);
    expect(wire.find((o) => o.id === "s1")).toBe(board[3]);
    // Nothing of mine private: the same array.
    expect(forWire(board, "sam")).toBe(board);
    expect(board[1]).toMatchObject({ content: SECRET, tags: [TAG] });
  });

  it("guardInbound keeps MY words (here, else my stash), takes the rest, and keeps none of a teammate's", () => {
    const before = new Map(ownersBoard().map((o) => [o.id, o]));
    const moved = { ...note("p1", { privateBy: "owner", x: 300 }), version: 2 };
    const typedByOld = { ...note("p2", { privateBy: "owner", content: "junk" }), version: 2 };
    const fromStash = note("p9", { privateBy: "owner" });
    const sams = note("s1", { privateBy: "sam", content: "an old client typed this", tags: ["x"] });
    const out = guardInbound([moved, typedByOld, fromStash, sams], before, "owner", (id) =>
      id === "p9" ? { content: "kept", tags: ["t"] } : undefined
    );
    expect(out[0]).toEqual({ ...moved, content: SECRET, tags: [TAG] });
    expect(out[1]).toEqual({ ...typedByOld, content: SECRET2 });
    expect(out[2]).toEqual({ ...fromStash, content: "kept", tags: ["t"] });
    expect(out[3]).toEqual({ ...note("s1", { privateBy: "sam" }), content: "" });
    // Nothing private: the same array.
    const plain = [note("pub")];
    expect(guardInbound(plain, before, "owner")).toBe(plain);
  });

  it("an activity line that quotes my private note says only that a sticky was edited", () => {
    const ev = { summary: `Edited sticky: "${SECRET}…"` };
    expect(activityForWire(ev, ownersBoard(), "owner").summary).toBe(PRIVATE_EDIT_SUMMARY);
    const other = { summary: "Added 2 stickies" };
    expect(activityForWire(other, ownersBoard(), "owner")).toBe(other);
  });

  it("an undo keeps a note as private as it is now; one gone comes back as the step had it", () => {
    const hidden = note("p1", { privateBy: "owner", content: SECRET });
    const revealed = note("p1", { content: SECRET, version: 2 });
    expect(withLivePrivacy(hidden, revealed)).not.toHaveProperty("privateBy");
    expect(withLivePrivacy(revealed, hidden)).toMatchObject({ privateBy: "owner" });
    expect(withLivePrivacy(hidden, undefined)).toBe(hidden);
  });

  it("a teammate's note is out of every dot vote, and says nothing of who wrote it", () => {
    const sams = note("s1", { privateBy: "sam", createdBy: "sam", createdByName: "Sam" });
    expect(othersPrivate(sams, "owner")).toBe(true);
    expect(othersPrivate(sams, "sam")).toBe(false);
    expect(authorOf(sams)).toBeNull();
    expect(authorOf({ ...sams, privateBy: undefined })).toBe("Sam");
    expect(describeSelection([sams])).toBe("Sticky note, hidden until reveal, selected");
  });

  it("a stash keeps my own notes' words, and what it kept of notes not here yet", () => {
    const board = ownersBoard().concat(note("s1", { privateBy: "sam", content: "theirs" }));
    const prior = { gone: { content: "later" }, p2: { content: "old words" } };
    expect(nextPrivateStash(prior, board, BOARD, "owner")).toEqual({
      p1: { content: SECRET, tags: [TAG] },
      p2: { content: SECRET2 },
      gone: { content: "later" },
    });
    localStorage.setItem(
      privateStashKey(BOARD, "eve"),
      JSON.stringify({ a: { content: "ok" }, b: { content: 3 }, "": { content: "x" } })
    );
    expect(readPrivateStash(BOARD, "eve")).toEqual({ a: { content: "ok" } });
    localStorage.setItem(privateStashKey(BOARD, "eve"), "not json");
    expect(readPrivateStash(BOARD, "eve")).toEqual({});
  });
});

// ─── In the room ─────────────────────────────────────────────────────────

/** The real canvas room on the fake wire, with the session and private writing, as `me`. */
function mountRoom(
  me: string,
  opts: { start?: WhiteboardObject[]; guest?: boolean; readOnly?: boolean } = {}
) {
  // The room's inbound merge in a microtask, not a frame.
  vi.stubGlobal("requestAnimationFrame", undefined);
  const channel = new FakeChannel();
  const sends = vi.spyOn(channel, "send");
  wire.room = fakeRoom(channel, me);
  useWorkspaceStore.setState({
    whiteboardObjects: structuredClone(opts.start ?? []),
    whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
  const hook = renderHook(() => {
    const room = useCanvasRoom({
      roomId: BOARD,
      boardId: BOARD,
      readOnly: opts.readOnly,
      join: opts.guest,
    });
    useBoardSessionHost({ boardId: BOARD, selfId: me, anchorOwnerId: "owner" });
    const all = useWorkspaceStore((s) => s.whiteboardObjects);
    const objects = useMemo(() => (all ?? []).filter((o) => o.boardId === BOARD), [all]);
    const upsertMany = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
    const removeMany = useWorkspaceStore((s) => s.removeWhiteboardObjects);
    const pw = usePrivateWriting({
      boardId: BOARD,
      selfId: me,
      objects,
      facilitating: useIsFacilitator(),
      canEdit: !opts.readOnly,
      stash: !!opts.guest,
      upsertMany,
      removeMany,
      pushSnapshot: () => null,
    });
    return { room, pw };
  });
  return { channel, sends, hook };
}

/** The owner's board, private writing on, with its two private notes. */
async function ownersRoom() {
  const ctx = mountRoom("owner", { start: ownersBoard() });
  act(() => void startPrivateWriting());
  await run(ctx.channel, 30);
  return ctx;
}

type Ctx = Awaited<ReturnType<typeof ownersRoom>>;

/** My private notes' copies in `patches`, checked: no words, as here otherwise. */
function expectBlank(copies: WhiteboardObject[]) {
  expect(copies.length).toBeGreaterThan(0);
  for (const o of copies) {
    const here = find(o.id) ?? ownersBoard().find((b) => b.id === o.id)!;
    expect(o).toMatchObject({
      type: "sticky",
      content: "",
      privateBy: "owner",
      x: here.x,
      y: here.y,
      w: here.w,
      h: here.h,
      color: (here as WhiteboardSticky).color,
    });
    expect(o).not.toHaveProperty("tags");
  }
}

const mine = (patches: WhiteboardPatch[]) =>
  patches.flatMap((p) => p.upserted).filter((o) => o.id === "p1" || o.id === "p2");

/** Each way board objects leave the owner's client, and what it carried. */
const SEND_SITES: [string, (ctx: Ctx) => Promise<void>, (ctx: Ctx) => void][] = [
  [
    "a change's patch",
    async ({ channel }) => {
      act(() =>
        useWorkspaceStore.getState().upsertWhiteboardObject({ ...find("p1")!, x: 50, version: 2 })
      );
      await run(channel, 200);
    },
    ({ sends }) => {
      const copies = mine(sent<WhiteboardPatch>(sends, "whiteboard:patch"));
      expectBlank(copies);
      expect(copies[0]).toMatchObject({ id: "p1", x: 50, version: 2 });
    },
  ],
  [
    "the heartbeat (versions only)",
    async () => {},
    ({ sends }) => {
      const [hb] = sent<WhiteboardHeartbeat>(sends, "whiteboard:heartbeat");
      expect(hb.versions).toMatchObject({ p1: 1, p2: 1, pub: 1 });
    },
  ],
  [
    "a join's answer, in runs",
    async ({ channel }) => {
      const gus = new SessionPeer("gus", channel, { boardId: BOARD, anchor: "owner" });
      peers.push(gus);
      gus.join();
      await run(channel, 400);
      expect(gus.objects).toHaveLength(3);
    },
    ({ sends }) => {
      const answers = sent<WhiteboardPatch>(sends, "whiteboard:patch").filter(
        (p) => p.for === "gus"
      );
      expect(answers.length).toBeGreaterThan(0);
      expectBlank(mine(answers));
    },
  ],
  [
    "a request's answer",
    async ({ channel }) => {
      channel.send("sam", "whiteboard:request", { ids: ["p1", "p2"], by: "sam" });
      await run(channel, 100);
    },
    ({ sends }) => expectBlank(mine(sent<WhiteboardPatch>(sends, "whiteboard:patch"))),
  ],
  [
    "a removal's copy (its tombstone)",
    async ({ channel }) => {
      act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["p2"]));
      await run(channel, 200);
    },
    ({ sends }) => {
      const [removal] = sent<WhiteboardPatch>(sends, "whiteboard:patch").filter((p) =>
        p.removed.includes("p2")
      );
      expect(removal.upserted.map((o) => o.id)).toEqual(["p2"]);
      expect(removal.upserted[0]).toMatchObject({ content: "", privateBy: "owner", version: 2 });
    },
  ],
  [
    "an activity line",
    async ({ hook }) => {
      act(() =>
        hook.result.current.room.broadcastActivity({
          id: "ev1",
          boardId: BOARD,
          at: Date.now(),
          author: "Olivia",
          kind: "edited",
          summary: `Edited sticky: "${SECRET}…"`,
        })
      );
    },
    ({ sends }) => {
      const [ev] = sent<WhiteboardActivityEvent>(sends, "whiteboard:activity");
      expect(ev.summary).toBe(PRIVATE_EDIT_SUMMARY);
    },
  ],
  [
    "the activity a joiner is caught up with",
    async ({ channel }) => {
      useWorkspaceStore.setState({
        whiteboardActivityLog: [
          {
            id: "ev2",
            boardId: BOARD,
            at: Date.now(),
            author: "Olivia",
            kind: "edited",
            summary: `Edited sticky: "${SECRET2}"`,
          },
        ],
      });
      channel.send("sam", "whiteboard:request", { ids: ["pub"], by: "sam" });
      await run(channel, 100);
    },
    ({ sends }) => {
      const [ev] = sent<WhiteboardActivityEvent>(sends, "whiteboard:activity");
      expect(ev).toMatchObject({ id: "ev2", summary: PRIVATE_EDIT_SUMMARY });
    },
  ],
];

describe("in the room", () => {
  it.each(SEND_SITES)("%s carries my private notes with no words", async (_site, send, check) => {
    const ctx = await ownersRoom();
    await send(ctx);
    check(ctx);
    // Nothing anywhere on the wire carries them.
    expect(onWire(ctx.sends, SECRET)).toBe(false);
    expect(onWire(ctx.sends, SECRET2)).toBe(false);
    expect(onWire(ctx.sends, TAG)).toBe(false);
    // Here, they keep their words.
    expect(find("p1")).toMatchObject({ content: SECRET, tags: [TAG] });
  });

  it("a teammate's move of my note: mine keeps its words, and takes the move", async () => {
    const { channel } = await ownersRoom();
    const sam = new Peer("sam", channel, "new", forWire(ownersBoard(), "owner"));
    sam.update("p1", { x: 300 });
    await run(channel, 50);
    expect(find("p1")).toMatchObject({ x: 300, version: 2, content: SECRET, tags: [TAG] });
    expect(find("p1")?.privateBy).toBe("owner");
  });

  it("the reveal: each writer re-sends theirs one version on, with their words, in one patch", async () => {
    const { channel, sends } = await ownersRoom();
    const sam = new Peer("sam", channel, "new", forWire(ownersBoard(), "owner"));
    sends.mockClear();
    act(() => void revealPrivateWriting());
    await run(channel, 200);
    expect(useBoardSessionStore.getState().session?.privateWriting).toMatchObject({
      revealed: true,
    });
    const patches = sent<WhiteboardPatch>(sends, "whiteboard:patch");
    expect(patches).toHaveLength(1);
    expect(patches[0].upserted.map((o) => o.id).sort()).toEqual(["p1", "p2"]);
    for (const o of patches[0].upserted) {
      expect(o).not.toHaveProperty("privateBy");
      expect(o.version).toBe(2);
    }
    expect(sam.find("p1")).toMatchObject({ content: SECRET, tags: [TAG], version: 2 });
    expect(sam.find("p1")).not.toHaveProperty("privateBy");
    expect(find("p2")).not.toHaveProperty("privateBy");
    // Authors show again.
    expect(authorsShown(useBoardSessionStore.getState().session)).toBe(true);
  });

  it("an OLD client gets only blank notes; its edit to one never takes my words, and the reveal wins", async () => {
    const { channel } = await ownersRoom();
    const old = new Peer("old", channel, "old");
    // A change of mine reaches it: blank, as everyone else gets it.
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardObject({ ...find("p1")!, x: 10, version: 2 })
    );
    await run(channel, 200);
    expect(old.find("p1")).toMatchObject({ content: "", privateBy: "owner", version: 2 });
    // It shows a blank sticky, which its person types into.
    old.update("p1", { content: "junk" });
    await run(channel, 50);
    expect(find("p1")).toMatchObject({ version: 3, content: SECRET, privateBy: "owner" });
    act(() => void revealPrivateWriting());
    await run(channel, 200);
    expect(old.find("p1")).toMatchObject({ version: 4, content: SECRET, tags: [TAG] });
    expect(old.find("p1")).not.toHaveProperty("privateBy");
  });

  it("an old client's edit that hides a revealed note again is revealed again", async () => {
    const { channel } = await ownersRoom();
    act(() => void revealPrivateWriting());
    await run(channel, 200);
    expect(find("p1")).not.toHaveProperty("privateBy");
    // A copy from before the reveal, one version on (an old client that
    // missed it), marks it private again.
    channel.send("old", "whiteboard:patch", {
      upserted: [{ ...note("p1", { privateBy: "owner", x: 9 }), version: 3 }],
      removed: [],
      by: "old",
      at: new Date().toISOString(),
    });
    await run(channel, 200);
    expect(find("p1")).toMatchObject({ x: 9, content: SECRET, version: 4 });
    expect(find("p1")).not.toHaveProperty("privateBy");
  });

  it("a guest's own words survive a reload in its stash; nobody else's are kept", async () => {
    const first = mountRoom("eve", { guest: true });
    const owner = new SessionPeer("owner", first.channel, {
      boardId: BOARD,
      anchor: "owner",
      session: ownerRecord({ privateWriting: writing() }),
    });
    peers.push(owner);
    owner.sendSession();
    await run(first.channel, 30);
    setCanvasAuthorForTest({ id: "eve", name: "Eve" });
    const made = {
      ...makeSticky(
        { boardId: BOARD, z: 1, author: canvasAuthor(), id: "e1" },
        {
          x: 0,
          y: 0,
          w: 120,
          h: 120,
        }
      ),
      content: SECRET,
    };
    expect(made.privateBy).toBe("eve");
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObjects([
          made,
          note("s1", { privateBy: "sam" }),
          note("pub", { content: "Hi" }),
        ])
    );
    await run(first.channel, 200);
    expect(JSON.parse(localStorage.getItem(privateStashKey(BOARD, "eve"))!)).toEqual({
      e1: { content: SECRET },
    });
    // The owner got it with no words.
    expect(owner.find("e1")).toMatchObject({ content: "", privateBy: "eve" });

    // A reload: the guest's board isn't kept here; it comes back from the room.
    first.hook.unmount();
    closeBoardSession(BOARD);
    const second = mountRoom("eve", { guest: true });
    second.channel.send("owner", "whiteboard:patch", {
      upserted: [owner.find("e1")],
      removed: [],
      by: "owner",
      at: new Date().toISOString(),
    });
    await run(second.channel, 50);
    expect(find("e1")).toMatchObject({ content: SECRET, privateBy: "eve" });
  });

  it("the reveal clears a guest's stash", async () => {
    const { channel } = mountRoom("eve", { guest: true });
    const owner = new SessionPeer("owner", channel, {
      boardId: BOARD,
      anchor: "owner",
      session: ownerRecord({ privateWriting: writing() }),
    });
    peers.push(owner);
    owner.sendSession();
    await run(channel, 30);
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject(note("e1", { privateBy: "eve", content: SECRET }))
    );
    await run(channel, 50);
    expect(localStorage.getItem(privateStashKey(BOARD, "eve"))).not.toBeNull();
    owner.sendSession({
      ...ownerRecord({ privateWriting: writing({ revealed: true }) }),
      epoch: 3,
    });
    await run(channel, 200);
    expect(localStorage.getItem(privateStashKey(BOARD, "eve"))).toBeNull();
    expect(owner.find("e1")).toMatchObject({ content: SECRET, version: 2 });
  });

  it("a guest back after the reveal sends its words: the record coming before its notes costs it none", async () => {
    const first = mountRoom("eve", { guest: true });
    const owner = new SessionPeer("owner", first.channel, {
      boardId: BOARD,
      anchor: "owner",
      session: ownerRecord({ privateWriting: writing() }),
    });
    peers.push(owner);
    owner.sendSession();
    await run(first.channel, 30);
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject(note("e1", { privateBy: "eve", content: SECRET }))
    );
    await run(first.channel, 200);
    expect(owner.find("e1")).toMatchObject({ content: "", privateBy: "eve" });
    // Eve's tab goes (a phone puts it away), and the owner reveals while
    // she's away: her note stays hidden, its words on her phone.
    first.hook.unmount();
    closeBoardSession(BOARD);
    const revealed = { ...ownerRecord({ privateWriting: writing({ revealed: true }) }), epoch: 3 };

    // Back: a join's answer brings the record first, taken at once, and
    // her notes after it, at the next frame.
    const second = mountRoom("eve", { guest: true });
    second.channel.send("owner", "whiteboard:session", {
      session: revealed,
      by: "owner",
      for: "eve",
    });
    await run(second.channel, 30);
    expect(useBoardSessionStore.getState().session?.privateWriting).toMatchObject({
      revealed: true,
    });
    // Back after it, she didn't see it happen: nothing to say.
    expect(second.hook.result.current.pw.status).toBeNull();
    second.channel.send("owner", "whiteboard:patch", {
      upserted: [owner.find("e1")],
      removed: [],
      by: "owner",
      at: new Date().toISOString(),
      for: "eve",
    });
    await run(second.channel, 200);
    // Her words come back from the stash, and go out revealed.
    expect(find("e1")).toMatchObject({ content: SECRET, version: 2 });
    expect(find("e1")).not.toHaveProperty("privateBy");
    const out = sent<WhiteboardPatch>(second.sends, "whiteboard:patch", "eve")
      .flatMap((p) => p.upserted)
      .filter((o) => o.id === "e1");
    expect(out.at(-1)).toMatchObject({ content: SECRET, version: 2 });
    expect(out.at(-1)).not.toHaveProperty("privateBy");
    // Sent, they leave the stash.
    expect(localStorage.getItem(privateStashKey(BOARD, "eve"))).toBeNull();
  });

  it("notes left hidden with no run: Reveal while their writers are here, Delete once all have gone", async () => {
    // A reload alone: no slot, so nothing is revealed by accident.
    const { channel, hook } = mountRoom("owner", {
      start: [note("g1", { privateBy: "sam" }), note("g2", { privateBy: "sam" }), note("pub")],
    });
    await run(channel, 30);
    expect(useBoardSessionStore.getState().session?.privateWriting).toBeUndefined();
    const status = () =>
      pickStatus(
        { ...NO_STATUS, privateWriting: hook.result.current.pw.status },
        { compact: true }
      );
    expect(status()).toMatchObject({
      id: "privateWriting",
      text: "Writers left 2 hidden",
      action: { label: "Delete" },
    });
    // Sam back: his notes can be revealed (by him: his client has the words).
    act(() =>
      useBoardPeopleStore.setState({
        people: new Map([["sam-p", { id: "sam-p", name: "Sam", color: "#3b82f6", roomId: "sam" }]]),
      })
    );
    expect(status()).toMatchObject({ text: "2 notes still hidden", action: { label: "Reveal" } });
    act(() => useBoardPeopleStore.setState({ people: new Map() }));
    act(() => hook.result.current.pw.onStatusAction());
    expect(find("g1")).toBeUndefined();
    expect(find("g2")).toBeUndefined();
    expect(find("pub")).toBeDefined();
    expect(status()).toBeNull();
  });

  it("a facilitator's notes left hidden are revealed by its Reveal", async () => {
    const { channel, hook } = mountRoom("owner", { start: ownersBoard() });
    await run(channel, 30);
    expect(hook.result.current.pw.status).toMatchObject({ on: false, hidden: 2, gone: 0 });
    act(() => hook.result.current.pw.onStatusAction());
    await run(channel, 100);
    expect(find("p1")).not.toHaveProperty("privateBy");
    expect(find("p1")).toMatchObject({ content: SECRET, version: 2 });
    // Its own reveal, which it says, until OK.
    expect(hook.result.current.pw.status).toMatchObject({ revealed: true });
    act(() => hook.result.current.pw.onStatusAction());
    expect(hook.result.current.pw.status).toBeNull();
  });

  it("a reveal waits a moment for its writers before a note counts as left hidden, and says it happened", async () => {
    const { channel, hook } = await ownersRoom();
    // Sam is here, writing h1 on a client that won't reveal it.
    act(() => {
      useBoardPeopleStore.setState({
        people: new Map([["sam-p", { id: "sam-p", name: "Sam", color: "#3b82f6", roomId: "sam" }]]),
      });
      useWorkspaceStore.getState().upsertWhiteboardObject(note("h1", { privateBy: "sam", x: 600 }));
    });
    const status = () =>
      pickStatus(
        { ...NO_STATUS, privateWriting: hook.result.current.pw.status },
        { compact: true }
      );
    expect(status()?.text).toMatch(/3 hidden$/);
    vi.useFakeTimers();
    act(() => void revealPrivateWriting());
    // Not "1 note still hidden · Reveal": Sam's client is sending his.
    expect(status()).toMatchObject({
      text: NOTES_REVEALED,
      action: { label: "OK" },
      announce: NOTES_REVEALED,
    });
    act(() => hook.result.current.pw.onStatusAction());
    expect(status()).toBeNull();
    act(() => void vi.advanceTimersByTime(REVEAL_GRACE_MS - 100));
    expect(status()).toBeNull();
    // Still hidden after it: his client didn't send it.
    act(() => void vi.advanceTimersByTime(100));
    expect(status()).toMatchObject({ text: "1 note still hidden", action: { label: "Reveal" } });
    vi.useRealTimers();
    // It comes, revealed: nothing left to say.
    channel.send("sam", "whiteboard:patch", {
      upserted: [{ ...note("h1", { x: 600, content: "Sam's" }), version: 2 }],
      removed: [],
      by: "sam",
      at: new Date().toISOString(),
    });
    await run(channel, 50);
    expect(find("h1")).not.toHaveProperty("privateBy");
    expect(status()).toBeNull();
  });

  it("doesn't start over a dot vote, nor a vote over it", async () => {
    const { channel } = mountRoom("owner", { start: ownersBoard() });
    await run(channel, 30);
    act(
      () => void startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
    );
    await act(async () => {
      expect(startPrivateWriting()).toBe(false);
      await Promise.resolve();
    });
    expect(getBoardNote()?.text).toBe(END_VOTE_FIRST_NOTE);
    act(() => openPrivateWritingSheet());
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    act(() => void changeBoardSession({ vote: undefined }));
    expect(startPrivateWriting()).toBe(true);
    expect(
      startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true })
    ).toBe(false);
    expect(useBoardSessionStore.getState().session?.vote).toBeUndefined();
  });

  it("a template applied while it is on keeps its starter notes the room's, to write in", () => {
    openBoardSession({ boardId: BOARD, selfId: "owner", anchorOwnerId: "owner" });
    setCanvasAuthorForTest({ id: "owner", name: "Olivia" });
    act(() => void startPrivateWriting());
    // What the owner writes now is theirs alone...
    expect(canvasAuthor()?.privately).toBe(true);
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    // ...but what a template brings is no one's writing.
    const stickies = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => o.boardId === BOARD && o.type === "sticky"
    );
    expect(stickies.length).toBeGreaterThan(0);
    for (const o of stickies) expect(o).not.toHaveProperty("privateBy");
    expect(stickies[0]).toMatchObject({ createdBy: "owner", content: "" });
  });
});

const NO_STATUS = {
  readOnly: false,
  connector: null,
  voice: null,
  following: null,
  spotlight: false,
  selectMore: false,
  selectionCount: 0,
  armedTool: null,
  tagFilter: [],
};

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

const board = () => screen.getByRole("application");
const slot = () => screen.getByTestId("board-status-slot");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;

// Tiptap's focus scrolls the caret into view a tick after its editor opens,
// and jsdom's ranges have no boxes to measure: an editor left open while
// the room runs would throw there (test/canvas/touch-text-editing). A
// browser's ranges have boxes; these are empty ones.
const rangeProto = Range.prototype as unknown as Record<string, unknown>;
const rangeHad = [rangeProto.getClientRects, rangeProto.getBoundingClientRect];

describe("on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    const none = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
    rangeProto.getClientRects = () => [];
    rangeProto.getBoundingClientRect = () => none;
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
  afterEach(() => {
    restoreLayout();
    [rangeProto.getClientRects, rangeProto.getBoundingClientRect] = rangeHad;
  });

  /** Sam's private note, and one of everyone's. */
  const teamBoard = () => [
    note("h1", { privateBy: "sam", createdBy: "sam", createdByName: "Sam", x: 0, y: 0 }),
    note("pub", { content: "Public idea", x: 300, y: 0 }),
  ];

  /** The board on a fake room, as its owner, or Eve, a guest of the owner who edits. */
  function openBoard(opts: { as?: "owner" | "eve"; objects?: WhiteboardObject[] } = {}) {
    const me = opts.as ?? "owner";
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now()), 0)
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    const channel = new FakeChannel();
    const sends = vi.spyOn(channel, "send");
    wire.room = fakeRoom(channel, me);
    useWorkspaceStore.setState({
      whiteboardObjects: opts.objects ?? teamBoard(),
      whiteboards: [{ id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
    });
    render(
      <BoardPortalHost>
        {me === "eve" ? (
          <WhiteboardCanvas boardId={BOARD} isGuest ownerId="owner" />
        ) : (
          <WhiteboardCanvas boardId={BOARD} />
        )}
      </BoardPortalHost>
    );
    return { channel, sends };
  }

  /** A sticky made as the board makes one (the tool, the chain, voice): by its author now. */
  function writeSticky(id: string, content: string) {
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardObject({
        ...makeSticky(
          { boardId: BOARD, z: 5, author: canvasAuthor(), id },
          {
            x: 0,
            y: 300,
            w: 120,
            h: 120,
          }
        ),
        content,
      })
    );
  }

  /** The editor open in `id`, once Tiptap has mounted it. */
  async function editorOf(id: string): Promise<HTMLElement> {
    return waitFor(() => {
      const field = objectEl(id)?.querySelector<HTMLElement>('[role="textbox"]');
      expect(field).toBeTruthy();
      return field!;
    });
  }

  /** Opens `id`'s editor, as Enter would: its field, and the Tiptap editor in it. */
  async function openEditor(id: string): Promise<{ field: HTMLElement; editor: Editor }> {
    act(() => {
      useCanvasStore.getState().setSelection([id]);
      useCanvasStore.getState().setEditingObjectId(id);
    });
    const field = await editorOf(id);
    const editor = (field as HTMLElement & { editor?: Editor }).editor;
    expect(editor).toBeDefined();
    return { field, editor: editor! };
  }

  /** Writes `text` into `id`'s editor, as a keyboard would, and ends the edit (Esc). */
  async function typeIn(id: string, text: string) {
    const { field, editor } = await openEditor(id);
    act(() => {
      editor.commands.insertContent(text);
    });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
  }

  describe("at 1440 x 900, with a mouse", () => {
    beforeEach(() => {
      setScreen(1440, 900);
      stubMedia((q) => q === "(pointer: fine)" || q === "(orientation: landscape)");
    });

    it("a blank sticky written in (a template's starter note) becomes mine: its words never go out", async () => {
      const { channel, sends } = openBoard({
        objects: [
          ...teamBoard(),
          note("blank", { x: 600, y: 0, createdBy: "sam", createdByName: "Sam" }),
        ],
      });
      await run(channel, 30);
      act(() => void startPrivateWriting());
      await typeIn("blank", SECRET);
      await run(channel, 200);
      expect(find("blank")).toMatchObject({
        content: `<p>${SECRET}</p>`,
        privateBy: "owner",
        version: 2,
      });
      expect(objectEl("blank")).toHaveAttribute("data-private", "mine");
      expect(within(objectEl("blank")).getByText("Only you")).toBeTruthy();
      // Nowhere on the wire: its patch goes with no words, and the activity
      // line says only that a sticky was edited.
      expect(onWire(sends, SECRET)).toBe(false);
      const copies = sent<WhiteboardPatch>(sends, "whiteboard:patch")
        .flatMap((p) => p.upserted)
        .filter((o) => o.id === "blank");
      expect(copies.at(-1)).toMatchObject({ content: "", privateBy: "owner", version: 2 });
      // One with words already is the room's: an edit to it goes out as ever.
      await typeIn("pub", " too");
      await run(channel, 200);
      expect(find("pub")).not.toHaveProperty("privateBy");
      expect(onWire(sends, "too")).toBe(true);
    });

    it("a blank sticky written in and cleared again stays the room's: no words, no claim", async () => {
      const { channel, sends } = openBoard({
        objects: [
          ...teamBoard(),
          note("blank", { x: 600, y: 0, createdBy: "sam", createdByName: "Sam" }),
        ],
      });
      await run(channel, 30);
      act(() => void startPrivateWriting());
      const { field, editor } = await openEditor("blank");
      // A letter typed and taken back: the editor commits its empty paragraph.
      act(() => {
        editor.commands.insertContent("x");
      });
      act(() => {
        editor.chain().selectAll().deleteSelection().run();
      });
      fireEvent.keyDown(field, { key: "Escape" });
      await run(channel, 200);
      expect(isBlankText(find("blank")?.content)).toBe(true);
      expect(find("blank")).not.toHaveProperty("privateBy");
      expect(objectEl("blank")).not.toHaveAttribute("data-private");
      expect(objectEl("blank")).toHaveTextContent("Sticky note");
      for (const copy of sent<WhiteboardPatch>(sends, "whiteboard:patch")
        .flatMap((p) => p.upserted)
        .filter((o) => o.id === "blank")) {
        expect(copy).not.toHaveProperty("privateBy");
      }
    });

    it("a teammate who writes first in a blank sticky I'm writing in takes it: my words go in a new note of mine beside it", async () => {
      const { channel, sends } = openBoard({
        objects: [
          ...teamBoard(),
          note("blank", { x: 600, y: 0, createdBy: "owner", createdByName: "Olivia" }),
        ],
      });
      await run(channel, 30);
      act(() => void startPrivateWriting());
      const { editor } = await openEditor("blank");
      act(() => {
        editor.commands.insertContent(SECRET);
      });
      // Sam ends his edit first: his copy comes with no words (forWire),
      // his own, one version on.
      const at = new Date().toISOString();
      channel.send("sam", "whiteboard:patch", {
        upserted: [
          {
            ...note("blank", { x: 600, y: 0, createdBy: "owner", createdByName: "Olivia" }),
            privateBy: "sam",
            updatedBy: "sam",
            updatedAt: at,
            version: 2,
          },
        ],
        removed: [],
        by: "sam",
        at,
      });
      await run(channel, 200);
      // His now: colour only here, and my editor closed on it...
      expect(find("blank")).toMatchObject({ privateBy: "sam", content: "", version: 2 });
      expect(objectEl("blank")).toHaveAttribute("data-private", "hidden");
      expect(useCanvasStore.getState().editingObjectId).toBeNull();
      // ...and what I wrote is mine, in a new note beside it, in its colour.
      const mine = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o): o is WhiteboardSticky => o.type === "sticky" && o.content.includes(SECRET)
      );
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({
        content: `<p>${SECRET}</p>`,
        privateBy: "owner",
        color: "#ffd166",
        y: 0,
      });
      expect(mine[0].x).toBeGreaterThanOrEqual(600 + 120);
      expect(objectEl(mine[0].id)).toHaveAttribute("data-private", "mine");
      expect(useCanvasStore.getState().selection).toEqual([mine[0].id]);
      expect(getBoardNote()?.text).toBe(WROTE_FIRST_NOTE);
      // Never on the wire, and nothing goes out over Sam's (no later
      // version, no claim of mine): his words stay his.
      expect(onWire(sends, SECRET)).toBe(false);
      for (const copy of sent<WhiteboardPatch>(sends, "whiteboard:patch")
        .flatMap((p) => p.upserted)
        .filter((o) => o.id === "blank")) {
        expect(copy).toMatchObject({ privateBy: "sam", version: 2, content: "" });
      }
    });

    it("one taken while my editor on it holds nothing: no new note, only that its writer edits it", async () => {
      const { channel } = openBoard({
        objects: [...teamBoard(), note("blank", { x: 600, y: 0 })],
      });
      await run(channel, 30);
      act(() => void startPrivateWriting());
      const { editor } = await openEditor("blank");
      act(() => {
        editor.commands.insertContent("x");
      });
      act(() => {
        editor.chain().selectAll().deleteSelection().run();
      });
      const at = new Date().toISOString();
      channel.send("sam", "whiteboard:patch", {
        upserted: [
          { ...note("blank", { x: 600, y: 0 }), privateBy: "sam", updatedAt: at, version: 2 },
        ],
        removed: [],
        by: "sam",
        at,
      });
      await run(channel, 200);
      expect(find("blank")).toMatchObject({ privateBy: "sam", version: 2 });
      expect(useCanvasStore.getState().editingObjectId).toBeNull();
      const stickies = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.type === "sticky"
      );
      expect(stickies.map((o) => o.id).sort()).toEqual(["blank", "h1", "pub"]);
      expect(getBoardNote()?.text).toBe(HIDDEN_EDIT_NOTE);
    });

    for (const typed of [false, true]) {
      it(`my new sticky, its editor still open${typed ? " with words in it" : ""}, that a teammate writes in first stays theirs: never removed as left blank`, async () => {
        const { channel, sends } = openBoard();
        await run(channel, 30);
        // A new sticky of mine from the chain, its editor open: fresh,
        // made before the round starts, so the room's.
        const { field } = await openEditor("pub");
        fireEvent.keyDown(field, { key: "Tab" });
        const id = useCanvasStore.getState().editingObjectId;
        expect(id).toBeTruthy();
        expect(id).not.toBe("pub");
        const made = find(id!)!;
        expect(made.content).toBe("");
        act(() => void startPrivateWriting());
        if (typed) {
          const editor = ((await editorOf(id!)) as HTMLElement & { editor?: Editor }).editor!;
          act(() => {
            editor.commands.insertContent(SECRET);
          });
        }
        // Sam writes in it first: his, one version on, with no words.
        const at = new Date().toISOString();
        channel.send("sam", "whiteboard:patch", {
          upserted: [
            {
              ...made,
              privateBy: "sam",
              updatedBy: "sam",
              updatedAt: at,
              version: made.version + 1,
            },
          ],
          removed: [],
          by: "sam",
          at,
        });
        await run(channel, 300);
        // My edit on it has ended, and it was never mine to remove: it
        // stays, Sam's, on every board.
        expect(useCanvasStore.getState().editingObjectId).not.toBe(id);
        expect(find(id!)).toMatchObject({ privateBy: "sam", version: made.version + 1 });
        const removed = sent<WhiteboardPatch>(sends, "whiteboard:patch").flatMap((p) => p.removed);
        expect(removed).not.toContain(id);
        // What I wrote is in a new note of mine, and never on the wire.
        if (typed) {
          const mine = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
            (o): o is WhiteboardSticky => o.type === "sticky" && o.content.includes(SECRET)
          );
          expect(mine).toHaveLength(1);
          expect(mine[0]).toMatchObject({ privateBy: "owner" });
          expect(onWire(sends, SECRET)).toBe(false);
        }
      });
    }

    it("a facilitator starts it from the board's menu, with a session timer, in its sheet", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", { name: "Private writing…" })
      );
      const sheet = screen.getByTestId("private-writing-sheet");
      expect(sheet).toHaveAttribute("data-sheet-placement", "panel");
      const noTimer = within(sheet).getByRole("button", { name: "No timer" });
      expect(noTimer).toHaveAttribute("aria-pressed", "true");
      expect(noTimer).toHaveClass("min-h-11");
      fireEvent.click(within(sheet).getByRole("button", { name: "5m, a 5 minute session timer" }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Start private writing" }));
      const session = useBoardSessionStore.getState().session;
      expect(session?.privateWriting).toMatchObject({ startedBy: "owner" });
      expect(session?.timer).toMatchObject({
        durationMs: 300_000,
        label: PRIVATE_WRITING_TIMER_LABEL,
      });
      expect(screen.queryByTestId("private-writing-sheet")).toBeNull();
      // The slot: its count, and Reveal.
      expect(slot()).toHaveAttribute("data-status", "privateWriting");
      expect(slot()).toHaveTextContent("Writing · 1 hidden");
      expect(
        within(slot()).getByRole("button", { name: "Reveal everyone's private notes" })
      ).toBeTruthy();
    });

    it("my new notes are mine alone (Only you); a teammate's is colour only, and never opens", async () => {
      const { channel, sends } = openBoard();
      await run(channel, 30);
      act(() => void startPrivateWriting());
      writeSticky("m1", SECRET);
      await run(channel, 200);
      expect(find("m1")?.privateBy).toBe("owner");
      expect(objectEl("m1")).toHaveAttribute("data-private", "mine");
      expect(objectEl("m1")).toHaveTextContent(SECRET);
      expect(within(objectEl("m1")).getByText("Only you")).toBeTruthy();
      // A tab hung above the note, never over its words (they start at
      // its padding, top-left), at 12 px or more; no export takes it.
      const tab = objectEl("m1").querySelector<HTMLElement>("[data-only-you]")!;
      expect(tab.style.bottom).toBe("100%");
      expect(tab.style.top).toBe("");
      expect(parseFloat(tab.style.fontSize)).toBeGreaterThanOrEqual(12);
      expect(tab).toHaveAttribute("data-canvas-export-ignore", "true");
      expect(slot()).toHaveTextContent("Writing · 2 hidden");
      expect(onWire(sends, SECRET)).toBe(false);

      const sams = objectEl("h1");
      expect(sams).toHaveAttribute("data-private", "hidden");
      expect(sams).toHaveTextContent("Writing…");
      expect(sams).toHaveTextContent("Hidden until reveal");
      expect(sams.querySelector("[data-only-you]")).toBeNull();
      // A double-click opens nothing, and says why.
      await act(async () => {
        fireEvent.doubleClick(sams);
        await Promise.resolve();
      });
      expect(screen.queryByRole("textbox", { name: "Sticky note text" })).toBeNull();
      expect(getBoardNote()?.text).toBe(HIDDEN_EDIT_NOTE);
      // Nor any other way in (Enter, a menu's Edit).
      act(() => useCanvasStore.getState().setEditingObjectId("h1"));
      expect(useCanvasStore.getState().editingObjectId).toBeNull();
      // Authors stay hidden: the selection names nobody.
      expect(describeSelection([find("h1")!], authorOf(find("h1")!))).toBe(
        "Sticky note, hidden until reveal, selected"
      );
    });

    it("a sticky drawn out with the tool previews as mine, never as a teammate's", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => void startPrivateWriting());
      // The draft a drag with the Sticky tool sizes (the pointer machine's).
      const draft = makeDragDraft(
        { boardId: BOARD, z: 9, author: canvasAuthor(), id: "draft" },
        "sticky",
        { x: 0, y: 400 }
      );
      expect(draft).toMatchObject({ type: "sticky", privateBy: "owner" });
      act(() => useCanvasStore.getState().setDrawing({ ...draft, w: 160, h: 120 }));
      expect(objectEl("draft")).toHaveAttribute("data-private", "mine");
      expect(objectEl("draft")).not.toHaveTextContent("Writing…");
      act(() => useCanvasStore.getState().setDrawing(null));
    });

    it("a copy or a duplicate leaves a teammate's note out, and says so", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => void startPrivateWriting());
      writeSticky("m1", SECRET);
      const { result } = renderHook(() => useOpenCanvasActions());
      act(() => useCanvasStore.getState().setSelection(["h1", "m1"]));
      await act(async () => {
        result.current?.duplicate();
        await Promise.resolve();
      });
      expect(getBoardNote()?.text).toBe(HIDDEN_COPY_NOTE);
      const copies = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => !["h1", "pub", "m1"].includes(o.id)
      ) as WhiteboardSticky[];
      expect(copies).toHaveLength(1);
      // The copy is mine, and as private as anything I write now.
      expect(copies[0]).toMatchObject({ content: SECRET, privateBy: "owner" });
    });

    it("a copy and a cut leave a teammate's note out too, and say so: the cut leaves it on the board", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => void startPrivateWriting());
      writeSticky("m1", SECRET);
      const { result } = renderHook(() => useOpenCanvasActions());
      for (const action of ["copy", "cut"] as const) {
        dismissBoardNote();
        act(() => useCanvasStore.getState().setSelection(["h1", "m1"]));
        await act(async () => {
          result.current?.[action]();
          await Promise.resolve();
        });
        expect(getBoardNote()?.text, action).toBe(HIDDEN_COPY_NOTE);
        // What a paste would bring: mine alone.
        const copied = await readClipboardObjects(BOARD);
        expect(copied, action).toHaveLength(1);
        expect(copied[0]).toMatchObject({ type: "sticky", content: SECRET });
        // Sam's stays where it is.
        expect(find("h1"), action).toBeDefined();
      }
      // The cut took mine off the board, and only mine.
      expect(find("m1")).toBeUndefined();
      expect(find("pub")).toBeDefined();
    });

    it("its sheet, once off: Reveal for notes whose writers are here, Delete for those whose writers left", async () => {
      // A reload alone: Sam's note left hidden, and Sam gone.
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => openPrivateWritingSheet());
      const sheet = () => screen.getByTestId("private-writing-sheet");
      // Nothing here can reveal it: only Sam's device has its words.
      expect(within(sheet()).queryByRole("button", { name: /^Reveal/ })).toBeNull();
      expect(sheet()).toHaveTextContent("1 note stays hidden: its writer left");
      expect(sheet()).not.toHaveTextContent("earlier round");
      // Sam back: his client can reveal it, so Reveal, and no Delete.
      act(() =>
        useBoardPeopleStore.setState({
          people: new Map([
            ["sam-p", { id: "sam-p", name: "Sam", color: "#3b82f6", roomId: "sam" }],
          ]),
        })
      );
      expect(sheet()).toHaveTextContent("1 note still hidden.");
      expect(within(sheet()).getByRole("button", { name: "Reveal it" })).toHaveClass("min-h-11");
      expect(within(sheet()).queryByRole("button", { name: "Delete it" })).toBeNull();
      // Gone again: Delete, as the slot's (one undo step).
      act(() => useBoardPeopleStore.setState({ people: new Map() }));
      const del = within(sheet()).getByRole("button", { name: "Delete it" });
      expect(del).toHaveClass("min-h-11");
      fireEvent.click(del);
      expect(find("h1")).toBeUndefined();
      expect(find("pub")).toBeDefined();
      expect(screen.queryByTestId("private-writing-sheet")).toBeNull();
    });

    it("Reveal in the slot shows everyone's notes; what's left of a writer who's gone can be deleted", async () => {
      const { channel, sends } = openBoard();
      await run(channel, 30);
      act(() => void startPrivateWriting());
      writeSticky("m1", SECRET);
      await run(channel, 200);
      sends.mockClear();
      fireEvent.click(
        within(slot()).getByRole("button", { name: "Reveal everyone's private notes" })
      );
      await run(channel, 200);
      expect(find("m1")).toMatchObject({ content: SECRET, version: 2 });
      expect(find("m1")).not.toHaveProperty("privateBy");
      expect(objectEl("m1").querySelector("[data-only-you]")).toBeNull();
      expect(onWire(sends, SECRET)).toBe(true);
      // Said, in the slot and to a screen reader.
      expect(slot()).toHaveTextContent(NOTES_REVEALED);
      expect(board().querySelector('[role="status"]')).toHaveTextContent(NOTES_REVEALED);
      fireEvent.click(within(slot()).getByRole("button", { name: "OK, dismiss" }));
      // Sam has gone, and his words with him: his note stays hidden, and
      // the facilitator can delete it.
      expect(slot()).toHaveTextContent("A writer left 1 hidden");
      fireEvent.click(within(slot()).getByRole("button", { name: "Delete the hidden note" }));
      expect(find("h1")).toBeUndefined();
    });

    it("the connector's banner shows just above the writing line while the tool is armed, Reveal still there (PR 17)", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => void startPrivateWriting());
      writeSticky("m1", SECRET);
      await run(channel, 200);
      expect(slot()).toHaveAttribute("data-status", "privateWriting");
      act(() => useCanvasStore.getState().setTool("connector"));
      const banner = screen.getByTestId("connector-banner");
      expect(banner).toHaveTextContent("Click the source object, then click the target");
      // Above the slot, never in its place: Reveal is the run's way on.
      expect(banner.className).toContain(CONNECTOR_BANNER_ABOVE_SLOT);
      expect(banner.className).not.toContain(CONNECTOR_BANNER_PLACE);
      expect(slot()).toHaveAttribute("data-status", "privateWriting");
      fireEvent.click(
        within(slot()).getByRole("button", { name: "Reveal everyone's private notes" })
      );
      await run(channel, 200);
      expect(find("m1")).not.toHaveProperty("privateBy");
      // The connector's armed still: its banner stays above the run's
      // last word, Notes revealed, until that's put away.
      expect(slot()).toHaveAttribute("data-status", "privateWriting");
      expect(slot()).toHaveTextContent(NOTES_REVEALED);
      expect(screen.getByTestId("connector-banner").className).toContain(
        CONNECTOR_BANNER_ABOVE_SLOT
      );
      // Then what a writer who's gone left hidden, Delete beside it.
      fireEvent.click(within(slot()).getByRole("button", { name: "OK, dismiss" }));
      expect(slot()).toHaveTextContent("A writer left 1 hidden");
      expect(screen.getByTestId("connector-banner").className).toContain(
        CONNECTOR_BANNER_ABOVE_SLOT
      );
      fireEvent.click(within(slot()).getByRole("button", { name: "Delete the hidden note" }));
      // Nothing left to say: the banner's back in the slot's place.
      expect(screen.queryByTestId("board-status-slot")).toBeNull();
      expect(screen.getByTestId("connector-banner").className).toContain(CONNECTOR_BANNER_PLACE);
      act(() => useCanvasStore.getState().setTool("select"));
      expect(screen.queryByTestId("connector-banner")).toBeNull();
    });
  });

  describe("on a phone, 375 x 812", () => {
    beforeEach(() => {
      localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
      setScreen(375, 812);
      stubMedia((q) => q === "(pointer: coarse)");
    });

    it("a facilitator starts it from its sheet, from the bottom, 44 px buttons", async () => {
      const { channel } = openBoard();
      await run(channel, 30);
      act(() => openPrivateWritingSheet());
      const sheet = screen.getByTestId("private-writing-sheet");
      expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
      const start = within(sheet).getByRole("button", { name: "Start private writing" });
      expect(start).toHaveClass("min-h-11");
      fireEvent.click(start);
      expect(privateWritingOn(useBoardSessionStore.getState().session)).toBe(true);
      expect(slot()).toHaveTextContent("Writing · 1 hidden");
      // Over the dock, clear of Amr's corner, its count never cut: its words
      // wrap as a note's do, its 44 px Reveal beside or under them.
      expect(slot()).toHaveClass(...STATUS_SLOT_COMPACT.split(" "));
      const [words, reveal] = Array.from(slot().children) as HTMLElement[];
      expect(words).toHaveClass("line-clamp-2", "min-w-0");
      expect(words).not.toHaveClass("truncate");
      expect(reveal).toHaveClass("min-h-11", "shrink-0", "ml-auto");
      expect(reveal).toHaveAccessibleName("Reveal everyone's private notes");
      // While it is on, the sheet's Reveal.
      act(() => openPrivateWritingSheet());
      expect(screen.getByTestId("private-writing-count")).toHaveTextContent("1 note hidden");
      fireEvent.click(
        within(screen.getByTestId("private-writing-sheet")).getByRole("button", {
          name: "Reveal everyone's notes",
        })
      );
      expect(privateWritingOn(useBoardSessionStore.getState().session)).toBe(false);
    });

    it("a guest who writes is told only they see theirs, until OK; theirs show, Sam's don't", async () => {
      const { channel, sends } = openBoard({ as: "eve" });
      const owner = new SessionPeer("owner", channel, {
        boardId: BOARD,
        anchor: "owner",
        session: ownerRecord({ privateWriting: writing() }),
      });
      peers.push(owner);
      owner.sendSession();
      await run(channel, 60);
      expect(slot()).toHaveAttribute("data-status", "privateWriting");
      expect(slot()).toHaveTextContent("Only you see your notes");
      writeSticky("e1", SECRET);
      await run(channel, 200);
      expect(find("e1")?.privateBy).toBe("eve");
      expect(objectEl("e1")).toHaveAttribute("data-private", "mine");
      expect(objectEl("h1")).toHaveAttribute("data-private", "hidden");
      expect(onWire(sends, SECRET)).toBe(false);
      expect(owner.find("e1")).toMatchObject({ content: "", privateBy: "eve" });
      fireEvent.click(within(slot()).getByRole("button", { name: "OK, dismiss" }));
      expect(screen.queryByTestId("board-status-slot")).toBeNull();
      // The owner reveals: Eve's client sends hers.
      owner.sendSession({
        ...ownerRecord({ privateWriting: writing({ revealed: true }) }),
        epoch: 3,
      });
      await run(channel, 200);
      expect(owner.find("e1")).toMatchObject({ content: SECRET, version: 2 });
      expect(objectEl("e1")).not.toHaveAttribute("data-private");
      // She saw the run end: her board says so, her line long put away.
      expect(slot()).toHaveTextContent(NOTES_REVEALED);
      expect(board().querySelector('[role="status"]')).toHaveTextContent(NOTES_REVEALED);
    });
  });
});
