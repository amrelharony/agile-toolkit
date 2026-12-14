"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { normalizedRect, type Rect } from "@/lib/geometry/bbox";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import type { TidyNode } from "@/lib/whiteboard/layout";
import { sayBoardNote } from "../lib/board-note";
import {
  frameMembers,
  heldApart,
  isHoldingFrame,
  tidyContentsLayout,
  tidyKeepsFrames,
  withGroupMates,
} from "../lib/frame-membership";
import { isUserLocked, keptLockedNote, leftOutLockedNote } from "../lib/locked-background";
import { keptLiveNote, liveDeletion } from "../lib/live-boards";
import type { UndoToken } from "../use-undo-stack";
import { countObjects } from "./use-canvas-shortcuts";
import type { OfferUndo } from "./use-undo-toast";
import { useBoardChromeStore } from "./use-board-chrome-store";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** What the board's frame actions are: the menus' and the More sheet's Frame rows. */
export interface FrameActions {
  /** The selected frames' contents as a grid that fits each, one undo step. */
  tidyContents: () => void;
  /** Selects what the selected frames hold (their locked things aside). */
  selectContents: () => void;
  /** The colour stickies made in the selected frames take; null: the tool's. */
  setFrameStickyColor: (color: string | null) => void;
  /** Deletes the selection with what its frames hold. */
  deleteWithContents: () => void;
  /**
   * Move frame alone, on or off, for the one frame selected: its next
   * move (a drag, or the arrow keys) leaves what it holds, as Alt does.
   */
  toggleMoveAlone: () => void;
}

const bump = <T extends WhiteboardObject>(o: T, patch: Partial<WhiteboardObject>, at: string) =>
  ({ ...o, ...patch, version: o.version + 1, updatedAt: at }) as T;

/** `o` moved by (dx, dy); a freehand's ink with its box. */
function movedBy(o: WhiteboardObject, dx: number, dy: number, at: string): WhiteboardObject {
  return o.type === "freehand"
    ? bump(o, { x: o.x + dx, y: o.y + dy, points: translateFlatPoints(o.points, dx, dy) }, at)
    : bump(o, { x: o.x + dx, y: o.y + dy }, at);
}

function unionOf(objects: readonly WhiteboardObject[]): Rect {
  const rs = objects.map((o) => normalizedRect(o));
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rs.map((r) => r.x + r.w)) - x,
    h: Math.max(...rs.map((r) => r.y + r.h)) - y,
  };
}

/**
 * Tidy contents for one frame: what it holds as Tidy up's units (a group
 * as one, brought in whole when it crosses the frame's edge, as a drag
 * carries it; a group with a locked member, and a locked thing, stay
 * put), its headings (the text boxes above all the rest, which stay put
 * too), and where each unit goes (lib/frame-membership's
 * tidyContentsLayout). The moves, the frame grown to hold them unless
 * it's locked, and how many things moved.
 */
function tidyFrame(
  frame: WhiteboardFrame,
  held: readonly WhiteboardObject[],
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>,
  at: string
): { updates: WhiteboardObject[]; moved: number } {
  const free = held.filter((o) => !isUserLocked(o, byId));
  const body = free.filter((o) => o.type !== "text");
  const top = body.length > 0 ? Math.min(...body.map((o) => normalizedRect(o).y)) : Infinity;
  const headings = free.filter((o) => o.type === "text" && o.y + o.h / 2 < top);
  const heading = new Set(headings.map((o) => o.id));
  const units = new Map<string, WhiteboardObject[]>();
  const stuck = new Set<string>();
  for (const o of withGroupMates(held, objects, byId)) {
    if (heading.has(o.id)) continue;
    const key = o.groupId ? `group:${o.groupId}` : `object:${o.id}`;
    if (isUserLocked(o, byId)) stuck.add(key);
    const list = units.get(key);
    if (list) list.push(o);
    else units.set(key, [o]);
  }
  const nodes: (TidyNode & { members: WhiteboardObject[] })[] = [];
  for (const [key, members] of Array.from(units.entries())) {
    if (stuck.has(key)) continue;
    nodes.push({ id: key, ...unionOf(members), members });
  }
  const { spots, h } = tidyContentsLayout(frame, nodes, headings);
  const updates: WhiteboardObject[] = [];
  let moved = 0;
  for (const n of nodes) {
    const dx = spots[n.id].x - n.x;
    const dy = spots[n.id].y - n.y;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) continue;
    moved += n.members.length;
    // Recorded as in the frame as it moves (lib/frame-membership).
    for (const o of n.members) updates.push({ ...movedBy(o, dx, dy, at), frameId: frame.id });
  }
  if (moved > 0 && h > frame.h && !frame.locked) updates.push(bump(frame, { h }, at));
  return { updates, moved };
}

interface FrameActionParams {
  selection: readonly string[];
  objects: readonly WhiteboardObject[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  upsertMany: (objs: WhiteboardObject[]) => void;
  removeMany: (ids: string[]) => void;
  pushSnapshot: () => UndoToken | null | void;
  setSelection: (ids: string[]) => void;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
  onUndoable?: OfferUndo;
  readOnly: boolean;
}

/** The selected frames that hold things, and what each holds. */
function readFrames(p: FrameActionParams) {
  const frames = p.selection
    .map((id) => p.objectsById.get(id))
    .filter((o): o is WhiteboardFrame => isHoldingFrame(o));
  return { p, frames, held: frameMembers(p.objects, p.objectsById) };
}

/**
 * The frame rows of the menus and the More sheet (Canvas round 2, PR 10):
 * Move frame alone, Tidy contents, Select contents, New sticky colour, and
 * Delete with contents, on the selected frames. Each edit is one undo
 * step, and none runs on a viewer's or commenter's board. What they say
 * ("Already tidy", "Kept 2 locked") is a board note, in the board's status
 * slot (lib/board-note). Read when run, so the board's edit API
 * (use-canvas-shortcuts) wraps them once.
 */
export function useFrameActions(params: FrameActionParams): FrameActions {
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  });

  const tidyContents = useCallback(() => {
    const { p, frames, held } = readFrames(latest.current);
    if (p.readOnly || frames.length === 0) return;
    const at = new Date().toISOString();
    const updates: WhiteboardObject[] = [];
    let moved = 0;
    let any = false;
    // The board as the frames tidied so far leave it, and how many frames
    // had no room: a frame stays as it is rather than hand its notes to
    // another, or take another's (lib/frame-membership's tidyKeepsFrames).
    let board = p.objects;
    let cramped = 0;
    // A group two of them hold parts of goes into just one.
    const own = heldApart(frames, held);
    for (const f of frames) {
      const inside = own.get(f.id) ?? [];
      if (inside.length > 0) any = true;
      const out = tidyFrame(f, inside, p.objects, p.objectsById, at);
      if (out.updates.length === 0) continue;
      if (!tidyKeepsFrames(f.id, out.updates, board)) {
        cramped += 1;
        continue;
      }
      const changed = new Map(out.updates.map((u) => [u.id, u]));
      board = board.map((o) => changed.get(o.id) ?? o);
      updates.push(...out.updates);
      moved += out.moved;
    }
    if (!any) {
      sayBoardNote(frames.length === 1 ? "Nothing in this frame" : "Nothing in these frames");
      return;
    }
    if (cramped > 0) {
      sayBoardNote(
        frames.length === 1 ? "No room to tidy this frame" : `No room to tidy ${cramped} of them`
      );
    }
    if (updates.length === 0) {
      if (cramped === 0) sayBoardNote("Already tidy");
      return;
    }
    const token = p.pushSnapshot();
    p.upsertMany(updates);
    p.log(CANVAS_ACTIONS.OBJECTS_MOVED, { count: moved, action: "tidy-contents" });
    p.onUndoable?.(`Tidied ${countObjects(moved)}`, token ?? null);
  }, []);

  const selectContents = useCallback(() => {
    const { p, frames, held } = readFrames(latest.current);
    if (p.readOnly || frames.length === 0) return;
    const inside = frames.flatMap((f) => held.get(f.id) ?? []);
    if (inside.length === 0) {
      sayBoardNote(frames.length === 1 ? "Nothing in this frame" : "Nothing in these frames");
      return;
    }
    // Locked things stay out, as Select all leaves them.
    const picked = inside.filter((o) => !isUserLocked(o, p.objectsById));
    if (picked.length < inside.length)
      sayBoardNote(leftOutLockedNote(inside.length - picked.length));
    if (picked.length > 0) p.setSelection(picked.map((o) => o.id));
  }, []);

  const setFrameStickyColor = useCallback((color: string | null) => {
    const { p, frames } = readFrames(latest.current);
    if (p.readOnly || frames.length === 0) return;
    const open = frames.filter((f) => !isUserLocked(f, p.objectsById));
    if (open.length < frames.length) sayBoardNote(keptLockedNote(frames.length - open.length));
    // "" for the tool's colour: a cleared field every peer takes as one.
    const want = color ?? "";
    const at = new Date().toISOString();
    const updates = open
      .filter((f) => (f.stickyColor ?? "") !== want)
      .map((f) => bump(f, { stickyColor: want } as Partial<WhiteboardObject>, at));
    if (updates.length === 0) return;
    p.pushSnapshot();
    p.upsertMany(updates);
    p.log(CANVAS_ACTIONS.OBJECT_UPDATED, { count: updates.length, action: "frame-sticky-color" });
  }, []);

  const deleteWithContents = useCallback(() => {
    const { p, frames, held } = readFrames(latest.current);
    if (p.readOnly || p.selection.length === 0) return;
    const chosen = new Set(p.selection);
    for (const f of frames) for (const o of held.get(f.id) ?? []) chosen.add(o.id);
    // Locked things stay, as Delete passes them by; a live board's cards
    // go with it, or stay with a board that stays.
    const all = Array.from(chosen);
    const rest = all.filter((id) => !isUserLocked(p.objectsById.get(id), p.objectsById));
    if (rest.length < all.length) sayBoardNote(keptLockedNote(all.length - rest.length));
    const { ids, kept, keptFrom } = liveDeletion(rest, p.objects);
    if (kept > 0) sayBoardNote(keptLiveNote(keptFrom));
    if (ids.length === 0) return;
    const token = p.pushSnapshot();
    p.removeMany(ids);
    p.log(CANVAS_ACTIONS.OBJECT_REMOVED, { count: ids.length, ids, action: "with-contents" });
    p.logActivity(
      "deleted",
      frames.length === 1 ? "Deleted a frame and its contents" : `Deleted ${ids.length} objects`
    );
    p.setSelection([]);
    p.onUndoable?.(`Deleted ${countObjects(ids.length)}`, token ?? null);
  }, []);

  const toggleMoveAlone = useCallback(() => {
    const { p, frames } = readFrames(latest.current);
    if (p.readOnly || p.selection.length !== 1 || frames.length !== 1) return;
    const [f] = frames;
    if (isUserLocked(f, p.objectsById)) return;
    const chrome = useBoardChromeStore.getState();
    chrome.setFrameAloneId(chrome.frameAloneId === f.id ? null : f.id);
  }, []);

  return {
    tidyContents,
    selectContents,
    setFrameStickyColor,
    deleteWithContents,
    toggleMoveAlone,
  };
}
