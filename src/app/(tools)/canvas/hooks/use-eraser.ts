"use client";

import { useEffect, useRef, useState } from "react";
import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import { useCanvasStore } from "../use-canvas-store";
import type { UndoToken } from "../use-undo-stack";
import { strokesCrossed } from "../lib/eraser";
import type { SweepGesture, SweepPointer } from "../lib/sweep-gesture";
import { announceOnBoard } from "./use-board-announcer";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** "1 stroke", "3 strokes". */
const strokes = (n: number) => (n === 1 ? "1 stroke" : `${n} strokes`);

/**
 * The Eraser's drag (Canvas round 2, PR 12). A press and a drag across the
 * board fade every pen and highlighter stroke the pointer crosses
 * (lib/eraser); the lift takes them away, all in one undo step, through
 * the board's own removal (the store's removeWhiteboardObjects), so in a
 * live room the deletes stick for everyone, as Delete's do (the room
 * sends a removed object's last copy with its removal). Nothing else on
 * the board is ever touched. A pinch's second finger, a cancelled touch
 * or Esc drop the drag, and every faded stroke comes back as it was.
 *
 * Returns the gesture the pointer machine drives (lib/sweep-gesture) and
 * the strokes it has crossed so far, which the world layer fades.
 */
export function useEraser(params: {
  boardId: string;
  /** The board's objects now. */
  getObjects: () => readonly WhiteboardObject[];
  removeMany: (ids: string[]) => void;
  pushSnapshot: () => UndoToken | null | void;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
}): { gesture: SweepGesture; erasing: ReadonlySet<string> | null } {
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const [erasing, setErasing] = useState<ReadonlySet<string> | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    pointerType: string;
    last: Vec2;
    ids: Set<string>;
  } | null>(null);

  const [gesture] = useState<SweepGesture>(() => {
    // The strokes the step from `a` to `b` crosses join the drag's.
    const sweep = (a: Vec2, b: Vec2) => {
      const drag = dragRef.current;
      if (!drag) return;
      const zoom = useCanvasStore.getState().camera.zoom;
      const hit = strokesCrossed(paramsRef.current.getObjects(), a, b, zoom, drag.ids);
      if (hit.length === 0) return;
      for (const id of hit) drag.ids.add(id);
      setErasing(new Set(drag.ids));
    };
    const end = () => {
      dragRef.current = null;
      setErasing(null);
    };
    return {
      press: (p: SweepPointer, world: Vec2) => {
        dragRef.current = {
          pointerId: p.pointerId,
          pointerType: p.pointerType,
          last: world,
          ids: new Set(),
        };
        // A tap erases what it lands on.
        sweep(world, world);
      },
      holds: (pointerId) => dragRef.current?.pointerId === pointerId,
      move: (world) => {
        const drag = dragRef.current;
        if (!drag) return;
        sweep(drag.last, world);
        drag.last = world;
      },
      lift: (world) => {
        const drag = dragRef.current;
        if (!drag) return;
        sweep(drag.last, world);
        const { getObjects, removeMany, pushSnapshot, log, logActivity } = paramsRef.current;
        // Only what's still on the board: a teammate may have taken one first.
        const there = new Set(getObjects().map((o) => o.id));
        const ids = Array.from(drag.ids).filter((id) => there.has(id));
        end();
        if (ids.length === 0) return;
        pushSnapshot();
        removeMany(ids);
        log(CANVAS_ACTIONS.OBJECT_REMOVED, { count: ids.length, ids, action: "erase" });
        logActivity("deleted", `Erased ${strokes(ids.length)}`);
        const canvas = useCanvasStore.getState();
        const gone = new Set(ids);
        if (canvas.selection.some((id) => gone.has(id))) {
          canvas.setSelection(canvas.selection.filter((id) => !gone.has(id)));
        }
        announceOnBoard(`Erased ${strokes(ids.length)}`);
      },
      cancel: end,
      pointerType: () => dragRef.current?.pointerType ?? null,
    };
  });

  // Esc during a drag drops it (and only that: the board's own Esc, which
  // would clear the selection or put the Eraser away, waits for the next),
  // from the press on, whether or not it has crossed a stroke yet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !dragRef.current) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      gesture.cancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [gesture]);

  // Another board: what this one's drag crossed isn't there.
  const { boardId } = params;
  useEffect(() => () => gesture.cancel(), [boardId, gesture]);

  return { gesture, erasing };
}
