"use client";

/**
 * Free text object view. Extracted verbatim from object-renderer's
 * `case "text"` — rich-text aware, with a Tiptap editor while editing.
 */

import React from "react";
import type { WhiteboardText } from "@/lib/stores/workspace-types";
import { TiptapInlineEditor } from "../tiptap-inline-editor";
import { isRichHtml } from "../../lib/object-render-utils";
import { isBlankText } from "../../lib/fresh-edits";
import { RichContent, LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

export function TextObject({
  object: o,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
}: ObjectViewBaseProps & { object: WhiteboardText }) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const dblClick = () => onDoubleClick?.(o.id);
  const commitEdit = (text: string) => onCommitEdit?.(o.id, text);
  const selectionStyle = selected
    ? {
        boxShadow:
          "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)",
      }
    : undefined;

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-canvas-object-kind="text"
      data-canvas-object-id={o.id}
      onPointerDown={editing ? undefined : handle}
      onDoubleClick={dblClick}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        minHeight: o.h,
        color: o.color,
        fontSize: o.fontSize,
        fontWeight: o.fontWeight ?? 400,
        textAlign: o.align ?? "left",
        cursor: editing ? "text" : o.locked ? "default" : "move",
        opacity: o.locked ? 0.85 : 1,
        userSelect: editing ? "text" : "none",
        fontFamily: o.fontFamily ?? "ui-sans-serif, system-ui, sans-serif",
        whiteSpace: "pre-wrap",
        wordWrap: "break-word",
        ...selectionStyle,
        zIndex: o.z,
      }}
    >
      {editing ? (
        <TiptapInlineEditor
          initialText={o.content}
          onCommit={commitEdit}
          label="Text"
          color={o.color}
          fontSize={o.fontSize}
          fontWeight={o.fontWeight ?? 400}
          align={o.align ?? "left"}
          padding={0}
        />
      ) : isBlankText(o.content) ? (
        // Also for an editor's empty paragraph ("<p></p>"), which shows nothing.
        <span style={{ opacity: 0.4 }}>Text</span>
      ) : isRichHtml(o.content) ? (
        <RichContent html={o.content} />
      ) : (
        o.content
      )}
      {o.locked && !editing && <LockBadge z={o.z} />}
    </div>
  );
}
