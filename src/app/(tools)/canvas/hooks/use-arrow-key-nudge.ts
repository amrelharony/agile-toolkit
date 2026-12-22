"use client";

import { useEffect, useRef, type RefObject } from "react";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import { controlOwnsKey, isInsideScope } from "@/lib/whiteboard/keyboard";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { sayBoardNote } from "../lib/board-note";
import { isUserLocked, keptLockedNote, splitUserLocked } from "../lib/locked-background";
import { frameCarry, frameMembers, isHoldingFrame } from "../lib/frame-membership";
import { kanbanCarry } from "../lib/kanban-layout";
import type { Side } from "../lib/next-shape";
import { useBoardChromeStore } from "./use-board-chrome-store";

const SIDE_OF_KEY: Readonly<Record<string, Side | undefined>> = {
  ArrowUp: "top",
  ArrowRight: "right",
  ArrowDown: "bottom",
  ArrowLeft: "left",
};

/**
 * What the frames among `ids` (the selection, but for what's locked)
 * carry on a nudge, as a drag does (lib/frame-membership): what each
 * holds, and a group that crosses its edge, but for locked things; and
 * what a plain kanban holds (lib/kanban-layout). None with Alt held, as
 * Alt-drag; nor for Move frame alone's frame, which the nudge uses up as
 * a drag does.
 */
function carriedBy(
  ids: readonly string[],
  objectsById: ReadonlyMap<string, WhiteboardObject>,
  altKey: boolean
): string[] {
  if (altKey) return [];
  const chrome = useBoardChromeStore.getState();
  const alone = chrome.frameAloneId;
  const frames = ids.map((id) => objectsById.get(id)).filter(isHoldingFrame);
  if (alone && frames.some((f) => f.id === alone)) chrome.setFrameAloneId(null);
  const carriers = frames.filter((f) => f.id !== alone);
  const kanbans = ids.map((id) => objectsById.get(id)).filter((o) => o?.type === "kanban");
  if (carriers.length + kanbans.length === 0) return [];
  const objects = Array.from(objectsById.values());
  const held = frameMembers(objects, objectsById);
  const out = new Set<string>();
  for (const k of kanbans) for (const c of kanbanCarry(k, objects)) out.add(c.id);
  for (const f of carriers) {
    for (const c of frameCarry(f, held, objects, objectsById).carried) out.add(c.id);
  }
  return Array.from(out);
}

/**
 * Arrow-key nudge — independent of `makeShortcutHandler` because that
 * shortcut model doesn't carry direction.
 *
 * OS auto-repeat fires keydown ~30 Hz on typical settings. Without
 * batching we'd dispatch one upsertMany per event, causing 30 store
 * mutations / sec — each one triggering the realtime broadcast
 * listener, the workspace-store subscribers, and a full re-render of
 * every selected object. We accumulate the deltas into a single
 * animation-frame and flush once per frame so the move feels smooth
 * but the store sees at most ~60 updates / sec regardless of repeat
 * rate.
 *
 * Skipped entirely in read-only mode and while a presentation is
 * active (presentation mode owns the arrow keys for frame navigation).
 *
 * Only while focus is on the board, and never when the focused control
 * uses the arrows itself (a select, slider or radio group): the window
 * listener used to move the selection while the user was changing a
 * value elsewhere on the page.
 *
 * Locked objects stay put, the board's background (lib/locked-background):
 * the burst says once how many it kept, in the board's status slot
 * (lib/board-note).
 *
 * A frame takes what it holds along (carriedBy), as a drag does, worked
 * out once as the burst starts; with Alt held it moves by itself.
 */
export function useArrowKeyNudge(params: {
  selection: readonly string[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  upsertMany: (objs: WhiteboardObject[]) => void;
  /** Push an undo snapshot. Called once per gesture (the first key in a
   *  burst); subsequent keys before key-up coalesce into the same undo
   *  entry. Without this, arrow-nudging bypassed undo entirely — holding
   *  arrow for a few seconds was unrecoverable. */
  pushSnapshot: () => void;
  readOnly: boolean;
  presentationFrameIndex: number | null;
  /** The focusable board element (role="application"). */
  viewportRef: RefObject<HTMLElement | null>;
  /**
   * Mod+arrow with one object selected: adds a connected one on that side
   * of it (hooks/use-connected-next). False when it can't have one, and
   * then the arrow moves it, as it always has.
   */
  onConnectNext?: (id: string, side: Side) => boolean;
}) {
  const {
    selection,
    objectsById,
    upsertMany,
    pushSnapshot,
    readOnly,
    presentationFrameIndex,
    viewportRef,
    onConnectNext,
  } = params;
  // Track gesture state via refs so the keydown handler stays stable.
  // `gesturePushedRef` flips on the first arrow-down of a gesture; the
  // keyup handler resets it so the NEXT gesture pushes a fresh snapshot.
  const gesturePushedRef = useRef(false);
  // The burst has said how many locked objects it kept.
  const lockedToldRef = useRef(false);
  // What the burst's frames carry, for the selection it started with.
  const carryRef = useRef<{ selection: readonly string[]; ids: string[] } | null>(null);

  useEffect(() => {
    let pendingDx = 0;
    let pendingDy = 0;
    let frame: number | null = null;
    const flush = () => {
      frame = null;
      if (pendingDx === 0 && pendingDy === 0) return;
      const dx = pendingDx;
      const dy = pendingDy;
      pendingDx = 0;
      pendingDy = 0;
      const updates: WhiteboardObject[] = [];
      const carry = carryRef.current?.selection === selection ? carryRef.current.ids : [];
      const moving = new Set([...selection, ...carry]);
      for (const id of Array.from(moving)) {
        const o = objectsById.get(id);
        if (!o || isUserLocked(o, objectsById)) continue;
        // Bump version so peers receive the nudge — see C14.
        // Freehand ink lives in world-absolute `points` — translate
        // them with the bbox or the nudge moves the box, not the ink.
        // Branched ternary (not a conditional spread) so TS keeps the
        // per-type narrowing — `card` has a numeric `points` field.
        updates.push(
          o.type === "freehand"
            ? {
                ...o,
                x: o.x + dx,
                y: o.y + dy,
                points: translateFlatPoints(o.points, dx, dy),
                version: o.version + 1,
                updatedAt: new Date().toISOString(),
              }
            : {
                ...o,
                x: o.x + dx,
                y: o.y + dy,
                version: o.version + 1,
                updatedAt: new Date().toISOString(),
              }
        );
      }
      if (updates.length > 0) upsertMany(updates);
    };
    const onKey = (e: KeyboardEvent) => {
      // ReadOnly: viewer / commenter modes cannot nudge.
      if (readOnly) return;
      if (!isInsideScope(e.target, viewportRef.current)) return;
      if (controlOwnsKey(e.target, e.key)) return;
      if (selection.length === 0) return;
      // Don't fight with presentation-mode frame navigation — when the
      // user is in presentation mode, arrow keys cycle frames instead
      // of nudging selection.
      if (presentationFrameIndex !== null) return;
      const side = SIDE_OF_KEY[e.key];
      if (side && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && selection.length === 1) {
        // Held down, it doesn't run on: the first press opens an editor.
        if (e.repeat || onConnectNext?.(selection[0], side)) {
          e.preventDefault();
          return;
        }
      }
      const step = e.shiftKey ? 10 : 1;
      let dx = 0,
        dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;
      e.preventDefault();
      const { locked, rest } = splitUserLocked(selection, objectsById);
      if (locked.length > 0 && !lockedToldRef.current) {
        lockedToldRef.current = true;
        sayBoardNote(keptLockedNote(locked.length));
      }
      if (rest.length === 0) return;
      // First arrow-down of a gesture: snapshot for undo. Subsequent
      // keys before the matching keyup coalesce into the same entry,
      // so Cmd+Z reverts the entire nudge burst — not one pixel at a time.
      if (!gesturePushedRef.current) {
        pushSnapshot();
        gesturePushedRef.current = true;
        carryRef.current = { selection, ids: carriedBy(rest, objectsById, e.altKey) };
      }
      pendingDx += dx;
      pendingDy += dy;
      if (frame === null) frame = requestAnimationFrame(flush);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      // Reset gesture once any arrow key is released. Cheap heuristic:
      // OS auto-repeat fires keydown without keyup, so a single keyup
      // marks the end of the burst.
      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown"
      ) {
        gesturePushedRef.current = false;
        lockedToldRef.current = false;
        carryRef.current = null;
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [
    selection,
    objectsById,
    upsertMany,
    pushSnapshot,
    readOnly,
    presentationFrameIndex,
    viewportRef,
    onConnectNext,
  ]);
}
