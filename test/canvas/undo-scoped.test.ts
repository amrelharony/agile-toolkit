/**
 * Undo that takes back only your own change (Canvas round 2, PR 11).
 *
 * A step holds the board as it was before an edit; its undo puts back
 * what differs from that copy, except what a teammate has changed since
 * the step was recorded (the canvas room notes each teammate's change as
 * it lands, lib/whiteboard/remote-changes), and writes only what it puts
 * back. Alone, it is the whole-board undo it was before: an equivalence
 * test pins that over representative steps, against a copy of the old
 * restore. The outcome names the step and lists what a teammate's edit
 * kept. Then the real canvas room on a fake wire, with new and OLD
 * clients in memory: a teammate's later edit stays everywhere, and an
 * undone "New round" brings the ballots back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => wire.room }));

import {
  useCanvasUndoStack,
  type ClockSet,
  type UndoOutcome,
} from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  WhiteboardConnector,
  WhiteboardObject,
  WhiteboardTimer,
  WhiteboardVoting,
} from "@/lib/stores/workspace-types";
import { noteRemoteChange } from "@/lib/whiteboard/remote-changes";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { withLiveClock } from "@/app/(tools)/canvas/lib/widget-use";
import {
  clockOf,
  sameClock,
  timerCarry,
  timerLength,
  timerStart,
  type TimerClock,
} from "@/app/(tools)/canvas/lib/timer-clock";
import { undoStepText } from "@/app/(tools)/canvas/hooks/use-undo-feedback";
import { newRoundPatch } from "@/app/(tools)/canvas/lib/vote-stats";
import {
  countNoun,
  describeStep,
  keptNote,
  restoreStep,
} from "@/app/(tools)/canvas/lib/scoped-undo";
import { frameFixture, stickyFixture, timerFixture, votingFixture } from "./object-fixtures";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-scoped";
const NOW = Date.parse("2026-12-14T10:00:00.000Z");

const sticky = (id: string, extra: Partial<WhiteboardObject> = {}) =>
  stickyFixture({ id, boardId: BOARD, x: 0, y: 0, ...extra } as Partial<
    Extract<WhiteboardObject, { type: "sticky" }>
  >) as WhiteboardObject;

const board = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const find = (id: string) => board().find((o) => o.id === id);
const setBoard = (objects: WhiteboardObject[]) =>
  act(() => useWorkspaceStore.setState({ whiteboardObjects: objects }));

/** An edit made here: one version on. */
function edit(id: string, patch: Partial<WhiteboardObject>) {
  const o = find(id)!;
  act(() =>
    useWorkspaceStore
      .getState()
      .upsertWhiteboardObjects([{ ...o, ...patch, version: o.version + 1 } as WhiteboardObject])
  );
}

/** A teammate's edit landing here, as the canvas room merges and notes it. */
function remote(by: string, id: string, patch: Partial<WhiteboardObject> | null) {
  const before = find(id);
  const after = patch
    ? ({
        ...(before ?? {}),
        ...patch,
        version: (before?.version ?? 0) + 1,
        updatedBy: by,
      } as WhiteboardObject)
    : undefined;
  act(() => {
    const store = useWorkspaceStore.getState();
    if (after) store.upsertWhiteboardObjects([after]);
    else store.removeWhiteboardObjects([id]);
    noteRemoteChange({ boardId: BOARD, changes: [{ id, before, after, by }] });
  });
}

/** What a board says, but for what any write moves (its version and when). */
const content = (list: readonly WhiteboardObject[]) =>
  list.map((o) => {
    const rest: Partial<WhiteboardObject> = { ...o };
    delete rest.version;
    delete rest.updatedAt;
    return rest;
  });

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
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

// ─── The old restore, copied: the whole board back, every object one version on ───

type Mark = ClockSet & { at: number };

function legacyRestoredClock(
  o: WhiteboardObject,
  live: WhiteboardObject | undefined,
  set: Mark | undefined,
  now: number
): WhiteboardObject {
  if (!set) return withLiveClock(o, live);
  if (o.type !== "timer" || live?.type !== "timer" || sameClock(live, set.clock)) return o;
  const carried = timerCarry(live, set.clock, o, set.at, now);
  return withLiveClock(o, { ...live, ...carried });
}

function legacyUndo(slice: WhiteboardObject[], current: WhiteboardObject[], clock: Mark[] = []) {
  const byId = new Map(current.map((o) => [o.id, o]));
  return structuredClone(slice).map((o) => {
    const live = byId.get(o.id);
    const set = clock.find((c) => c.id === o.id);
    return {
      ...legacyRestoredClock(o, live, set, NOW),
      version: Math.max(o.version, live?.version ?? 0) + 1,
    };
  });
}

describe("alone, undo is the whole-board undo it was", () => {
  const frame = frameFixture({ id: "f", boardId: BOARD, x: 0, y: 0, w: 600, h: 400, z: 1 });
  const inA = sticky("a", { x: 40, y: 60, z: 2, frameId: "f" });
  const inB = sticky("b", { x: 260, y: 60, z: 3, frameId: "f" });
  const out = sticky("c", { x: 900, y: 0, z: 4 });
  const link: WhiteboardConnector = {
    id: "ln",
    boardId: BOARD,
    type: "connector",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    z: 5,
    version: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    fromId: "a",
    toId: "c",
    stroke: "#94a3b8",
    strokeWidth: 2,
    routing: "straight",
  };
  const ended = timerFixture({
    id: "t",
    boardId: BOARD,
    durationSec: 300,
    running: false,
    remainingSec: 0,
  }) as WhiteboardTimer;

  /** Each step records itself (`push`, with the clock it sets) and makes its edit. */
  type Step = (push: (clock?: ClockSet[]) => void) => void;
  const steps: [string, WhiteboardObject[], Step, string][] = [
    [
      "a create",
      [inA],
      (push) => {
        push();
        act(() => {
          useWorkspaceStore.getState().upsertWhiteboardObjects([sticky("new", { z: 9 })]);
        });
      },
      "added a sticky",
    ],
    [
      "a move",
      [inA, inB, out],
      (push) => {
        push();
        edit("a", { x: 400, y: 300 });
        edit("c", { x: 1000 });
      },
      "moved 2 stickies",
    ],
    [
      "a delete, its connector cascading",
      [inA, out, link],
      (push) => {
        push();
        act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["a"]));
      },
      "deleted 2 objects",
    ],
    [
      "a style",
      [inA, inB],
      (push) => {
        push();
        edit("b", { color: "#fda4af" } as Partial<WhiteboardObject>);
      },
      "restyled a sticky",
    ],
    [
      "a frame's drag carrying its children (z too)",
      [frame, inA, inB, out],
      (push) => {
        push();
        edit("f", { x: 100, y: 50, z: 10 });
        edit("a", { x: 140, y: 110 });
        edit("b", { x: 360, y: 110 });
      },
      "moved 3 objects",
    ],
    [
      "a timer's fill (a new length at time's up), then its Start",
      [ended],
      (push) => {
        const t = find("t") as WhiteboardTimer;
        push([{ id: "t", clock: clockOf({ ...t, ...timerLength(600) } as WhiteboardTimer) }]);
        edit("t", timerLength(600));
        // Started since, live: no step of its own.
        edit("t", timerStart(find("t") as WhiteboardTimer, NOW - 30_000)!);
      },
      "changed a timer",
    ],
  ];

  it.each(steps)("%s: the same board as the old undo, and its redo", (_, start, step, label) => {
    setBoard(structuredClone(start));
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    const slice = structuredClone(board());
    let marks: Mark[] = [];
    step((clock) => {
      marks = (clock ?? []).map((c) => ({ ...c, at: NOW }));
      act(() => void result.current.pushSnapshot(undefined, clock));
    });
    const after = structuredClone(board());
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    const undone = structuredClone(board());
    expect(content(undone)).toEqual(content(legacyUndo(slice, after, marks)));
    expect(outcome!.label).toBe(label);
    expect(outcome!.kept).toEqual([]);
    // And Cmd+Shift+Z makes it again, as the old redo did.
    act(() => void result.current.redo());
    if (marks.length > 0) {
      // The fill's redo: its length again, and the run goes on (never
      // stopped by a redo, as before).
      expect(find("t")).toMatchObject({ durationSec: 600, running: true });
    } else {
      expect(content(board())).toEqual(content(legacyUndo(after, undone)));
    }
  });

  it("a timer's fill: Cmd+Z keeps the countdown a Start began since (PR 5's rule)", () => {
    setBoard([structuredClone(ended)]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    const t = find("t") as WhiteboardTimer;
    const fill: TimerClock = clockOf({ ...t, ...timerLength(600) } as WhiteboardTimer);
    act(() => void result.current.pushSnapshot(undefined, [{ id: "t", clock: fill }]));
    edit("t", timerLength(600));
    edit("t", timerStart(find("t") as WhiteboardTimer, NOW - 30_000)!);
    act(() => void result.current.undo());
    const back = find("t") as WhiteboardTimer;
    // Only the length's change goes; the run goes on (never ended by an undo).
    expect(back.running).toBe(true);
    expect(back.durationSec).toBe(300);
  });

  it("writes only what it puts back: an untouched object keeps its version", () => {
    setBoard([sticky("a"), sticky("b", { version: 4 })]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 50 });
    act(() => void result.current.undo());
    expect(find("a")).toMatchObject({ x: 0, version: 3 });
    expect(find("b")).toMatchObject({ version: 4 });
  });
});

describe("in a live room, undo takes back only your change", () => {
  it("a teammate's later edit to one of the step's objects stays, and is reported", () => {
    setBoard([sticky("a"), sticky("b")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    edit("b", { x: 100 });
    remote("sam", "b", { content: "Sam's words" } as Partial<WhiteboardObject>);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    expect(find("a")).toMatchObject({ x: 0 });
    // Kept as Sam left it: their words, and the move under them.
    expect(find("b")).toMatchObject({ x: 100, content: "Sam's words" });
    // The toast says what went back, and what was kept apart from it.
    expect(outcome).toEqual({
      label: "moved a sticky",
      restored: ["a"],
      kept: [{ id: "b", by: "sam" }],
      changed: true,
    });
  });

  it("a teammate's new object, or their edit of one the step left alone, stays unreported", () => {
    setBoard([sticky("a"), sticky("b")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    act(() => useWorkspaceStore.getState().upsertWhiteboardObjects([sticky("mine")]));
    remote("sam", "theirs", sticky("theirs"));
    remote("ana", "b", { x: 300 });
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    expect(find("mine")).toBeUndefined();
    expect(find("theirs")).toBeDefined();
    expect(find("b")).toMatchObject({ x: 300 });
    expect(outcome!.kept).toEqual([]);
    expect(outcome!.label).toBe("added a sticky");
  });

  it("a teammate's connector to what you made since keeps it, and says so", () => {
    setBoard([sticky("t")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    act(() => useWorkspaceStore.getState().upsertWhiteboardObjects([sticky("s"), sticky("x")]));
    const joins: WhiteboardConnector = {
      id: "c",
      boardId: BOARD,
      type: "connector",
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      z: 5,
      version: 0,
      createdAt: "2026-12-14T09:00:00.000Z",
      updatedAt: "2026-12-14T09:00:00.000Z",
      fromId: "s",
      toId: "t",
      stroke: "#94a3b8",
      strokeWidth: 2,
      routing: "straight",
    };
    remote("sam", "c", joins);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    // Sam's connector still has both its ends here, as on every peer.
    expect(find("c")).toBeDefined();
    expect(find("s")).toBeDefined();
    expect(find("x")).toBeUndefined();
    expect(outcome!.kept).toEqual([{ id: "s", by: "sam" }]);
  });

  it("a teammate's later change to all of the step takes nothing back, and says so", () => {
    setBoard([sticky("a")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    remote("sam", "a", { content: "Sam" } as Partial<WhiteboardObject>);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    expect(find("a")).toMatchObject({ x: 100, content: "Sam" });
    expect(outcome).toMatchObject({ restored: [], kept: [{ id: "a", by: "sam" }], changed: false });
  });

  it("a teammate's delete of one of the step's objects keeps it gone", () => {
    setBoard([sticky("a"), sticky("b")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    edit("b", { x: 100 });
    remote("sam", "b", null);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    expect(find("b")).toBeUndefined();
    expect(find("a")).toMatchObject({ x: 0 });
    expect(outcome!.kept).toEqual([{ id: "b", by: "sam" }]);
  });

  it("a teammate's change from before the step is part of it", () => {
    setBoard([sticky("a")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    remote("sam", "a", { content: "early" } as Partial<WhiteboardObject>);
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    act(() => void result.current.undo());
    expect(find("a")).toMatchObject({ x: 0, content: "early" });
  });

  it("a teammate's Start of a timer doesn't keep back the undo of your new length", () => {
    const t = timerFixture({ id: "t", boardId: BOARD, durationSec: 300, running: false });
    setBoard([t]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    const set = clockOf({ ...t, ...timerLength(600) } as WhiteboardTimer);
    act(() => void result.current.pushSnapshot(undefined, [{ id: "t", clock: set }]));
    edit("t", timerLength(600));
    remote("sam", "t", timerStart(find("t") as WhiteboardTimer, NOW - 10_000)!);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    const back = find("t") as WhiteboardTimer;
    expect(back.durationSec).toBe(300);
    expect(back.running).toBe(true);
    expect(outcome!.kept).toEqual([]);
  });

  it("redo keeps a teammate's change made since the undo", () => {
    setBoard([sticky("a"), sticky("b")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    edit("b", { x: 100 });
    act(() => void result.current.undo());
    remote("sam", "b", { content: "Sam" } as Partial<WhiteboardObject>);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.redo();
    });
    expect(find("a")).toMatchObject({ x: 100 });
    expect(find("b")).toMatchObject({ x: 0, content: "Sam" });
    expect(outcome!.kept).toEqual([{ id: "b", by: "sam" }]);
  });

  it("a redo a discarded step gives back still keeps a teammate's change, past a pruning", () => {
    setBoard([sticky("x"), sticky("y")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("x", { x: 100 });
    act(() => void result.current.undo());
    remote("sam", "x", { content: "Sam" } as Partial<WhiteboardObject>);
    // A template added from the gallery: its step holds the redo aside.
    let token: number | null = null;
    act(() => {
      token = result.current.pushSnapshot();
    });
    // A busy room: the touch log is pruned while the step is newest.
    for (let i = 1; i < 100; i++) remote("ana", "y", { x: i });
    // The gallery toast's Undo: the step goes, and the redo comes back.
    act(() => void result.current.discardSnapshot(token));
    act(() => void result.current.redo());
    expect(find("x")).toMatchObject({ x: 0, content: "Sam" });
  });

  it("an undone New round starts the next round with the step's ballots", () => {
    const v = votingFixture({
      id: "v",
      boardId: BOARD,
      revealed: true,
      votes: { ana: "3", sam: "5" },
    });
    setBoard([v]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("v", newRoundPatch(v));
    act(() => void result.current.undo());
    expect(find("v")).toMatchObject({ round: 2, revealed: true, votes: { ana: "3", sam: "5" } });
  });
});

describe("with the board open in another tab of the browser", () => {
  /** The board as the other tab saved it, read here (workspace-store's storage listener). */
  async function otherTabSaved(objects: WhiteboardObject[]) {
    const { persist, getState } = useWorkspaceStore;
    const { name, version } = persist.getOptions();
    const state = { ...getState(), whiteboardObjects: objects };
    localStorage.setItem(name!, JSON.stringify({ state, version }));
    await act(async () => void (await persist.rehydrate()));
  }

  it("undo here keeps what was done there since", async () => {
    setBoard([sticky("a"), sticky("b"), sticky("gone")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    const theirs = sticky("b", { content: "Typed there", version: 2 } as Partial<WhiteboardObject>);
    await otherTabSaved([find("a")!, theirs, sticky("new")]);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    expect(board().map((o) => o.id)).toEqual(["a", "b", "new"]);
    expect(find("a")).toMatchObject({ x: 0 });
    expect(find("b")).toMatchObject({ content: "Typed there" });
    expect(outcome).toMatchObject({ label: "moved a sticky", restored: ["a"], kept: [] });
  });

  it("says so when it keeps what this tab changed too", async () => {
    setBoard([sticky("a")]);
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => void result.current.pushSnapshot());
    edit("a", { x: 100 });
    await otherTabSaved([{ ...find("a")!, x: 300, version: 3 }]);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    expect(find("a")).toMatchObject({ x: 300 });
    expect(undoStepText(outcome!, "undo", () => null)).toBe(
      "Nothing undone: another tab changed it"
    );
  });
});

describe("the step's words", () => {
  it("names what the step did, by kind", () => {
    const a = sticky("a");
    expect(countNoun([a])).toBe("a sticky");
    expect(countNoun([a, a])).toBe("2 stickies");
    expect(countNoun([a, frameFixture()])).toBe("2 objects");
    expect(countNoun([timerFixture()])).toBe("a timer");
    expect(describeStep([a], [{ ...a, w: 300 }], ["a"])).toBe("resized a sticky");
    expect(describeStep([a], [{ ...a, content: "x" } as WhiteboardObject], ["a"])).toBe(
      "edited a sticky"
    );
    expect(describeStep([a], [{ ...a, locked: true }], ["a"])).toBe("locked a sticky");
    expect(describeStep([a], [], ["a"])).toBe("deleted a sticky");
  });

  it("says who kept what", () => {
    const names: Record<string, string> = { sam: "Sam", ana: "Ana" };
    const nameOf = (id: string) => names[id] ?? null;
    expect(keptNote([], nameOf)).toBeNull();
    expect(keptNote([{ by: "sam" }], nameOf)).toBe("1 kept: Sam changed it");
    expect(keptNote([{ by: "sam" }, { by: "sam" }], nameOf)).toBe("2 kept: Sam changed them");
    expect(keptNote([{ by: "sam" }, { by: "ana" }], nameOf)).toBe(
      "2 kept: Sam and Ana changed them"
    );
    expect(keptNote([{ by: "lee" }], nameOf)).toBe("1 kept: a teammate changed it");
    expect(keptNote([{ by: "sam" }, { by: "lee" }, { by: "ana" }], nameOf)).toBe(
      "3 kept: teammates changed them"
    );
  });

  it("restoreStep keeps the step's order, then what a teammate made", () => {
    const a = sticky("a", { version: 1 });
    const b = sticky("b", { version: 1 });
    const out = restoreStep([a, b], [{ ...b, version: 2, x: 5 }, sticky("t")], {
      touches: (id) => (id === "t" ? [{ seq: 1, beforeVersion: -1, live: false, by: "sam" }] : []),
      restore: (o, live) => ({ ...o, version: Math.max(o.version, live?.version ?? 0) + 1 }),
    });
    expect(out.next.map((o) => o.id)).toEqual(["a", "b", "t"]);
    expect(out.written.map((o) => [o.id, o.version])).toEqual([
      ["a", 2],
      ["b", 3],
    ]);
    expect(out.removed).toEqual([]);
  });
});

describe("the canvas room on a fake wire, with an old client", () => {
  const settle = async (channel: FakeChannel) => {
    // Out: the room's 100 ms gap between patches. In: its flush.
    await act(() => new Promise((r) => setTimeout(r, 130)));
    channel.deliver();
    await act(async () => {});
  };

  function mount(start: WhiteboardObject[]) {
    // The room's inbound merge in a microtask, not a frame.
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.mocked(Date.now).mockRestore();
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "me");
    setBoard(structuredClone(start));
    const sam = new Peer("sam", channel, "new", start);
    const ana = new Peer("ana", channel, "new", start);
    const old = new Peer("old", channel, "old", start);
    const hook = renderHook(() => {
      useCanvasRoom({ roomId: BOARD, boardId: BOARD });
      return useCanvasUndoStack(BOARD);
    });
    return { channel, sam, ana, old, undo: hook.result };
  }

  it("a teammate's later edit stays on every client, old ones too", async () => {
    const start = [
      sticky("a", { createdBy: "me", updatedBy: "me" }),
      sticky("b", { createdBy: "sam", updatedBy: "sam" }),
    ];
    const { channel, sam, ana, old, undo } = mount(start);
    await settle(channel);
    act(() => void undo.current.pushSnapshot());
    edit("a", { x: 100 });
    edit("b", { x: 100 });
    await settle(channel);
    sam.update("b", { content: "Sam's words" } as Partial<WhiteboardObject>);
    await settle(channel);
    expect(find("b")).toMatchObject({ content: "Sam's words", x: 100 });
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = undo.current.undo();
    });
    await settle(channel);
    expect(outcome!.kept).toEqual([{ id: "b", by: "sam" }]);
    for (const view of [board(), sam.objects, ana.objects, old.objects]) {
      const byId = new Map(view.map((o) => [o.id, o]));
      expect(byId.get("a")).toMatchObject({ x: 0 });
      expect(byId.get("b")).toMatchObject({ x: 100, content: "Sam's words" });
    }
  });

  it("a delete of a teammate's sticky sticks on new and old clients", async () => {
    const start = [
      sticky("a", { createdBy: "me", updatedBy: "me" }),
      sticky("b", { createdBy: "sam", updatedBy: "sam" }),
    ];
    const { channel, sam, ana, old } = mount(start);
    edit("a", { x: 10 });
    await settle(channel);
    act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["b"]));
    await settle(channel);
    for (const p of [sam, ana, old]) p.heartbeat();
    await settle(channel);
    for (const view of [board(), sam.objects, ana.objects, old.objects]) {
      expect(view.map((o) => o.id)).toEqual(["a"]);
    }
  });

  it("a delete that's the first change after opening the board sticks too", async () => {
    const start = [
      sticky("a", { createdBy: "me", updatedBy: "me" }),
      sticky("b", { createdBy: "sam", updatedBy: "sam" }),
    ];
    // An idle room: nothing has come in or gone out since it opened.
    const { channel, sam, ana, old } = mount(start);
    act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["b"]));
    await settle(channel);
    // Only the removal went: no copy of the rest of the board.
    expect(channel.patches.flatMap((p) => p.patch.upserted.map((o) => o.id))).toEqual(["b"]);
    for (const p of [sam, ana, old]) p.heartbeat();
    await settle(channel);
    for (const view of [board(), sam.objects, ana.objects, old.objects]) {
      expect(view.map((o) => o.id)).toEqual(["a"]);
    }
  });

  it("an undone New round brings the ballots back on every new client", async () => {
    const v = votingFixture({
      id: "v",
      boardId: BOARD,
      createdBy: "me",
      updatedBy: "me",
      revealed: true,
      votes: { ana: "3", sam: "5" },
    });
    const { channel, sam, ana, old, undo } = mount([v]);
    await settle(channel);
    act(() => void undo.current.pushSnapshot());
    edit("v", newRoundPatch(v));
    await settle(channel);
    for (const p of [sam, ana]) {
      expect(p.find("v")).toMatchObject({ round: 1, votes: {}, revealed: false });
    }
    act(() => void undo.current.undo());
    await settle(channel);
    for (const view of [board(), sam.objects, ana.objects]) {
      expect(view[0]).toMatchObject({ round: 2, revealed: true, votes: { ana: "3", sam: "5" } });
    }
    // The old client never left its frozen reveal.
    expect((old.find("v") as WhiteboardVoting).votes).toEqual({ ana: "3", sam: "5" });
  });
});
