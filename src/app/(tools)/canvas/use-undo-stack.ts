"use client";

/**
 * Snapshot-based undo/redo for the canvas's whiteboard-objects slice.
 *
 * The workspace store doesn't go through `withTimeTravel` (it's shared
 * across 100+ tools and wrapping it would force every tool into the
 * snapshot protocol). Instead, the canvas snapshots its own per-board
 * objects array at edit boundaries (pointer-up after a drag/draw,
 * delete, paste, etc.) and pushes onto a ring-buffer kept in this hook.
 *
 * Limitations:
 *  - 50 snapshots per board; oldest discarded
 *  - Undo takes back only this person's own change: it puts back what
 *    differs from the step's snapshot, except what a teammate has changed
 *    since the step was recorded (lib/scoped-undo; their changes come
 *    from the canvas room, lib/whiteboard/remote-changes), or another tab
 *    of this browser. Only what it puts back is written, one version on,
 *    so a live room keeps every teammate's later edit. Alone, the board
 *    comes back as the whole snapshot did before
 *  - Doesn't snapshot the camera or selection (the board reveals what an
 *    undo puts back off-screen, from its outcome)
 *  - Never winds a timer's clock back: it runs on as it is now (a
 *    timer's Start and Pause add no step; lib/widget-use). A step that
 *    set it (a Reset, ±1m, a new length) puts it back as it was when
 *    nothing has moved it since, or else takes back that change alone
 *    (timerCarry)
 *
 * Why not `withTimeTravel`? It registers a per-tool middleware and binds
 * to a single Zustand store. The workspace store is shared; per-tool
 * snapshots of *just whiteboardObjects* are cheaper and don't risk
 * undoing unrelated tool state.
 *
 * Every step has an id, handed back as a token by `pushSnapshot` /
 * `pushUndoEffect`. With it the code that recorded a step can ask
 * whether it is still the newest (`isTopSnapshot`: an "Undo" toast must
 * not take back a later edit) or take it back off unused
 * (`discardSnapshot`: a gesture recorded on its first move, then
 * cancelled by a pinch, after putting back what it touched itself).
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  boardChanges,
  onRemoteChange,
  type RemoteObjectChange,
} from "@/lib/whiteboard/remote-changes";
import { withLiveClock } from "./lib/widget-use";
import { withLivePrivacy } from "@/lib/whiteboard/private-writing";
import { withStamps } from "@/lib/whiteboard/stamps";
import { clockOf, sameClock, timerCarry, type TimerClock } from "./lib/timer-clock";
import {
  OTHER_TAB,
  describeStep,
  isLiveChange,
  restoreStep,
  restoredVote,
  type Touch,
} from "./lib/scoped-undo";

const STACK_LIMIT = 50;

/**
 * Names one undo step. Ids only ever grow, across every board and mount,
 * so a token kept from an earlier step never names a later one.
 */
export type UndoToken = number;

let lastUndoId = 0;

/**
 * A change outside the board's objects that an edit on the canvas made,
 * for Cmd+Z to take back with it and Cmd+Shift+Z to make again: a live
 * Sprint board card's move or rename writes its story
 * (lib/live-card-writer), which a snapshot of the objects can't restore
 * (the board lays the card out from the story again straight after). Each
 * must leave alone what has changed since, as the writer's do.
 */
export interface CanvasUndoEffect {
  undo: () => void;
  redo: () => void;
}

/** A timer's clock as an edit sets it (a Reset, ±1m, a new length). */
export interface ClockSet {
  id: string;
  clock: TimerClock;
}

/** A ClockSet, and when it was set (ms). */
type ClockMark = ClockSet & { at: number };

/** One undo step: the board's objects as they were, a change elsewhere, or both. */
interface UndoEntry {
  /** The step's token. It keeps it across undo and redo: it is the same edit. */
  id: UndoToken;
  slice: WhiteboardObject[] | null;
  effect?: CanvasUndoEffect;
  /**
   * The timers whose clock this step set (a Reset, ±1m, a new length),
   * each with the clock it left and when (`at`, ms). Its undo and redo
   * put that clock back if it is still so; if a Start, a Pause or its
   * end has moved it since, they keep that and take back (or make again)
   * only what the step changed (timerCarry). Every other timer's clock
   * runs on as it is (withLiveClock).
   */
  clock?: readonly ClockMark[];
  /**
   * What this step's push took off the stacks, given back if it is
   * discarded: the redo steps it cleared, and the oldest step it pushed
   * out of a full stack. Only the newest step keeps them (see `push`).
   */
  prevRedo: UndoEntry[];
  evicted?: UndoEntry;
  /**
   * How many teammates' changes had landed when it was recorded: those
   * after it (their Touch's seq) are its remoteTouched, which its undo
   * or redo keeps as they are.
   */
  since: number;
}

/**
 * What an undo or a redo did, for the board to say and show: what the
 * step did ("moved 3 stickies"), what it put back that is on the board,
 * and the step's objects a teammate has changed since, kept as they are.
 */
export interface UndoOutcome {
  label: string;
  restored: string[];
  kept: { id: string; by?: string }[];
  /**
   * Whether it took anything back (or made it again): an object put back
   * or taken away, or a change elsewhere (a live card's story). Not when
   * a teammate's later changes kept every one of the step's objects.
   */
  changed: boolean;
}

/** What UI outside the canvas can do to an open board's stack. */
interface OpenBoardStack {
  push: (effect?: CanvasUndoEffect) => UndoToken | null;
  isTop: (token: UndoToken) => boolean;
  discard: (token: UndoToken) => boolean;
  /** Whether a step to undo or redo was recorded at or after `token`'s. */
  hasStepSince: (token: UndoToken) => boolean;
}

/**
 * The open canvas's stack for each board, so UI outside the canvas (the
 * template gallery) can record its own undo step, and its toast take it
 * back.
 */
const openBoards = new Map<string, OpenBoardStack>();

/**
 * Record an undo step on `boardId`'s canvas, if it is open, before
 * changing the board's objects from outside it. Without one, Cmd+Z right
 * after would restore the snapshot from before the previous edit: the
 * change and that earlier edit would both go. `effect` is what the change
 * sets beyond the objects (a template's board settings), for Cmd+Z and
 * Cmd+Shift+Z to take back and make again with them. Returns the step's
 * token (see `pushSnapshot`), or null when the board isn't open.
 */
export function pushBoardSnapshot(boardId: string, effect?: CanvasUndoEffect): UndoToken | null {
  return openBoards.get(boardId)?.push(effect) ?? null;
}

/**
 * The "Undo" toast's revert for a change made from outside the canvas (a
 * template added from the gallery) whose step `token` names (from
 * pushBoardSnapshot), kept the same step as Cmd+Z. While that step is
 * still the board's newest, `takeBack` removes what the change added
 * (only that, so a collaborator's edits since stay) and the step comes
 * off the stack unused (discardSnapshot): the next Cmd+Z takes back the
 * edit before it, not an empty step. Once a newer step is on top it does
 * nothing, as the canvas's own toasts (useUndoToast): a step below still
 * holds the change, so Cmd+Z would bring it back; nor once Cmd+Z has taken
 * it back itself. When no stack holds the step, `takeBack` just runs:
 * there's none to keep in step (`token` null: the board wasn't open), or
 * the canvas has since moved to another board or closed, which emptied
 * its stack (the toast outlives that: it isn't the canvas's). Returns
 * whether it did.
 */
export function takeBackBoardStep(
  boardId: string,
  token: UndoToken | null,
  takeBack: () => void
): boolean {
  if (token !== null) {
    const stack = openBoards.get(boardId);
    if (stack?.isTop(token)) {
      takeBack();
      stack.discard(token);
      return true;
    }
    // A newer step (its board has the change), or this one undone and
    // waiting to be redone: the change is Cmd+Z's and Cmd+Shift+Z's now.
    if (stack?.hasStepSince(token)) return false;
  }
  takeBack();
  return true;
}

/** Whether a board has a step to undo, and one to redo. */
export interface UndoAvailability {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

const NOTHING_TO_UNDO: UndoAvailability = Object.freeze({ canUndo: false, canRedo: false });

// Undo / Redo availability for each open board, kept beside `openBoards`
// for buttons rendered outside the canvas (a phone's top bar): the
// stacks are refs, which re-render nothing. Each board's entry belongs to
// the canvas that last opened it; like `openBoards`, only that one can
// change or clear it.
const availability = new Map<string, UndoAvailability>();
const availabilityOwners = new Map<string, object>();
const availabilityListeners = new Set<() => void>();

function setAvailability(boardId: string, next: UndoAvailability | null) {
  const current = availability.get(boardId);
  if (next === null) {
    if (!current) return;
    availability.delete(boardId);
  } else {
    // Same answer, same object: readers re-render only on a change.
    if (current && current.canUndo === next.canUndo && current.canRedo === next.canRedo) return;
    availability.set(boardId, next);
  }
  availabilityListeners.forEach((listener) => listener());
}

/** Told of each new step: what offered to undo the one before it can't any more. */
const stepListeners = new Set<() => void>();

export function onUndoStep(listener: () => void): () => void {
  stepListeners.add(listener);
  return () => {
    stepListeners.delete(listener);
  };
}

function subscribeAvailability(listener: () => void) {
  availabilityListeners.add(listener);
  return () => {
    availabilityListeners.delete(listener);
  };
}

/**
 * Whether `boardId`'s open canvas has something to undo and to redo, for
 * disabling Undo / Redo buttons. Updates on every push, undo, redo and
 * discard, and goes back to nothing when the canvas switches board or
 * closes. Nothing for a board that isn't open.
 */
export function useUndoAvailability(boardId: string | null | undefined): UndoAvailability {
  return useSyncExternalStore(
    subscribeAvailability,
    () => (boardId ? (availability.get(boardId) ?? NOTHING_TO_UNDO) : NOTHING_TO_UNDO),
    () => NOTHING_TO_UNDO
  );
}

/**
 * Deep-clone a list of whiteboard objects.
 *
 * The previous shallow `({ ...o })` only copied the top-level fields and
 * shared every nested array/object (tags, votes, points, sourceRef,
 * columns, options, etc.) with the workspace store. If anything in the
 * codebase ever mutated those nested structures in-place (e.g. an
 * accidental `o.tags.push(...)` from a future tool), the mutation would
 * retroactively rewrite undo history. structuredClone is fast enough for
 * our snapshot rate (~1 Hz max — one push per drag/resize/paste/delete);
 * the JSON fallback keeps older runtimes happy without poisoning the
 * stack with shared references.
 */
function deepCloneSlice(slice: WhiteboardObject[]): WhiteboardObject[] {
  return typeof structuredClone === "function"
    ? structuredClone(slice)
    : (JSON.parse(JSON.stringify(slice)) as WhiteboardObject[]);
}

/**
 * Cheap equality heuristic for two whiteboard-object snapshots: compare
 * length + total version sum. Catches the common "user pressed Cmd+S
 * twice / pushSnapshot ran on a no-op gesture" case without paying the
 * cost of a full JSON.stringify comparison on 500-object boards. Two
 * snapshots can theoretically collide on length + version-sum without
 * being identical (one object's +1 version offsetting another's -1),
 * but in practice version numbers only ever increase — so a collision
 * is the snapshot we'd want to drop anyway.
 */
function snapshotsEqual(a: WhiteboardObject[], b: WhiteboardObject[]): boolean {
  if (a.length !== b.length) return false;
  let aSum = 0;
  let bSum = 0;
  for (const o of a) aSum += o.version;
  for (const o of b) bSum += o.version;
  return aSum === bSum;
}

/** A deep copy of `boardId`'s objects as they are now. */
const currentSlice = (boardId: string) =>
  deepCloneSlice(
    (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === boardId)
  );

/** How many teammates' changes land between two prunings of the touch log. */
const PRUNE_EVERY = 100;

export function useCanvasUndoStack(activeBoardId: string | null) {
  const undoStack = useRef<UndoEntry[]>([]);
  const redoStack = useRef<UndoEntry[]>([]);
  // The board the stacks are for. An edit that finishes after a switch
  // (photos read, a PDF's pages drawn, a clipboard) still calls the push
  // of the board it began on: its step has no place among this one's, and
  // undone here it would empty this board and write the other's again.
  const stacksOf = useRef<string | null>(null);
  // We snapshot the *previous* state when a mutation is about to be
  // applied externally. `pushSnapshot()` is called from edit pointer-up,
  // delete, paste, etc.

  // Teammates' changes on this board as they land (the canvas room's
  // noteRemoteChange), by object, oldest first, and how many have
  // landed: a step keeps back each object one of them changed after it
  // was recorded (its `since`).
  const touches = useRef(new Map<string, Touch[]>());
  const landed = useRef(0);

  // This canvas's claim on its board's availability entry.
  const owner = useRef({}).current;
  const publishAvailability = useCallback(() => {
    if (!activeBoardId || availabilityOwners.get(activeBoardId) !== owner) return;
    setAvailability(activeBoardId, {
      canUndo: undoStack.current.length > 0,
      canRedo: redoStack.current.length > 0,
    });
  }, [activeBoardId, owner]);

  // Reset stacks when switching boards — undo from another board is
  // meaningless on this one.
  useEffect(() => {
    undoStack.current = [];
    redoStack.current = [];
    stacksOf.current = activeBoardId;
    touches.current = new Map();
    landed.current = 0;
    if (!activeBoardId) return;
    availabilityOwners.set(activeBoardId, owner);
    setAvailability(activeBoardId, NOTHING_TO_UNDO);
    const hear = (changes: readonly RemoteObjectChange[]) => {
      landed.current += 1;
      const seq = landed.current;
      for (const c of changes) {
        const list = touches.current.get(c.id) ?? [];
        list.push({
          seq,
          by: c.by,
          beforeVersion: c.before ? c.before.version : -1,
          live: isLiveChange(c.before, c.after),
        });
        touches.current.set(c.id, list);
      }
      // What no step still on the stacks can ask about goes, nor any the
      // newest step would give back if discarded (its prevRedo, evicted).
      if (seq % PRUNE_EVERY !== 0) return;
      let oldest = seq;
      for (const s of undoStack.current) oldest = Math.min(oldest, s.since);
      for (const s of redoStack.current) oldest = Math.min(oldest, s.since);
      const top = undoStack.current[undoStack.current.length - 1];
      for (const s of top?.prevRedo ?? []) oldest = Math.min(oldest, s.since);
      if (top?.evicted) oldest = Math.min(oldest, top.evicted.since);
      touches.current.forEach((list, id) => {
        const left = list.filter((t) => t.seq > oldest);
        if (left.length > 0) touches.current.set(id, left);
        else touches.current.delete(id);
      });
    };
    const stops = [
      onRemoteChange((change) => {
        if (change.boardId === activeBoardId) hear(change.changes);
      }),
    ];
    // What another tab of this browser saved, as this one reads it, is no
    // step of this tab's either: undone here, it would be gone there too.
    const here = (all: readonly WhiteboardObject[] | undefined) =>
      (all ?? []).filter((o) => o.boardId === activeBoardId);
    let before: readonly WhiteboardObject[] = [];
    const { persist } = useWorkspaceStore;
    stops.push(
      persist.onHydrate((s) => {
        before = here(s.whiteboardObjects);
      }),
      persist.onFinishHydration((s) => {
        const changes = boardChanges(before, here(s.whiteboardObjects), () => OTHER_TAB);
        if (changes.length > 0) hear(changes);
      })
    );
    return () => {
      stops.forEach((stop) => stop());
      if (availabilityOwners.get(activeBoardId) !== owner) return;
      availabilityOwners.delete(activeBoardId);
      setAvailability(activeBoardId, null);
    };
  }, [activeBoardId, owner]);

  const push = useCallback(
    (entry: Pick<UndoEntry, "slice" | "effect" | "clock">): UndoToken => {
      lastUndoId += 1;
      stepListeners.forEach((listener) => listener());
      // A step is discarded straight after its own push (a gesture
      // cancelled part-way), so once a newer one is recorded the step
      // below lets go of what its push took off. Kept longer, every step
      // would hold up to a stack's worth of board copies.
      const below = undoStack.current[undoStack.current.length - 1];
      if (below) {
        below.prevRedo = [];
        below.evicted = undefined;
      }
      // Any new edit invalidates the redo stack. Kept on the step, in
      // case the step is discarded unused; so is the step a full stack
      // drops to make room.
      const step: UndoEntry = {
        ...entry,
        id: lastUndoId,
        prevRedo: redoStack.current,
        since: landed.current,
      };
      undoStack.current.push(step);
      if (undoStack.current.length > STACK_LIMIT) step.evicted = undoStack.current.shift();
      redoStack.current = [];
      publishAvailability();
      return lastUndoId;
    },
    [publishAvailability]
  );

  /**
   * Snapshot the board before an edit; `effect` is what the edit changes
   * elsewhere, and `clock` the timers whose clock it sets, as it sets
   * them (UndoEntry).
   * Returns the token of the step that undoes the edit, or null when no
   * board is open, or another one by now (stacksOf). When the board hasn't
   * changed since the newest step was recorded, that step stands for this
   * edit too: it is handed over with a new token, and the one it had is
   * spent.
   */
  const pushSnapshot = useCallback(
    (effect?: CanvasUndoEffect, clock?: readonly ClockSet[]): UndoToken | null => {
      if (!activeBoardId || stacksOf.current !== activeBoardId) return null;
      const slice = currentSlice(activeBoardId);
      const at = Date.now();
      const set = clock?.map((c): ClockMark => ({ id: c.id, clock: { ...c.clock }, at }));
      // Skip when this snapshot matches the top of the undo stack — no-op
      // pushes (e.g. an align that returns early, a paste of zero items
      // wrapped by a snapshot, undo→redo cycles) would otherwise bloat
      // the stack and force users to mash Cmd+Z through empty entries
      // before reaching a real edit. Never when either step changes
      // something elsewhere: that's a step of its own.
      const top = undoStack.current[undoStack.current.length - 1];
      if (!effect && top?.slice && !top.effect && snapshotsEqual(slice, top.slice)) {
        // Undoing it now would change nothing, so the edit about to be
        // made owns it: its "Undo" toast can check it, a cancelled
        // gesture discard it. Whoever held the old token can do neither.
        lastUndoId += 1;
        top.id = lastUndoId;
        stepListeners.forEach((listener) => listener());
        // It holds the board as it is now: a teammate's change before now
        // is in it, so only the ones from here on are kept back.
        top.since = landed.current;
        if (set?.length) {
          const kept = (top.clock ?? []).filter((c) => !set.some((n) => n.id === c.id));
          top.clock = kept.concat(set);
        }
        return top.id;
      }
      return push({ slice, effect, clock: set?.length ? set : undefined });
    },
    [activeBoardId, push]
  );

  /**
   * Record an edit that changed nothing on the board for good, only
   * `effect`'s data: a live card's move, which the board then lays out.
   */
  const pushUndoEffect = useCallback(
    (effect: CanvasUndoEffect): UndoToken | null =>
      activeBoardId && stacksOf.current === activeBoardId ? push({ slice: null, effect }) : null,
    [activeBoardId, push]
  );

  /** Whether `token`'s step is still the newest: Cmd+Z would take back that edit. */
  const isTopSnapshot = useCallback(
    (token: UndoToken | null | undefined): boolean =>
      token != null && undoStack.current[undoStack.current.length - 1]?.id === token,
    []
  );

  /**
   * Take `token`'s step back off the stack, unused, when it is still the
   * newest; any other step stays. Nothing is restored: the caller has
   * already put back what its edit touched (only those objects, so a
   * collaborator's edits in the meantime stay), and an effect's change
   * is left as it is. The stacks are as before the push: the redo steps
   * it cleared and the oldest step it pushed out come back. Returns
   * whether the step was discarded.
   */
  const discardSnapshot = useCallback(
    (token: UndoToken | null | undefined): boolean => {
      const top = undoStack.current[undoStack.current.length - 1];
      if (token == null || top?.id !== token) return false;
      undoStack.current.pop();
      if (top.evicted) undoStack.current.unshift(top.evicted);
      // Only into an empty redo stack: steps undone since the push are
      // newer than the ones it cleared.
      if (redoStack.current.length === 0) redoStack.current = top.prevRedo;
      publishAvailability();
      return true;
    },
    [publishAvailability]
  );

  useEffect(() => {
    if (!activeBoardId) return;
    const stack: OpenBoardStack = {
      push: (effect) => pushSnapshot(effect),
      isTop: isTopSnapshot,
      discard: discardSnapshot,
      // Ids only grow: a step with `token` or a later one is that step
      // (undone or not), or one recorded after it (or handed a new token
      // then, by pushSnapshot), never one from before it.
      hasStepSince: (token) =>
        undoStack.current.some((s) => s.id >= token) ||
        redoStack.current.some((s) => s.id >= token),
    };
    openBoards.set(activeBoardId, stack);
    return () => {
      if (openBoards.get(activeBoardId) === stack) openBoards.delete(activeBoardId);
    };
  }, [activeBoardId, pushSnapshot, isTopSnapshot, discardSnapshot]);

  // A teammate's changes to `id` since `since`, oldest first.
  const touchesSince = useCallback(
    (since: number) =>
      (id: string): readonly Touch[] =>
        (touches.current.get(id) ?? []).filter((t) => t.seq > since),
    []
  );

  /**
   * Take back the newest step: only this person's change (UndoOutcome
   * says what, and what a teammate's later edit kept), or null when
   * there's nothing to undo.
   */
  const undo = useCallback((): UndoOutcome | null => {
    if (!activeBoardId || undoStack.current.length === 0) return null;
    const previous = undoStack.current.pop()!;
    // Stash current state for redo BEFORE applying the previous. Its
    // clocks are the ones the undo leaves; the teammates' changes it
    // keeps back are the ones after now.
    const back: UndoEntry = {
      id: previous.id,
      slice: previous.slice && currentSlice(activeBoardId),
      effect: previous.effect,
      prevRedo: [],
      since: landed.current,
    };
    redoStack.current.push(back);
    publishAvailability();
    let outcome: UndoOutcome = {
      label: "the last change",
      restored: [],
      kept: [],
      changed: !!previous.effect,
    };
    if (previous.slice) {
      const done = applyBoardStep(
        activeBoardId,
        previous.slice,
        touchesSince(previous.since),
        previous.clock,
        "undo"
      );
      back.clock = done.clock;
      outcome = { ...done.outcome, changed: done.outcome.changed || outcome.changed };
    }
    previous.effect?.undo();
    return outcome;
  }, [activeBoardId, publishAvailability, touchesSince]);

  /** Make the newest undone step again, as `undo` takes one back. */
  const redo = useCallback((): UndoOutcome | null => {
    if (!activeBoardId || redoStack.current.length === 0) return null;
    const next = redoStack.current.pop()!;
    // A redone step cleared no redo steps of its own.
    const again: UndoEntry = {
      id: next.id,
      slice: next.slice && currentSlice(activeBoardId),
      effect: next.effect,
      prevRedo: [],
      since: landed.current,
    };
    undoStack.current.push(again);
    publishAvailability();
    let outcome: UndoOutcome = {
      label: "the last change",
      restored: [],
      kept: [],
      changed: !!next.effect,
    };
    if (next.slice) {
      const done = applyBoardStep(
        activeBoardId,
        next.slice,
        touchesSince(next.since),
        next.clock,
        "redo"
      );
      again.clock = done.clock;
      outcome = { ...done.outcome, changed: done.outcome.changed || outcome.changed };
    }
    next.effect?.redo();
    return outcome;
  }, [activeBoardId, publishAvailability, touchesSince]);

  const canUndo = useCallback(() => undoStack.current.length > 0, []);
  const canRedo = useCallback(() => redoStack.current.length > 0, []);

  return {
    pushSnapshot,
    pushUndoEffect,
    discardSnapshot,
    isTopSnapshot,
    undo,
    redo,
    canUndo,
    canRedo,
  };
}

/**
 * Put the board back as an earlier version of it has it, a teammate's
 * changes since included. The caller takes the undo step first.
 */
export function putBoardBack(boardId: string, version: WhiteboardObject[]): void {
  applyBoardStep(boardId, version, () => [], [], "undo");
}

/**
 * Put the active board back as a step holds it (`slice`), only where this
 * person changed it: what a teammate changed since the step (`touches`)
 * stays as they left it (lib/scoped-undo). Other boards' objects stay
 * untouched. A timer keeps the clock it has now, unless it's one of
 * `clock` (the step set its clock: restoredClock); a vote never goes back
 * a round (restoredVote); a sticky keeps its privacy (withLivePrivacy),
 * and anything the stamps on it.
 * Returns the clocks it leaves those timers with, for the step's way
 * back, and what it did. `way`: whether it undoes the step (the slice is
 * from before it) or redoes it (from after).
 *
 * BUG-T1-canvas-5: use the atomic `replaceBoardWhiteboardObjects`
 * action so the restore is ONE setState (one subscriber wave, one
 * realtime broadcast) instead of the prior remove-then-upsert pair
 * that flickered on peers and split the React render into two passes.
 */
function applyBoardStep(
  boardId: string,
  slice: WhiteboardObject[],
  touches: (id: string) => readonly Touch[],
  clock: readonly ClockMark[] = [],
  way: "undo" | "redo"
): { clock: ClockMark[] | undefined; outcome: UndoOutcome } {
  const store = useWorkspaceStore.getState();
  const current = (store.whiteboardObjects ?? []).filter((o) => o.boardId === boardId);
  const at = Date.now();
  const now = new Date(at).toISOString();
  const done = restoreStep(slice, current, {
    touches,
    restore: (o, live) => {
      // A copy: the stack hands the same snapshot back more than once
      // (push→undo→redo→undo), and nothing written to the store may
      // share it.
      const copy =
        typeof structuredClone === "function"
          ? structuredClone(o)
          : (JSON.parse(JSON.stringify(o)) as WhiteboardObject);
      const set = clock.find((c) => c.id === o.id);
      // A note stays as private as it is now (lib/whiteboard/private-
      // writing): an undo never hides a revealed note, nor shows a hidden one.
      const back = withLivePrivacy(restoredVote(restoredClock(copy, live, set, at), live), live);
      // Version-bump anchored to live-max so concurrent peer broadcasts
      // can't override the restore under LWW.
      const version = Math.max(o.version, live?.version ?? 0) + 1;
      // Stamps are no step's: they stay as they are (lib/whiteboard/stamps).
      const kept = live ? withStamps(back, live.stamps) : back;
      return { ...kept, version, updatedAt: now };
    },
  });
  if (done.written.length > 0 || done.removed.length > 0) {
    store.replaceBoardWhiteboardObjects(boardId, done.next);
  }
  // What it took back, said as the step did it; the kept objects are
  // said apart ("1 kept: Sam changed it"), and named here only when it
  // took nothing back, as a teammate's change is in them now.
  const back = done.written.map((o) => o.id).concat(done.removed);
  const ids = back.length > 0 ? back : done.kept.map((k) => k.id);
  const outcome: UndoOutcome = {
    label: way === "undo" ? describeStep(slice, current, ids) : describeStep(current, slice, ids),
    restored: done.written.map((o) => o.id),
    kept: done.kept,
    changed: back.length > 0,
  };
  if (clock.length === 0) return { clock: undefined, outcome };
  const left = done.next.flatMap((o): ClockMark[] =>
    o.type === "timer" && clock.some((c) => c.id === o.id)
      ? [{ id: o.id, clock: clockOf(o), at }]
      : []
  );
  return { clock: left.length > 0 ? left : undefined, outcome };
}

/**
 * `o`, a step's copy, with the clock it is put back with. Any timer the
 * step didn't set keeps the clock `live` has. One it set (`set`: the
 * clock it left, and when) gets `o`'s back if nothing has moved it since;
 * after a Start, a Pause or its end, it keeps that, and only the step's
 * change is taken back (timerCarry): Cmd+Z never starts or pauses
 * everyone's countdown, nor runs again one that has ended.
 */
function restoredClock(
  o: WhiteboardObject,
  live: WhiteboardObject | undefined,
  set: ClockMark | undefined,
  now: number
): WhiteboardObject {
  if (!set) return withLiveClock(o, live);
  if (o.type !== "timer" || live?.type !== "timer" || sameClock(live, set.clock)) return o;
  const carried = timerCarry(live, set.clock, o, set.at, now);
  return withLiveClock(o, { ...live, ...carried });
}
