"use client";

/**
 * Kanban-frame object view. Extracted verbatim from object-renderer's
 * `case "kanban"` — a dashed frame with column dividers + labels.
 *
 * A plain kanban's name and column names are its own to edit: a
 * double-click on its name tab or body renames the kanban, one on a
 * column's name renames that column (the board passes the point, and a
 * finger's double-tap on the names' band does too: lib/kanban-columns).
 * Each column says how many cards it holds, against its limit when it has
 * one ("4/3", marked once over: lib/kanban-layout), and ends in "+ Add
 * card", which makes a card in it with its title open. A Sprint board's
 * name, columns and cards are its sprint's (lib/live-boards): it counts
 * its cards, and gets none of the rest.
 */

import React, { useEffect, useRef, useState } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardKanbanFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { MAX_SHORT_LEN, MAX_TITLE_LEN } from "@/lib/whiteboard/object-validator";
import { KANBAN_HEADER_HIT_CLASS, WORLD_ROW_TOUCH_HIT_CLASS } from "../../lib/touch-hit";
import {
  KANBAN_HEADER_PX,
  columnLabel,
  columnWidth,
  isPlainKanban,
  kanbanPartAt,
  renameColumnPatch,
} from "../../lib/kanban-columns";
import { columnCounts, columnLimit } from "../../lib/kanban-layout";
import { useCanvasStore } from "../../use-canvas-store";
import { InlineEditor, LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

/** A press on a control of its own is the control's: no drag, no edit from a quick second press. */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function KanbanObject({
  object: o,
  selected,
  editing = false,
  readOnly = false,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onMutate,
  onAddCard,
}: ObjectViewBaseProps & {
  object: WhiteboardKanbanFrame;
  /** A viewer's board: no "+ Add card". */
  readOnly?: boolean;
  onMutate?: (id: string, patch: Partial<WhiteboardObject>) => void;
  /** "+ Add card" at the foot of column `col`. */
  onAddCard?: (id: string, col: number) => void;
}) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const plain = isPlainKanban(o);
  const n = o.columns.length;
  const colW = columnWidth(o);
  // As one string, so a change elsewhere on the board draws nothing here.
  const counts = useWorkspaceStore((s) =>
    columnCounts(
      o,
      (s.whiteboardObjects ?? []).filter((x) => x.type === "card" && x.boardId === o.boardId)
    ).join()
  ).split(",");
  const selectionStyle = selected
    ? {
        boxShadow:
          "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)",
      }
    : undefined;

  // What an edit opens: the column name under the board's edit point (a
  // double-click's or a double-tap's, read once, as a table reads its
  // cell's), else the kanban's own name.
  const [part, setPart] = useState<"name" | number | null>(null);
  // One commit per edit: Enter's, not a blur's after it as well.
  const committedRef = useRef(false);
  // The column's name as its editor opened.
  const openedRef = useRef("");
  useEffect(() => {
    committedRef.current = false;
    if (!editing) {
      setPart(null);
      return;
    }
    const { editPoint, setEditPoint, camera } = useCanvasStore.getState();
    if (editPoint && editPoint.id === o.id) {
      setEditPoint(null);
      const opened = kanbanPartAt(o, editPoint, camera.zoom);
      if (typeof opened === "number") openedRef.current = columnLabel(o, opened);
      setPart(opened);
    } else {
      setPart("name");
    }
    // Only the edit flag starts it; the rest is read as it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const editingName = editing && part === "name";
  const editingColumn = editing && typeof part === "number" ? part : null;

  const commitName = (text: string) => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCommitEdit?.(o.id, text);
  };
  // A column's name is the kanban's, saved as one change; the edit then
  // ends as any does (its name unchanged, so no second step). With nothing
  // typed, the column keeps the name it has now: a teammate may have given it.
  const commitColumn = (i: number, text: string) => {
    if (committedRef.current) return;
    committedRef.current = true;
    const patch = text === openedRef.current ? null : renameColumnPatch(o, i, text);
    if (patch) onMutate?.(o.id, patch as Partial<WhiteboardObject>);
    onCommitEdit?.(o.id, o.label ?? "");
  };

  // Kanban frames render like Frame but with column dividers; we
  // reuse the existing frame logic by short-circuiting here.
  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), as a frame's.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-canvas-object-kind="kanban"
      data-canvas-object-id={o.id}
      onPointerDown={editing ? undefined : handle}
      onDoubleClick={plain ? () => onDoubleClick?.(o.id) : undefined}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)`,
        width: o.w,
        height: o.h,
        border: "1.5px dashed #60a5fa",
        borderRadius: 8,
        background: "rgba(96, 165, 250, 0.05)",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        ...selectionStyle,
      }}
    >
      <div
        // Its name tab, as a frame's (lib/board-hit-test).
        data-canvas-title-tab={o.id}
        style={{
          position: "absolute",
          top: -22,
          left: 6,
          fontSize: 12,
          color: "var(--wb-blue, #60a5fa)",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          background: "var(--wb-ground, #0b0f17)",
          padding: "1px 6px",
          borderRadius: 3,
          display: "flex",
          // A long name ends in "…" at the board's side, off its neighbours.
          maxWidth: Math.max(60, o.w - 12),
          ...(editingName ? { minWidth: 140, minHeight: 20 } : null),
        }}
        onPointerDown={editingName ? stop : undefined}
      >
        {editingName ? (
          <InlineEditor
            initialText={o.label ?? ""}
            onCommit={commitName}
            label="Kanban name"
            maxLength={MAX_TITLE_LEN}
            background="var(--wb-ground, #0b0f17)"
            color="var(--wb-ink, #e5e7eb)"
            fontSize={12}
            padding={2}
          />
        ) : (
          <>
            <span style={{ flexShrink: 0, whiteSpace: "pre" }}>▣ </span>
            <span
              dir="auto"
              className="truncate"
              title={o.label || undefined}
              style={o.label ? undefined : { opacity: 0.6 }}
            >
              {o.label || "Kanban"}
            </span>
          </>
        )}
      </div>
      {/* A finger's grip on the column headers, 44 px on screen: their
          labels are a 10 px line it would mostly miss (lib/touch-hit). */}
      <div data-canvas-title-tab={o.id} aria-hidden="true" className={KANBAN_HEADER_HIT_CLASS} />
      {/* Column dividers — visual cue for users to drop cards into. */}
      {o.columns.map((_key, i) => {
        const count = Number(counts[i]) || 0;
        const limit = plain ? columnLimit(o, i) : null;
        const over = limit !== null && count > limit;
        return (
          <React.Fragment key={i}>
            {over && (
              <div
                aria-hidden="true"
                data-kanban-over={i}
                style={{
                  position: "absolute",
                  left: i * colW,
                  top: 0,
                  width: colW,
                  height: o.h,
                  background: "rgba(251, 191, 36, 0.08)",
                  pointerEvents: "none",
                }}
              />
            )}
            {i > 0 && (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: (i / n) * o.w,
                  top: 0,
                  width: 1,
                  height: o.h,
                  background: "rgba(96, 165, 250, 0.3)",
                }}
              />
            )}
            {/* A pointer surface, as the kanban is: from the keyboard, the
              bar's Edit columns renames a column. */}
            {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
            <div
              // The column's name, and its band to double-click (a plain
              // kanban's): part of the name tab to a finger, as the band
              // under it is.
              data-canvas-title-tab={o.id}
              data-kanban-column={i}
              onDoubleClick={
                plain
                  ? (e) => {
                      e.stopPropagation();
                      onDoubleClick?.(o.id, {
                        x: o.x + (i + 0.5) * colW,
                        y: o.y + KANBAN_HEADER_PX / 2,
                      });
                    }
                  : undefined
              }
              onPointerDown={editingColumn === i ? stop : undefined}
              style={{
                position: "absolute",
                left: i * colW,
                top: 0,
                width: colW,
                height: KANBAN_HEADER_PX,
                padding: "8px 6px 0",
                boxSizing: "border-box",
                fontSize: 11,
                lineHeight: "12px",
                fontWeight: 600,
                color: "var(--wb-blue, #dbeafe)",
                fontFamily: "ui-sans-serif, system-ui, sans-serif",
                letterSpacing: 0.5,
                ...(editingColumn === i ? null : { display: "flex", gap: 6 }),
              }}
            >
              {editingColumn === i ? (
                <InlineEditor
                  initialText={columnLabel(o, i)}
                  onCommit={(text) => commitColumn(i, text)}
                  label="Column name"
                  maxLength={MAX_SHORT_LEN}
                  background="var(--wb-ground, #0b0f17)"
                  color="var(--wb-ink, #e5e7eb)"
                  fontSize={12}
                  padding={4}
                />
              ) : (
                <>
                  <span
                    style={{
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {columnLabel(o, i)}
                  </span>
                  <span
                    data-kanban-count={i}
                    title={
                      limit === null
                        ? `${count} card${count === 1 ? "" : "s"}`
                        : `${count} of ${limit} at most${over ? ": over its limit" : ""}`
                    }
                    style={{
                      flexShrink: 0,
                      height: 14,
                      marginTop: -1,
                      padding: "0 5px",
                      borderRadius: 7,
                      lineHeight: "14px",
                      fontVariantNumeric: "tabular-nums",
                      background: over ? "#fbbf24" : "rgba(96, 165, 250, 0.22)",
                      color: over ? "#1f1300" : "var(--wb-blue, #dbeafe)",
                    }}
                  >
                    {limit === null ? count : `${count}/${limit}`}
                  </span>
                </>
              )}
            </div>
            {plain && !readOnly && onAddCard && (
              <button
                type="button"
                data-board-control
                data-canvas-export-ignore="true"
                className={`${WORLD_ROW_TOUCH_HIT_CLASS} opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100`}
                aria-label={`Add card to ${columnLabel(o, i)}`}
                title="Add card"
                onPointerDown={stop}
                onDoubleClick={stop}
                onClick={() => onAddCard(o.id, i)}
                style={{
                  position: "absolute",
                  left: i * colW + 6,
                  // Its finger's hit area reaches this far under it, and no
                  // further (WORLD_ROW_TOUCH_HIT_CLASS): the kanban's edge.
                  bottom: 6,
                  width: Math.max(0, colW - 12),
                  height: 24,
                  border: "1px dashed rgba(96, 165, 250, 0.5)",
                  borderRadius: 6,
                  background: "transparent",
                  color: "var(--wb-blue, #93c5fd)",
                  fontSize: 12,
                  fontFamily: "ui-sans-serif, system-ui, sans-serif",
                  cursor: "pointer",
                }}
              >
                + Add card
              </button>
            )}
          </React.Fragment>
        );
      })}
      {o.locked && !editing && <LockBadge z={o.z} />}
    </div>
  );
}
