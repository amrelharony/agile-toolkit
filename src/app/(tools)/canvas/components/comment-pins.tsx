"use client";

import { memo } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import { nib } from "@/lib/ink/draft";
import { IDENTITY_INK } from "@/lib/squads/colors";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import { pinWorldPoint } from "@/lib/whiteboard/comment-pin";
import { BOARD_Z } from "../lib/layers";
import { PIN_TOUCH_HIT_CLASS } from "../lib/touch-hit";

/** A pin's size, px on screen at every zoom. */
export const PIN_PX = 24;

/** A balloon in that box, its tail a little out of it: the spot it speaks of is under the tip. */
const BALLOON =
  "M12.2 29Q9.8 25 7.2 22.4Q0.4 19.2 0.6 11.6Q1.6 0.6 12.4 0.6Q23.6 1.2 23.4 12Q22.8 19.6 16.6 22.4Q14 25 12.2 29Z";
const TICK = nib("M6.8 12.2Q9 14.4 10.6 17Q13 11 17.8 6.8", 3, 5);

/** The pin itself: how many messages are in it, or a tick on bare paper once it's resolved. */
function Pin({ count, resolved, active }: { count: number; resolved: boolean; active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={PIN_PX}
      height={PIN_PX}
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-comment-pin={resolved ? "resolved" : count}
      style={{ display: "block", overflow: "visible", pointerEvents: "none" }}
    >
      <path
        d={BALLOON}
        fill="none"
        stroke={active ? "var(--accent)" : "var(--card)"}
        strokeWidth={active ? 8 : 5}
      />
      <path
        d={BALLOON}
        fill={resolved ? "var(--card)" : "var(--pigment-warning)"}
        stroke="var(--text)"
        strokeWidth={1.75}
      />
      {resolved ? (
        <path className="ink-fill-success" d={TICK} />
      ) : (
        <text
          x={12}
          y={16.4}
          textAnchor="middle"
          fontSize={count > 99 ? 12 : 13}
          fontWeight={700}
          fill={IDENTITY_INK}
          // Three signs are as wide as the pin: drawn closer.
          {...(count > 99 && { textLength: 18, lengthAdjust: "spacingAndGlyphs" as const })}
        >
          {count > 99 ? "99+" : count}
        </text>
      )}
    </svg>
  );
}

interface Props {
  threads: readonly WhiteboardCommentThread[];
  /** Object lookup so pins pinned to a moving object can follow it.
   * Stable Map<id, object> from the parent (memoised on objects). */
  objectsById: Map<string, WhiteboardObject>;
  camera: Camera;
  activeThreadId: string | null;
  onPinClick: (id: string) => void;
}

/**
 * Comment pins drawn at each thread's world position: a balloon with how
 * many messages are in it. A resolved one is bare paper with a tick. Click
 * a pin to open it in the drawer.
 *
 * If a thread carries an `objectId` we resolve the current world position
 * from the live object (so dragging the object moves its pin); otherwise
 * we fall back to the thread's static (x, y). Without this, pins pinned
 * to stickies stayed at their original world coords even as the sticky
 * moved — a Miro-style "pin follows object" mental model is what users
 * expect.
 */
function CommentPinsImpl({ threads, objectsById, camera, activeThreadId, onPinClick }: Props) {
  // R11-fix: "pin 3 of 12" context so SR users know how many pins
  // exist on the board. It lives in the accessible name — aria-posinset
  // / aria-setsize aren't supported on a button and were ignored.
  const totalPins = threads.length;
  return (
    <>
      {threads.map((t, idx) => {
        const world = pinWorldPoint(t, objectsById);
        const x = (world.x - camera.x) * camera.zoom;
        const y = (world.y - camera.y) * camera.zoom;
        const active = activeThreadId === t.id;
        return (
          <button
            key={t.id}
            type="button"
            // Board content, which moves with the camera: Amr doesn't step
            // aside for it (canvas-world-layer).
            data-amr-pass=""
            // Talk about the board, not part of its picture.
            data-canvas-export-ignore=""
            // 44 px to a finger, the pin drawn where and as it is.
            className={PIN_TOUCH_HIT_CLASS}
            onClick={(e) => {
              e.stopPropagation();
              onPinClick(t.id);
            }}
            aria-label={`Comment thread ${idx + 1} of ${totalPins}${t.resolved ? " (resolved)" : ""} — ${t.comments.length} message${t.comments.length === 1 ? "" : "s"}`}
            style={{
              position: "absolute",
              left: x - PIN_PX / 2,
              top: y - PIN_PX / 2,
              width: PIN_PX,
              height: PIN_PX,
              cursor: "pointer",
              zIndex: BOARD_Z.commentPins,
            }}
          >
            <Pin count={t.comments.length} resolved={!!t.resolved} active={active} />
          </button>
        );
      })}
    </>
  );
}

export const CommentPins = memo(CommentPinsImpl);
