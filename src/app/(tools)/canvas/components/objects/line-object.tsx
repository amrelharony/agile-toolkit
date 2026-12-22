"use client";

/**
 * Line / arrow object view: an SVG in the box between its two ends, with
 * an arrowhead at either, and its label over the middle.
 */

import React from "react";
import type { WhiteboardLine } from "@/lib/stores/workspace-types";
import { arrowheadPoints } from "../../lib/object-render-utils";
import {
  THIN_BOX_CLASS,
  THIN_HIT_CLASS,
  thinHitOwnWidth,
  thinHitStyle,
} from "../../lib/thin-stroke-hit";
import { LineLabel } from "../line-label";
import { LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

export function LineObject({
  object: o,
  selected,
  editing = false,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
}: ObjectViewBaseProps & { object: WhiteboardLine }) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  // World coords: (x, y) start; (x+w, y+h) end. We render into a
  // bounding-box SVG and align with absolute positioning.
  const minX = Math.min(0, o.w);
  const minY = Math.min(0, o.h);
  const w = Math.abs(o.w);
  const h = Math.abs(o.h);
  const start = { x: -minX, y: -minY };
  const end = { x: start.x + o.w, y: start.y + o.h };
  const ends = { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
  const heads = [
    o.type === "arrow" ? { at: end, way: { x: o.w, y: o.h } } : null,
    o.arrowStart ? { at: start, way: { x: -o.w, y: -o.h } } : null,
  ];
  const size = Math.max(8, o.strokeWidth * 3);
  const own = thinHitOwnWidth(o.strokeWidth);
  return (
    // A mouse's double-click opens the label; the keyboard's way is Enter on
    // the board (role="application").
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onPointerDown={handle}
      onDoubleClick={() => onDoubleClick?.(o.id)}
      data-canvas-object-kind={o.type}
      data-canvas-object-id={o.id}
      // A press is on the line, not on its box (lib/thin-stroke-hit).
      className={THIN_BOX_CLASS}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x + minX}px, ${o.y + minY}px, 0)`,
        width: w || 1,
        height: h || 1,
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
      }}
    >
      <svg width="100%" height="100%" overflow="visible">
        {/* Selected: a glow along the line itself. A box round it said
            nothing of where a slanted line runs. */}
        {selected && (
          <line
            data-line-selected=""
            {...ends}
            stroke="var(--accent)"
            strokeOpacity={0.45}
            strokeWidth={o.strokeWidth + 8}
            strokeLinecap="round"
          />
        )}
        <line
          {...ends}
          stroke={o.stroke}
          strokeWidth={o.strokeWidth}
          strokeDasharray={o.dashed ? "6 4" : undefined}
        />
        <line
          data-thin-hit=""
          {...ends}
          stroke="transparent"
          strokeWidth={own}
          strokeLinecap="round"
          className={THIN_HIT_CLASS}
          style={thinHitStyle(own)}
        />
        {heads.map(
          (head, i) =>
            head && (
              <polygon key={i} points={arrowheadPoints(head.at, head.way, size)} fill={o.stroke} />
            )
        )}
        <LineLabel
          id={o.id}
          name={o.type === "arrow" ? "Arrow" : "Line"}
          at={{ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }}
          label={o.label}
          color={o.stroke}
          editing={editing}
          onCommit={(text) => onCommitEdit?.(o.id, text)}
        />
      </svg>
      {o.locked && <LockBadge z={o.z} />}
    </div>
  );
}
