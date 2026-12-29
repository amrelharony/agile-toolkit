"use client";

import { memo } from "react";
import type { Camera, Vec2 } from "@/lib/geometry/bbox";
import { BOARD_Z } from "../lib/layers";
import { HANDLE_DOT_COARSE, HANDLE_HIT_COARSE } from "../lib/handle-subset";

/** The dot, and a mouse's target round it, px. */
const DOT_FINE = 8;
const HIT_FINE = 18;

/**
 * A selected connector's handle, halfway along it: dragged, it bows a
 * straight or a curved one and slides an elbow's middle leg, so a line can
 * go round what's in its way. Back near where it was, it snaps straight
 * again. A double-click is the connector's own: it opens the label.
 *
 * Tab reaches it, and the arrow keys move it (Shift for 10 px).
 */
function ConnectorBendHandleImpl({
  at,
  camera,
  isCoarse,
  cursor,
  onPointerDown,
  onMoveBy,
  onDoubleClick,
}: {
  /** The connector's middle, on the board. */
  at: Vec2;
  camera: Camera;
  isCoarse: boolean;
  cursor: string;
  onPointerDown: (e: React.PointerEvent) => void;
  onMoveBy: (by: Vec2) => void;
  onDoubleClick: () => void;
}) {
  const dot = isCoarse ? HANDLE_DOT_COARSE : DOT_FINE;
  const hit = isCoarse ? HANDLE_HIT_COARSE : HIT_FINE;
  return (
    <button
      type="button"
      data-connector-bend=""
      data-canvas-export-ignore="true"
      aria-label="Bend the connector"
      title="Drag to bend, or press the arrow keys"
      onPointerDown={(e) => {
        e.stopPropagation();
        onPointerDown(e);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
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
        onMoveBy(by);
      }}
      className="flex items-center justify-center rounded-full border-0 bg-transparent p-0"
      style={{
        position: "absolute",
        left: (at.x - camera.x) * camera.zoom - hit / 2,
        top: (at.y - camera.y) * camera.zoom - hit / 2,
        width: hit,
        height: hit,
        cursor,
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
          background: "var(--accent)",
          border: "1.5px solid var(--card)",
          borderRadius: "50%",
          pointerEvents: "none",
        }}
      />
    </button>
  );
}

export const ConnectorBendHandle = memo(ConnectorBendHandleImpl);
