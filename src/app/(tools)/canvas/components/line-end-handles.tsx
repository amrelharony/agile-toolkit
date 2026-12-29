"use client";

import { memo } from "react";
import type { Camera, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardLine } from "@/lib/stores/workspace-types";
import { stuckEnd } from "@/lib/whiteboard/stuck-line";
import { BOARD_Z } from "../lib/layers";
import { HANDLE_DOT_COARSE, HANDLE_HIT_COARSE } from "../lib/handle-subset";
import { LINE_ENDS, lineEndAt, type LineEnd } from "../lib/line-ends";

/** The dot, and a mouse's target round it, px. */
const DOT_FINE = 10;
const HIT_FINE = 18;
/** What a finger's two targets leave between them, to move the line by, px. */
const MIDDLE_COARSE = 24;

/**
 * A selected line's or arrow's handles: one at each end, which moves that
 * end and leaves the other where it is. A line had the eight of a box and
 * a rotation knob, none of them on the line; turning it did nothing, and
 * a level one couldn't be tilted. One that is stuck to an object is
 * filled (lib/stuck-ends).
 *
 * Tab reaches each end, and the arrow keys move it (Shift for 10 px).
 */
function LineEndHandlesImpl({
  line,
  camera,
  isCoarse,
  onEndPointerDown,
  onEndMoveBy,
}: {
  line: WhiteboardLine;
  camera: Camera;
  isCoarse: boolean;
  onEndPointerDown: (end: LineEnd, e: React.PointerEvent) => void;
  onEndMoveBy: (end: LineEnd, by: Vec2) => void;
}) {
  const dot = isCoarse ? HANDLE_DOT_COARSE : DOT_FINE;
  const hit = isCoarse ? HANDLE_HIT_COARSE : HIT_FINE;
  const length = Math.hypot(line.w, line.h) * camera.zoom;
  // A short line's finger targets move out along it, off each other and
  // off its middle; the dots stay on its ends.
  const out = isCoarse ? Math.max(0, (hit + MIDDLE_COARSE - length) / 2) : 0;
  const along = length > 0 ? { x: line.w, y: line.h } : { x: 1, y: 0 };
  const unit = Math.hypot(along.x, along.y);
  return (
    <>
      {LINE_ENDS.map((end) => {
        const at = lineEndAt(line, end);
        const away = end === "start" ? -out : out;
        const push = { x: (along.x / unit) * away, y: (along.y / unit) * away };
        return (
          <button
            key={end}
            type="button"
            data-line-end={end}
            data-canvas-export-ignore="true"
            aria-label={`${end === "start" ? "Start" : "End"} of the ${line.type}`}
            title="Drag, or press the arrow keys"
            onPointerDown={(e) => {
              e.stopPropagation();
              onEndPointerDown(end, e);
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 1;
              const by =
                e.key === "ArrowLeft"
                  ? { x: -step, y: 0 }
                  : e.key === "ArrowRight"
                    ? { x: step, y: 0 }
                    : e.key === "ArrowUp"
                      ? { x: 0, y: -step }
                      : e.key === "ArrowDown"
                        ? { x: 0, y: step }
                        : null;
              if (!by) return;
              e.preventDefault();
              e.stopPropagation();
              onEndMoveBy(end, by);
            }}
            className="flex items-center justify-center rounded-full border-0 bg-transparent p-0"
            style={{
              position: "absolute",
              left: (at.x - camera.x) * camera.zoom + push.x - hit / 2,
              top: (at.y - camera.y) * camera.zoom + push.y - hit / 2,
              width: hit,
              height: hit,
              cursor: "crosshair",
              touchAction: "none",
              zIndex: BOARD_Z.handles,
            }}
          >
            <span
              aria-hidden="true"
              data-handle-dot=""
              style={{
                width: dot,
                height: dot,
                transform: `translate(${-push.x}px, ${-push.y}px)`,
                // Filled where it's stuck to something.
                background: stuckEnd(line, end) ? "var(--accent)" : "var(--card)",
                border: "2px solid var(--accent)",
                borderRadius: "50%",
                pointerEvents: "none",
              }}
            />
          </button>
        );
      })}
    </>
  );
}

export const LineEndHandles = memo(LineEndHandlesImpl);
