"use client";

/**
 * Freehand stroke object view. Extracted verbatim from object-renderer's
 * `case "freehand"` — renders a perfect-freehand filled path for stylus
 * strokes (with pressures) or a polyline for legacy/mouse strokes.
 *
 * A Highlighter's stroke carries its own `opacity`, set on the ink as a
 * whole, so where the stroke crosses itself it isn't any darker. Plain
 * alpha, not a multiply blend: the board's ground is always dark
 * (globals.css, `.board-stage`), where a multiplied stroke would vanish.
 * While the Eraser's drag crosses a stroke (`erasing`) it fades, and goes
 * when the drag ends.
 */

import React from "react";
import type { WhiteboardFreehand } from "@/lib/stores/workspace-types";
import { flatPointsToPath } from "@/lib/whiteboard/freehand";
import {
  THIN_BOX_CLASS,
  THIN_HIT_CLASS,
  thinHitOwnWidth,
  thinHitStyle,
} from "../../lib/thin-stroke-hit";
import { LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

/** How much an Eraser's drag fades the strokes it has crossed. */
export const ERASING_OPACITY = 0.25;

export function FreehandObject({
  object: o,
  selected,
  onPointerDown,
  erasing = false,
}: ObjectViewBaseProps & { object: WhiteboardFreehand; erasing?: boolean }) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const selectionStyle = selected
    ? {
        boxShadow:
          "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)",
      }
    : undefined;

  // We draw freehand objects as their own SVG path inside a div that
  // covers the object's bbox in world coords. Points are world-coords;
  // shift them into the local svg coord system. Strokes without a
  // `pressures` array (legacy / mouse / non-pressure touch) render
  // as a polyline; strokes WITH `pressures` (stylus) go through
  // perfect-freehand so the contour tapers with pen pressure.
  const { points } = o;
  if (points.length < 4) return null;
  const pressures = o.pressures;
  // The highlighter's see-through ink (the validator keeps it in 0.1-1).
  const ink =
    typeof o.opacity === "number" && o.opacity >= 0.1 && o.opacity < 1 ? o.opacity : undefined;
  const hasPressures = Array.isArray(pressures) && pressures.length === points.length / 2;

  // The stroke's centreline: the line a mouse's stroke draws, and the
  // one a finger's hit stroke follows (lib/thin-stroke-hit).
  const centreline = points
    .map((v, i) => (i % 2 === 0 ? `${i === 0 ? "M" : "L"}${v - o.x}` : ` ${v - o.y}`))
    .join("");

  let svgInner: React.ReactNode;
  if (hasPressures) {
    // Interleave the parallel pressures with x,y pairs to feed
    // perfect-freehand's stride-3 expectation, translating into the
    // object's local coord system in the same pass.
    const local: number[] = [];
    for (let i = 0, p = 0; i + 1 < points.length; i += 2, p += 1) {
      local.push(points[i] - o.x, points[i + 1] - o.y, pressures![p]);
    }
    // perfect-freehand's `size` is the width at default pressure 0.5
    // (with default thinning 0.5). So `size = strokeWidth` produces a
    // committed path whose mid-pressure visual width matches the
    // existing strokeWidth polyline — no jump on pointer-up.
    const d = flatPointsToPath(local, { size: o.strokeWidth }, true);
    svgInner = <path d={d} fill={o.stroke} stroke="none" opacity={ink} />;
  } else {
    svgInner = (
      <path
        d={centreline}
        fill="none"
        stroke={o.stroke}
        strokeWidth={o.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={ink}
      />
    );
  }

  return (
    <div
      onPointerDown={handle}
      data-canvas-object-kind="freehand"
      data-canvas-object-id={o.id}
      data-erasing={erasing ? "true" : undefined}
      // A press is on the stroke, not on its box (lib/thin-stroke-hit).
      className={THIN_BOX_CLASS}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)`,
        width: o.w || 1,
        height: o.h || 1,
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: erasing ? ERASING_OPACITY : o.locked ? 0.85 : 1,
        ...selectionStyle,
      }}
    >
      <svg width="100%" height="100%" overflow="visible">
        {svgInner}
        <path
          data-thin-hit=""
          d={centreline}
          fill="none"
          stroke="transparent"
          strokeWidth={thinHitOwnWidth(o.strokeWidth)}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={THIN_HIT_CLASS}
          style={thinHitStyle(thinHitOwnWidth(o.strokeWidth))}
        />
      </svg>
      {o.locked && <LockBadge z={o.z} />}
    </div>
  );
}
