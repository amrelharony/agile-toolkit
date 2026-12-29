"use client";

/**
 * Shape object view (rect / ellipse / diamond / triangle and the rectangle's
 * variants): its outline gone over with a pen (lib/object-ink) in the person's
 * own colour, width and dash, plus optional centered inner text (static or
 * InlineEditor while editing).
 */

import React, { useMemo } from "react";
import type { WhiteboardShape } from "@/lib/stores/workspace-types";
import { InlineEditor, LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";
import {
  isShapeVariant,
  opacityOf,
  shapeFontSize,
  shapeKindOf,
  shapeTextInset,
} from "@/lib/whiteboard/shape-kinds";
import { SHAPE_STROKE_DEFAULT, SHAPE_TEXT_DEFAULT } from "@/lib/whiteboard/paper-ink";
import { penDashes, shapeInk } from "../../lib/object-ink";
import { SELECTED_RING } from "./drawn-parts";

export function ShapeObject({
  object: o,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onShapeNext,
}: ObjectViewBaseProps & {
  object: WhiteboardShape;
  /** Tab in its editor: commits the text and opens a connected shape that way. */
  onShapeNext?: (id: string, text: string, dir: "right" | "below") => boolean;
}) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const dblClick = () => onDoubleClick?.(o.id);
  const commitEdit = (text: string) => onCommitEdit?.(o.id, text);

  const fill = o.fill ?? "transparent";
  const stroke = o.stroke ?? SHAPE_STROKE_DEFAULT;
  const ink = o.contentColor || SHAPE_TEXT_DEFAULT;
  const strokeWidth = o.strokeWidth ?? 1.5;
  const kind = shapeKindOf(o);
  // Where its words go: the whole box, but inside a star's or a bubble's outline.
  const inset = shapeTextInset(kind, o.w, o.h);
  const drawn = useMemo(
    () =>
      shapeInk(
        kind,
        { x: 0, y: 0, w: o.w, h: o.h },
        { width: strokeWidth, dashed: o.dashed, id: o.id }
      ),
    [kind, o.w, o.h, strokeWidth, o.dashed, o.id]
  );
  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-canvas-object-kind={o.type}
      data-shape-variant={isShapeVariant(kind) ? kind : undefined}
      data-canvas-object-id={o.id}
      onPointerDown={editing ? undefined : handle}
      onDoubleClick={dblClick}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        cursor: editing ? "text" : o.locked ? "default" : "move",
        // Full while its words are typed, so they can be read.
        opacity: (editing ? 1 : opacityOf(o)) * (o.locked ? 0.85 : 1),
        boxShadow: selected ? SELECTED_RING : undefined,
        zIndex: o.z,
      }}
    >
      <svg width={o.w} height={o.h} style={{ display: "block", overflow: "visible" }}>
        <path d={drawn.area} fill={fill} />
        <path
          d={drawn.line}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={o.dashed ? penDashes(strokeWidth) : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {(() => {
        const fontSize = shapeFontSize(o.w, o.h);
        return editing ? (
          <div style={{ position: "absolute", ...inset }}>
            <InlineEditor
              initialText={o.content ?? ""}
              onCommit={commitEdit}
              label="Shape text"
              multiline
              color={ink}
              fontSize={fontSize}
              align="center"
              middle
              padding={8}
              onCommitAndNext={
                onShapeNext ? (text, dir) => onShapeNext(o.id, text, dir) : undefined
              }
            />
          </div>
        ) : (
          o.content && (
            <div
              style={{
                position: "absolute",
                ...inset,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: ink,
                fontSize,
                fontFamily: "ui-sans-serif, system-ui, sans-serif",
                textAlign: "center",
                padding: 8,
                pointerEvents: "none",
                lineHeight: 1.2,
                wordBreak: "break-word",
              }}
            >
              {o.content}
            </div>
          )
        );
      })()}
      {o.locked && !editing && <LockBadge z={o.z} />}
    </div>
  );
}
