"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import type { ResizeHandle } from "../use-canvas-store";
import { afterBoardChromeSettles, readBoardSafeRect } from "../lib/board-safe-rect";
import {
  ALL_HANDLES,
  farthestCorner,
  handleSubset,
  handleTier,
  knobGoesUnder,
  screenBox,
} from "../lib/handle-subset";
import { useBoardChromeStore } from "./use-board-chrome-store";

const NO_HANDLES: readonly ResizeHandle[] = [];

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The resize handles the board's selection shows (lib/handle-subset), and
 * whether its rotation knob goes under it rather than over it.
 *
 * The safe rect, which picks a small selection's one corner and the
 * knob's side, is read from the page as the selection becomes that small
 * (or gets a knob that may go under it), and again when the board's size,
 * its open sheet or the selection changes; not on every frame of a drag.
 * A sheet that has just opened is read again once it has slid in: read
 * mid-slide it is short of where it settles by most of its height, or off
 * the board. Its chrome is counted on every layout, compact or not: the
 * corner keeps clear of a desktop's toolbars and rail too, which its fits
 * don't count.
 */
export function useHandleSubset({
  bbox,
  camera,
  viewportRef,
  size,
  selectionKey,
  resizing,
  moving,
  rotating,
  coarse,
  knobMayGoUnder,
  avoid = NO_HANDLES,
  over = NO_HANDLES,
}: {
  /** The selection's box, world units (null: nothing selected). */
  bbox: Rect | null;
  camera: Camera;
  viewportRef: RefObject<HTMLElement | null>;
  size: { w: number; h: number };
  selectionKey: string;
  /** The handle a resize is pulling, if one is. */
  resizing: ResizeHandle | null;
  /** The selection is being dragged. */
  moving: boolean;
  /** The selection is being turned by its knob. */
  rotating: boolean;
  /** A finger's 44 px targets (the handles' isCoarse). */
  coarse: boolean;
  /**
   * The knob may go under the selection when the chrome over the board
   * would cover it (lib/handle-subset knobGoesUnder). Only where no
   * property or align bar stands by the selection, as on a compact
   * board's editor: those bars keep clear of the knob over it alone.
   */
  knobMayGoUnder: boolean;
  /**
   * Handles whose finger's targets would lie over a control of the
   * selected object (a mind map's collapse toggle, a comment pin, a
   * timer's buttons) and take its taps: they don't show (lib/handle-subset
   * handlesOver).
   */
  avoid?: readonly ResizeHandle[];
  /**
   * Handles whose finger's targets would lie over the drawn controls
   * themselves, not just their hit areas: where `avoid` would leave no
   * handle, only these give way.
   */
  over?: readonly ResizeHandle[];
}): { handles: readonly ResizeHandle[]; knobUnder: boolean } {
  const box = bbox ? screenBox(bbox, camera) : null;
  const one = box !== null && handleTier(box.w, box.h, coarse) === "one";
  const flips = box !== null && knobMayGoUnder;
  const reads = one || flips;
  const sheet = useBoardChromeStore((s) => s.sheet);
  const { w, h } = size;
  const [safe, setSafe] = useState<Rect | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (!reads) return;
    const read = () => setSafe(readBoardSafeRect(viewportRef.current, { w, h }, true));
    read();
    return afterBoardChromeSettles(read);
  }, [reads, w, h, sheet, selectionKey, viewportRef]);

  // The corner a small selection had before it started to move.
  const corner = useRef<{ key: string; at: ResizeHandle } | null>(null);
  // The knob's side as a drag, a resize or a turn started: kept until it
  // ends, so it doesn't hop across the selection mid-gesture.
  const knob = useRef<{ key: string; under: boolean } | null>(null);
  if (!box) return { handles: ALL_HANDLES, knobUnder: false };
  let knobUnder = false;
  if (flips) {
    const was = knob.current;
    const held = moving || resizing !== null || rotating;
    knobUnder = held && was?.key === selectionKey ? was.under : knobGoesUnder(box, safe);
    knob.current = { key: selectionKey, under: knobUnder };
  }
  let keep = resizing;
  if (one && !keep) {
    const was = corner.current;
    keep = moving && was?.key === selectionKey ? was.at : farthestCorner(box, safe, avoid, over);
    corner.current = { key: selectionKey, at: keep };
  }
  return { handles: handleSubset(box, safe, keep, coarse, avoid, over), knobUnder };
}
