"use client";

/**
 * Free text object view. Extracted verbatim from object-renderer's
 * `case "text"` — rich-text aware, with a Tiptap editor while editing.
 * After a change made here that moves its foot, it saves the height its
 * text takes as `h` (lib/text-height), so handles, connectors and culling
 * use the box you see. One as wide as its text (`autoWidth`) saves its
 * width too, and widens as it's typed in (lib/text-width).
 */

import React, { useEffect, useLayoutEffect, useRef } from "react";
import type { WhiteboardText } from "@/lib/stores/workspace-types";
import { TiptapInlineEditor } from "../tiptap-inline-editor";
import { isRichHtml } from "../../lib/object-render-utils";
import { isBlankText } from "../../lib/fresh-edits";
import { measuredTextHeight, naturalTextHeight, takeTextHeightAsk } from "../../lib/text-height";
import { autoTextMax, autoWidthStyle, measuredTextBox, naturalTextBox } from "../../lib/text-width";
import { RichContent, LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function TextObject({
  object: o,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onMeasured,
}: ObjectViewBaseProps & {
  object: WhiteboardText;
  /** Saves the height its text takes, as `h`, and an auto box's width (the board's onObjectMeasured). */
  onMeasured?: (id: string, h: number, w?: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // Once the version a change made here asked for shows (its text
  // committed, a new size or font, a copy landed), and not while it's
  // typed in: measure it, before it paints, and save the height when it
  // moved (a copy's only when it grew). A peer's version is never asked
  // for, so it never writes (lib/text-height).
  useIsomorphicLayoutEffect(() => {
    if (editing || !onMeasured) return;
    const fit = takeTextHeightAsk(o.id, o.version);
    const el = rootRef.current;
    if (!fit || !el) return;
    if (o.autoWidth) {
      const box = naturalTextBox(el, o.fontSize);
      const next = box && measuredTextBox(o, box, fit);
      if (next) onMeasured(o.id, next.h, next.w);
      return;
    }
    const natural = naturalTextHeight(el);
    const h = natural === null ? null : measuredTextHeight(o.h, natural, fit);
    if (h !== null) onMeasured(o.id, h);
    // Only a new version can have been asked for: o.h, onMeasured and the
    // rest are read as they are when it shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id, o.version, editing]);
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const dblClick = () => onDoubleClick?.(o.id);
  const commitEdit = (text: string) => onCommitEdit?.(o.id, text);
  const selectionStyle = selected
    ? {
        boxShadow:
          "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)",
      }
    : undefined;

  // An auto box whose text is centred, or set to the right, widens from there.
  const widens =
    !editing || !o.autoWidth
      ? ""
      : o.align === "center"
        ? ` translateX(${o.w / 2}px) translateX(-50%)`
        : o.align === "right"
          ? ` translateX(${o.w}px) translateX(-100%)`
          : "";

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={rootRef}
      data-canvas-object-kind="text"
      data-canvas-object-id={o.id}
      onPointerDown={editing ? undefined : handle}
      onDoubleClick={dblClick}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${widens}${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        ...(o.autoWidth ? autoWidthStyle(o, editing ? o.fontSize : o.w) : { width: o.w }),
        minHeight: o.h,
        color: o.color,
        fontSize: o.fontSize,
        fontWeight: o.fontWeight ?? 400,
        textAlign: o.align ?? "start",
        cursor: editing ? "text" : o.locked ? "default" : "move",
        opacity: o.locked ? 0.85 : 1,
        userSelect: editing ? "text" : "none",
        WebkitUserSelect: editing ? "text" : "none",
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
          align={o.align}
          padding={0}
          growsParent={o.autoWidth ? { maxWidth: autoTextMax(o.fontSize) } : true}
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
