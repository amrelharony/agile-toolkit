"use client";

import { useEffect, useState } from "react";
import type { WhiteboardFreehand } from "@/lib/stores/workspace-types";
import { HOLD_MS, HOLD_SLOP_PX, isNearlyStraight, straightStroke } from "../lib/straight-stroke";
import { useCanvasStore } from "../use-canvas-store";

/** Follows one pen stroke for the hold that pulls it straight (lib/straight-stroke). */
export interface StraightenHold {
  /** A stroke starts here (client px). */
  start: (x: number, y: number) => void;
  /** The pointer moved: a rest from here on is a new one. */
  move: (x: number, y: number) => void;
  /** The stroke is a straight line now; its end follows the pointer. */
  isStraight: () => boolean;
  /** Pulls it straight at once (Shift). */
  straighten: () => void;
}

/** `onStraight`: the stroke in progress was just pulled straight (its wet ink goes). */
export function useStraightenHold(onStraight: () => void): StraightenHold {
  const [hold] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let rest = { x: 0, y: 0 };
    let straight = false;
    const latest = { onStraight };
    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const wait = () => {
      stop();
      const id = useCanvasStore.getState().drawing?.id;
      timer = setTimeout(() => {
        const { drawing, camera } = useCanvasStore.getState();
        // Lifted, or dropped for a pinch, before the time was up.
        if (drawing?.type !== "freehand" || (id && drawing.id !== id)) return;
        if (isNearlyStraight(drawing.points, camera.zoom)) pull(drawing);
      }, HOLD_MS);
    };
    const pull = (drawing: WhiteboardFreehand) => {
      straight = true;
      stop();
      const { points } = drawing;
      const end = { x: points[points.length - 2], y: points[points.length - 1] };
      useCanvasStore.getState().setDrawing(straightStroke(drawing, end));
      latest.onStraight();
    };
    return {
      latest,
      stop,
      api: {
        start: (x, y) => {
          straight = false;
          rest = { x, y };
          wait();
        },
        move: (x, y) => {
          if (straight || Math.hypot(x - rest.x, y - rest.y) <= HOLD_SLOP_PX) return;
          rest = { x, y };
          wait();
        },
        isStraight: () => straight,
        straighten: () => {
          const { drawing } = useCanvasStore.getState();
          if (!straight && drawing?.type === "freehand") pull(drawing);
        },
      } satisfies StraightenHold as StraightenHold,
    };
  });
  hold.latest.onStraight = onStraight;
  useEffect(() => hold.stop, [hold]);
  return hold.api;
}
