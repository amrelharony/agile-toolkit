"use client";

import { memo } from "react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import type { ResizeHandle } from "../use-canvas-store";
import { BOARD_Z } from "../lib/layers";
import {
  ALL_HANDLES,
  HANDLE_DOT_COARSE,
  HANDLE_HIT_COARSE,
  HANDLE_SIZE_FINE,
  ROTATE_OFFSET_COARSE,
  ROTATE_OFFSET_FINE,
} from "../lib/handle-subset";

const HANDLE_SIZE = HANDLE_SIZE_FINE;
/** The rotation knob's circle, at every pointer. */
const KNOB_SIZE = HANDLE_SIZE + 4;

/** The knob's arrow, turning: as large as the knob's 12 px leave room for. */
function TurnMark() {
  return (
    <svg
      viewBox="0 0 9 9"
      width={9}
      height={9}
      className="shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M6.4 2.5A2.8 2.8 0 1 0 7.3 5.1"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      <path d="M5.1 3.5L8 0.9L8.2 4.3Z" fill="currentColor" />
    </svg>
  );
}

interface SelectionHandlesProps {
  /** World-space union bbox of the selection. */
  bbox: Rect;
  camera: Camera;
  /** Hidden for multi-select to keep the math simple in PR 22B. */
  showResizeHandles: boolean;
  /**
   * Which resize handles show (lib/handle-subset: fewer on a small
   * selection); the rest aren't rendered. All eight when left out.
   */
  handles?: readonly ResizeHandle[];
  onHandlePointerDown: (handle: ResizeHandle, e: React.PointerEvent) => void;
  /** Called when the user presses on the rotation handle. Optional —
   * if omitted, the rotation handle isn't rendered. */
  onRotateStart?: (e: React.PointerEvent) => void;
  /** Current rotation in degrees of the primary selected object (or
   * the selection's effective angle for multi). Surfaced via
   * aria-valuenow so screen readers can announce the current angle. */
  currentRotationDeg?: number;
  /** Called with a delta angle in degrees when the user presses ←/→
   * with the rotation handle focused. Allows keyboard-only rotation. */
  onRotateByDelta?: (deltaDeg: number) => void;
  /** True on touch/stylus devices: each handle is a 12 px dot in a 44 px
   * target, and the rotation knob sits further out (lib/handle-subset). */
  isCoarse?: boolean;
  /** Degrees the box is turned, about its middle: the one object selected's own turn. */
  turned?: number;
  /** The rotation knob hangs under the bottom edge instead of over the
   * top one, as far out (lib/handle-subset knobGoesUnder: a finger's knob
   * the board's top chrome would cover). */
  knobUnder?: boolean;
}

const HANDLES: { id: ResizeHandle; cursor: string; pos: (b: Rect) => { x: number; y: number } }[] =
  [
    { id: "nw", cursor: "nwse-resize", pos: (b) => ({ x: b.x, y: b.y }) },
    { id: "n", cursor: "ns-resize", pos: (b) => ({ x: b.x + b.w / 2, y: b.y }) },
    { id: "ne", cursor: "nesw-resize", pos: (b) => ({ x: b.x + b.w, y: b.y }) },
    { id: "e", cursor: "ew-resize", pos: (b) => ({ x: b.x + b.w, y: b.y + b.h / 2 }) },
    { id: "se", cursor: "nwse-resize", pos: (b) => ({ x: b.x + b.w, y: b.y + b.h }) },
    { id: "s", cursor: "ns-resize", pos: (b) => ({ x: b.x + b.w / 2, y: b.y + b.h }) },
    { id: "sw", cursor: "nesw-resize", pos: (b) => ({ x: b.x, y: b.y + b.h }) },
    { id: "w", cursor: "ew-resize", pos: (b) => ({ x: b.x, y: b.y + b.h / 2 }) },
  ];

function SelectionHandlesImpl({
  bbox,
  camera,
  showResizeHandles,
  handles = ALL_HANDLES,
  onHandlePointerDown,
  onRotateStart,
  currentRotationDeg,
  onRotateByDelta,
  isCoarse,
  turned = 0,
  knobUnder = false,
}: SelectionHandlesProps) {
  // On touch devices a transparent 44 px target is drawn around each
  // handle's 12 px dot, so a finger lands it without pixel-perfect aim.
  // A mouse's 8 px square is its own target, as before.
  const hitPad = isCoarse ? (HANDLE_HIT_COARSE - HANDLE_DOT_COARSE) / 2 : 0;
  const dot = isCoarse ? HANDLE_DOT_COARSE : HANDLE_SIZE;
  const knobPad = isCoarse ? (HANDLE_HIT_COARSE - KNOB_SIZE) / 2 : 0;
  const rotateOffset = isCoarse ? ROTATE_OFFSET_COARSE : ROTATE_OFFSET_FINE;
  // Outline rendered in screen space so border thickness is 1px at every zoom.
  const x = (bbox.x - camera.x) * camera.zoom;
  const y = (bbox.y - camera.y) * camera.zoom;
  const w = bbox.w * camera.zoom;
  const h = bbox.h * camera.zoom;
  // The knob's centre, rotateOffset px out of the top edge or the bottom.
  const knobY = knobUnder ? y + h + rotateOffset : y - rotateOffset;
  // Turned, each side pulls the way it faces on screen.
  const cursorOf = (i: number, own: string) =>
    turned ? HANDLES[(((i + Math.round(turned / 45)) % 8) + 8) % 8].cursor : own;
  const box = (
    <>
      <div
        aria-hidden="true"
        data-canvas-export-ignore="true"
        style={{
          position: "absolute",
          left: x - 1,
          top: y - 1,
          width: w + 2,
          height: h + 2,
          border: "1px solid var(--accent)",
          pointerEvents: "none",
          zIndex: BOARD_Z.selectionOutline,
          // A hard edge of the board's own ground, to tell it from what it crosses.
          boxShadow: "0 0 0 1px var(--accent), 0 0 0 2px var(--bg)",
        }}
      />
      {showResizeHandles &&
        HANDLES.map((handle, i) => ({ ...handle, cursor: cursorOf(i, handle.cursor) }))
          .filter(({ id }) => handles.includes(id))
          .map(({ id, cursor, pos }) => {
            const p = pos({ x, y, w, h });
            // Wrapper carries the pointer event + the inflated hit area on
            // touch devices; the visible dot is a centered child. On
            // desktop the wrapper IS the visual.
            const outerSize = dot + hitPad * 2;
            return (
              <div
                key={id}
                data-resize-handle={id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onHandlePointerDown(id, e);
                }}
                // R11-fix: drop invalid `role="slider"`. WAI-ARIA requires
                // sliders to be focusable AND expose aria-valuenow/min/max.
                // Resize handles are decorative pointer-only affordances
                // (no keyboard support yet); the role announced a slider
                // that AT couldn't operate. The rotation handle below is
                // the only legitimate slider (focusable + keyboard + value).
                // Mark decorative so SR users aren't bounced through 8
                // un-actionable elements per selected object.
                role="presentation"
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: p.x - outerSize / 2,
                  top: p.y - outerSize / 2,
                  width: outerSize,
                  height: outerSize,
                  background: hitPad === 0 ? "var(--card)" : "transparent",
                  border: hitPad === 0 ? "1.5px solid var(--accent)" : "none",
                  borderRadius: "3px 2px 3px 2px / 2px 3px 2px 3px",
                  cursor,
                  zIndex: BOARD_Z.handles,
                  touchAction: "none",
                  display: hitPad === 0 ? "block" : "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {hitPad > 0 && (
                  <div
                    aria-hidden="true"
                    data-handle-dot=""
                    style={{
                      width: dot,
                      height: dot,
                      background: "var(--card)",
                      border: "2px solid var(--accent)",
                      borderRadius: "50%",
                      pointerEvents: "none",
                    }}
                  />
                )}
              </div>
            );
          })}

      {/* Rotation handle — circle anchored rotateOffset px (24, or 36 on
          touch) above the top-centre, or below the bottom-centre when the
          board's top chrome would cover it. Press + drag to turn every
          selected object by the same angle, each about its own middle, as
          the arrow keys do. They don't swing round the selection's middle:
          ink, lines, votes and kanbans can't turn, and a frame would leave
          the things in it behind. Hold Shift during drag to snap to 15°
          increments; a finger or a pen is drawn onto a step as it nears one
          (snapAngle in lib/whiteboard/snap).
          A11y: role="slider" + aria-valuenow/min/max so screen readers
          announce the current angle. Tab + ←/→/↑/↓ rotate via
          keyboard (Shift+arrow = ±15°). */}
      {showResizeHandles && onRotateStart && (
        <div
          tabIndex={0}
          // It goes while it turns them: focus stays on the board, so Delete
          // and the arrows still work after a mouse's drag.
          onMouseDown={keepBoardFocus}
          onPointerDown={(e) => {
            e.stopPropagation();
            onRotateStart(e);
          }}
          onKeyDown={(e) => {
            if (!onRotateByDelta) return;
            const step = e.shiftKey ? 15 : 1;
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              e.stopPropagation();
              onRotateByDelta(-step);
            } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              e.stopPropagation();
              onRotateByDelta(step);
            }
          }}
          role="slider"
          aria-label="Rotate selection"
          aria-valuenow={Math.round(currentRotationDeg ?? 0)}
          aria-valuemin={-180}
          aria-valuemax={180}
          aria-valuetext={`${Math.round(currentRotationDeg ?? 0)} degrees`}
          style={{
            position: "absolute",
            // Visual rotation handle stays the same physical size; on touch
            // we inflate left/top/width/height with `knobPad * 2` extra to
            // grow the hit area transparently around it, to 44 px.
            left: x + w / 2 - KNOB_SIZE / 2 - knobPad,
            top: knobY - KNOB_SIZE / 2 - knobPad,
            width: KNOB_SIZE + knobPad * 2,
            height: KNOB_SIZE + knobPad * 2,
            background: knobPad === 0 ? "var(--card)" : "transparent",
            border: knobPad === 0 ? "1.5px solid var(--accent)" : "none",
            borderRadius: "50%",
            cursor: "grab",
            zIndex: BOARD_Z.handles,
            touchAction: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--accent)",
            // R11-fix: removed inline `outline: "none"`. Inline styles
            // win against the global `:focus-visible { outline: ... }`
            // rule, so Tab-focused keyboard users had no visible
            // indicator on the rotation handle (WCAG 2.4.7). The
            // browser's default focus ring is now allowed through.
          }}
        >
          {knobPad > 0 ? (
            <div
              aria-hidden="true"
              style={{
                width: KNOB_SIZE,
                height: KNOB_SIZE,
                background: "var(--card)",
                border: "1.5px solid var(--accent)",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <TurnMark />
            </div>
          ) : (
            <TurnMark />
          )}
        </div>
      )}
      {/* Tether line from rotation handle to its edge — pure visual cue. */}
      {showResizeHandles && onRotateStart && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: x + w / 2 - 0.75,
            top: knobUnder ? y + h : knobY,
            width: 1.5,
            height: rotateOffset,
            background: "var(--accent)",
            pointerEvents: "none",
            zIndex: BOARD_Z.rotationStem,
          }}
        />
      )}
    </>
  );
  if (!turned) return box;
  return (
    <div
      data-selection-turned=""
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        transform: `rotate(${turned}deg)`,
        transformOrigin: `${x + w / 2}px ${y + h / 2}px`,
        zIndex: BOARD_Z.handles,
      }}
    >
      {box}
    </div>
  );
}

/**
 * memo() keeps re-renders cheap during drag. Without it, every pointer
 * move that bumps the parent's drag state would also re-render the
 * 8-handle subtree (60+ times/sec). The parent passes a fresh bbox
 * object literal each render so we rely on React's default shallow
 * compare to skip when none of the primitive fields changed.
 */
export const SelectionHandles = memo(SelectionHandlesImpl, (prev, next) => {
  return (
    prev.bbox.x === next.bbox.x &&
    prev.bbox.y === next.bbox.y &&
    prev.bbox.w === next.bbox.w &&
    prev.bbox.h === next.bbox.h &&
    prev.camera.x === next.camera.x &&
    prev.camera.y === next.camera.y &&
    prev.camera.zoom === next.camera.zoom &&
    prev.showResizeHandles === next.showResizeHandles &&
    (prev.handles ?? ALL_HANDLES).join() === (next.handles ?? ALL_HANDLES).join() &&
    prev.onHandlePointerDown === next.onHandlePointerDown &&
    prev.onRotateStart === next.onRotateStart &&
    prev.onRotateByDelta === next.onRotateByDelta &&
    prev.currentRotationDeg === next.currentRotationDeg &&
    prev.isCoarse === next.isCoarse &&
    prev.knobUnder === next.knobUnder
  );
});
