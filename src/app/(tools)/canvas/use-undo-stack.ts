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
 *  - Undo restores all objects on the active board, not just the touched
 *    ones — simpler and matches Miro's "step back" semantics
 *  - Doesn't snapshot the camera or selection
 *  - Never winds a timer's clock back, unless the step being undone or
 *    redone set it (a Reset, ±1m, a new length): it runs on as it is now
 *    (a timer's Start and Pause add no step; lib/widget-use)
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
import { withLiveClock } from "./lib/widget-use";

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

/** One undo step: the board's objects as they were, a change elsewhere, or both. */
interface UndoEntry {
  /** The step's token. It keeps it across undo and redo: it is the same edit. */
  id: UndoToken;
  slice: WhiteboardObject[] | null;
  effect?: CanvasUndoEffect;
  /**
   * The timers whose clock this step set (a Reset, ±1m, a new length):
   * its undo and redo put their clock back too. Every other timer's
   * clock runs on as it is (withLiveClock).
   */
  clock?: readonly string[];
  /**
   * What this step's push took off the stacks, given back if it is
   * discarded: the redo steps it cleared, and the oldest step it pushed
   * out of a full stack. Only the newest step keeps them (see `push`).
   */
  prevRedo: UndoEntry[];
  evicted?: UndoEntry;
}

/**
 * The open canvas's `pushSnapshot` for each board, so UI outside the
 * canvas (the template gallery) can record its own undo step.
 */
const openBoards = new Map<string, () => UndoToken | null>();

/**
 * Record an undo step on `boardId`'s canvas, if it is open, before
 * changing the board's objects from outside it. Without one, Cmd+Z right
 * after would restore the snapshot from before the previous edit: the
 * change and that earlier edit would both go. Returns the step's token
 * (see `pushSnapshot`), or null when the board isn't open.
 */
export function pushBoardSnapshot(boardId: string): UndoToken | null {
  return openBoards.get(boardId)?.() ?? null;
}

/** Whether a board has a step to undo, and one to redo. */
export interface UndoAvailability {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

const NOTHING_TO_UNDO: UndoAvailability = Object.freeze({ canUndo: false, canRedo: false });

// Undo / Redo availability for each open board, kept beside `openBoards`
// for buttons rendered outside the canvas (the phone's utility pill): the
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

export function useCanvasUndoStack(activeBoardId: string | null) {
  const undoStack = useRef<UndoEntry[]>([]);
  const redoStack = useRef<UndoEntry[]>([]);
  // We snapshot the *previous* state when a mutation is about to be
  // applied externally. `pushSnapshot()` is called from edit pointer-up,
  // delete, paste, etc.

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
    if (!activeBoardId) return;
    availabilityOwners.set(activeBoardId, owner);
    setAvailability(activeBoardId, NOTHING_TO_UNDO);
    return () => {
      if (availabilityOwners.get(activeBoardId) !== owner) return;
      availabilityOwners.delete(activeBoardId);
      setAvailability(activeBoardId, null);
    };
  }, [activeBoardId, owner]);

  const push = useCallback(
    (entry: Pick<UndoEntry, "slice" | "effect" | "clock">): UndoToken => {
      lastUndoId += 1;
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
      const step: UndoEntry = { ...entry, id: lastUndoId, prevRedo: redoStack.current };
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
   * elsewhere, and `clock` the timers whose clock it sets (UndoEntry).
   * Returns the token of the step that undoes the edit, or null when no
   * board is open. When the board hasn't changed since the newest step
   * was recorded, that step stands for this edit too: it is handed over
   * with a new token, and the one it had is spent.
   */
  const pushSnapshot = useCallback(
    (effect?: CanvasUndoEffect, clock?: readonly string[]): UndoToken | null => {
      if (!activeBoardId) return null;
      const slice = currentSlice(activeBoardId);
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
        if (clock?.length) {
          const had = top.clock ?? [];
          top.clock = had.concat(clock.filter((id) => !had.includes(id)));
        }
        return top.id;
      }
      return push({ slice, effect, clock: clock?.length ? [...clock] : undefined });
    },
    [activeBoardId, push]
  );

  /**
   * Record an edit that changed nothing on the board for good, only
   * `effect`'s data: a live card's move, which the board then lays out.
   */
  const pushUndoEffect = useCallback(
    (effect: CanvasUndoEffect): UndoToken | null =>
      activeBoardId ? push({ slice: null, effect }) : null,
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
    const record = () => pushSnapshot();
    openBoards.set(activeBoardId, record);
    return () => {
      if (openBoards.get(activeBoardId) === record) openBoards.delete(activeBoardId);
    };
  }, [activeBoardId, pushSnapshot]);

  const undo = useCallback(() => {
    if (!activeBoardId || undoStack.current.length === 0) return;
    const previous = undoStack.current.pop()!;
    // Stash current state for redo BEFORE applying the previous.
    redoStack.current.push({
      id: previous.id,
      slice: previous.slice && currentSlice(activeBoardId),
      effect: previous.effect,
      clock: previous.clock,
      prevRedo: [],
    });
    publishAvailability();
    if (previous.slice) applyBoardSlice(activeBoardId, previous.slice, previous.clock);
    previous.effect?.undo();
  }, [activeBoardId, publishAvailability]);

  const redo = useCallback(() => {
    if (!activeBoardId || redoStack.current.length === 0) return;
    const next = redoStack.current.pop()!;
    // A redone step cleared no redo steps of its own.
    undoStack.current.push({
      id: next.id,
      slice: next.slice && currentSlice(activeBoardId),
      effect: next.effect,
      clock: next.clock,
      prevRedo: [],
    });
    publishAvailability();
    if (next.slice) applyBoardSlice(activeBoardId, next.slice, next.clock);
    next.effect?.redo();
  }, [activeBoardId, publishAvailability]);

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
 * Replace the active board's slice of whiteboardObjects with the given
 * snapshot. Other boards' objects stay untouched. A timer keeps the clock
 * it has now, unless it's one of `clock` (the step set its clock).
 *
 * BUG-T1-canvas-5: use the atomic `replaceBoardWhiteboardObjects`
 * action so the restore is ONE setState (one subscriber wave, one
 * realtime broadcast) instead of the prior remove-then-upsert pair
 * that flickered on peers and split the React render into two passes.
 */
function applyBoardSlice(
  boardId: string,
  slice: WhiteboardObject[],
  clock: readonly string[] = []
) {
  const store = useWorkspaceStore.getState();
  const all = store.whiteboardObjects ?? [];
  // Deep-clone the snapshot before applying. The stack might hand us
  // the exact same array reference more than once
  // (push→undo→redo→undo), so storing raw stack objects would let any
  // subsequent edit on the workspace store retroactively mutate the
  // cached snapshot.
  const cloned =
    typeof structuredClone === "function"
      ? structuredClone(slice)
      : (JSON.parse(JSON.stringify(slice)) as WhiteboardObject[]);
  // Version-bump anchored to live-max so concurrent peer broadcasts
  // can't override the restore under LWW.
  const currentOnBoard = all.filter((o) => o.boardId === boardId);
  const currentById = new Map<string, WhiteboardObject>();
  for (const o of currentOnBoard) currentById.set(o.id, o);
  const now = new Date().toISOString();
  const bumped = cloned.map((o) => {
    const live = currentById.get(o.id);
    const liveVersion = live?.version ?? 0;
    const baseVersion = Math.max(o.version, liveVersion);
    const restored = clock.includes(o.id) ? o : withLiveClock(o, live);
    return { ...restored, version: baseVersion + 1, updatedAt: now };
  });
  store.replaceBoardWhiteboardObjects(boardId, bumped);
}
