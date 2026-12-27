"use client";

/**
 * Frame object view. Extracted verbatim from object-renderer's `case "frame"` —
 * an outlined container with an editable label tab and, when selected, the
 * speaker-notes affordance (wired via onMutate). The tab counts what the
 * frame holds ("Glad · 7", lib/frame-membership), and the frame lights up
 * while a drag is taking objects into it.
 */

import React from "react";
import Link from "@/components/motion/transition-link";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { InlineEditor, LockBadge, FramePresenterNotesAffordance } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";
import { isStoryMapBoard } from "../../lib/live-board-ids";

export function FrameObject({
  object: o,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onMutate,
  childCount = 0,
  dropTarget = false,
}: ObjectViewBaseProps & {
  object: WhiteboardFrame;
  onMutate?: (id: string, patch: Partial<WhiteboardObject>) => void;
  /** What it holds, its text boxes aside. */
  childCount?: number;
  /** A drag is taking objects into it. */
  dropTarget?: boolean;
}) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const dblClick = () => onDoubleClick?.(o.id);
  const commitEdit = (text: string) => onCommitEdit?.(o.id, text);
  const selectionStyle = selected
    ? {
        boxShadow:
          "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)",
      }
    : undefined;
  // Where a drag's objects will land: a solid accent edge and a wash.
  const dropStyle = dropTarget
    ? {
        border: "2px solid var(--accent)",
        boxShadow: "inset 0 0 0 9999px color-mix(in srgb, var(--accent) 8%, transparent)",
      }
    : undefined;
  // A mouse's press on an unselected frame's body starts a marquee (its
  // tab takes the frame), so only a selected one shows it moves.
  const grabs = !editing && !o.locked;

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-canvas-object-kind="frame"
      data-canvas-object-id={o.id}
      data-drop-target={dropTarget ? "true" : undefined}
      onPointerDown={editing ? undefined : handle}
      onDoubleClick={dblClick}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        border: "1.5px solid var(--wb-frame, #7289a0)",
        borderRadius: 8,
        // A faint wash, so an empty frame reads as an area and not a box.
        background: o.fill ?? "var(--wb-frame-wash, rgba(148, 163, 184, 0.05))",
        zIndex: o.z,
        pointerEvents: "auto",
        cursor: editing ? "text" : grabs && selected ? "move" : "default",
        opacity: o.locked ? 0.85 : 1,
        ...selectionStyle,
        ...dropStyle,
      }}
    >
      {/* Label tab above the frame. Bumped from 12 → 14 px so it's
          readable at a normal zoom level — the prior size matched
          the toolbar font, blurring the line between frame chrome
          and frame content. Double-click swaps the static label
          for an InlineEditor; onCommitEdit routes the new text
          into `frame.label` via the type-aware commit handler in
          whiteboard-canvas.tsx. */}
      <div
        // A finger's press reads this: the tab grabs the frame, while the
        // body pans the board until it's selected (lib/board-hit-test).
        data-canvas-title-tab={o.id}
        style={{
          position: "absolute",
          top: -26,
          left: 6,
          fontSize: 14,
          fontWeight: 600,
          color: "var(--wb-soft, #cbd5e1)",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          background: "var(--wb-ground, #0b0f17)",
          padding: "2px 8px",
          borderRadius: 4,
          // A long name ends in "…" at the frame's side, off its neighbours.
          // Its field keeps to the frame too: a tab beside it covered its end.
          minWidth: editing ? Math.max(140, Math.min(220, o.w - 12)) : 60,
          maxWidth: Math.max(60, o.w - 12),
          minHeight: 20,
          display: "flex",
          alignItems: "center",
          cursor: grabs ? "move" : undefined,
        }}
        // Stop drag from starting when the user clicks the label tab
        // to enter edit mode.
        onPointerDown={editing ? (e) => e.stopPropagation() : undefined}
      >
        {editing ? (
          <InlineEditor
            initialText={o.label ?? ""}
            onCommit={commitEdit}
            label="Frame name"
            background="transparent"
            color="var(--wb-ink, #e5e7eb)"
            fontSize={14}
            fontWeight={600}
            padding={0}
          />
        ) : (
          <span
            dir="auto"
            className="truncate"
            title={o.label || undefined}
            style={o.label ? undefined : { opacity: 0.5 }}
          >
            {o.label || "Frame"}
          </span>
        )}
        {!editing && childCount > 0 && (
          <span data-frame-count="" style={{ opacity: 0.7, whiteSpace: "pre", flexShrink: 0 }}>
            {` · ${childCount}`}
          </span>
        )}
        {/* A live story map is read-only here: point to where it's edited. */}
        {!editing && isStoryMapBoard(o) && (
          <Link
            href="/story-mapper"
            data-canvas-export-ignore="true"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              marginLeft: 8,
              flexShrink: 0,
              fontSize: 12,
              fontWeight: 500,
              color: "inherit",
              textDecoration: "underline",
            }}
          >
            Edit in Story Mapper
          </Link>
        )}
      </div>
      {o.locked && !editing && <LockBadge z={o.z} />}
      {selected && !editing && onMutate && (
        <FramePresenterNotesAffordance
          notes={o.presenterNotes ?? ""}
          onCommit={(text) => onMutate(o.id, { presenterNotes: text } as Partial<WhiteboardObject>)}
        />
      )}
    </div>
  );
}
