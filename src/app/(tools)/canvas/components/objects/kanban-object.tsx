"use client";

/**
 * Kanban-frame object view. Extracted verbatim from object-renderer's
 * `case "kanban"` — a frame with column dividers + labels.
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
 *
 * It is drawn as a ruled sheet: a painted rail along its columns' names,
 * each count in a pen ring, and a barrier by one over its limit.
 */

import React, { useEffect, useRef, useState } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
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
import { LANES, SHEET_CORNERS, cssCorners } from "../../lib/object-ink";
import { useCanvasStore } from "../../use-canvas-store";
import { COUNT_FONT, FOLDER_TAB, PEN, PEN_PX, SELECTED_RING } from "./drawn-parts";
import { InlineEditor, LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

/** The paint of its rail and its tab. */
const RAIL = "color-mix(in srgb, var(--pigment-info) 26%, var(--card))";

/** Three lanes with a card or two in each: what stands before the kanban's name. */
function LanesMark() {
  return (
    <svg
      viewBox="0 0 17 14"
      width={16}
      height={13}
      style={{ flexShrink: 0 }}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-paper" d={LANES.paper} />
      <path className="ink-paint ink-fill-info" d={LANES.cards} />
      <path
        d={LANES.lines}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
    </svg>
  );
}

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
  const selectionStyle = selected ? { boxShadow: SELECTED_RING } : undefined;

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
        border: `${PEN_PX}px solid ${PEN}`,
        borderRadius: cssCorners(SHEET_CORNERS),
        background: "color-mix(in srgb, var(--pigment-info) 6%, transparent)",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        ...selectionStyle,
      }}
    >
      <div
        // Its name tab, as a frame's (lib/board-hit-test).
        data-canvas-title-tab={o.id}
        style={{
          ...FOLDER_TAB,
          top: -22,
          left: 6,
          height: 22,
          fontSize: 12,
          fontWeight: 600,
          background: RAIL,
          padding: "0 9px 0 6px",
          display: "flex",
          alignItems: "center",
          gap: 5,
          // A long name ends in "…" at the board's side, off its neighbours.
          maxWidth: Math.max(60, o.w - 12),
          ...(editingName ? { minWidth: 140 } : null),
        }}
        onPointerDown={editingName ? stop : undefined}
      >
        {editingName ? (
          <InlineEditor
            initialText={o.label ?? ""}
            onCommit={commitName}
            label="Kanban name"
            maxLength={MAX_TITLE_LEN}
            background="var(--card)"
            color="var(--text)"
            fontSize={12}
            padding={2}
          />
        ) : (
          <>
            <LanesMark />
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
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: KANBAN_HEADER_PX,
          boxSizing: "border-box",
          borderBottom: `${PEN_PX}px solid ${PEN}`,
          borderRadius: "7.5px 4.5px 0 0 / 5.5px 8.5px 0 0",
          background: RAIL,
          pointerEvents: "none",
        }}
      />
      {/* A finger's grip on the column headers, 44 px on screen: their
          labels are a 12 px line it would mostly miss (lib/touch-hit). */}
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
                  background: "color-mix(in srgb, var(--pigment-warning) 12%, transparent)",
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
                  height: "100%",
                  background: "var(--border)",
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
                padding: editingColumn === i ? "8px 6px 0" : "0 6px 1px",
                boxSizing: "border-box",
                fontSize: 12,
                lineHeight: "16px",
                fontWeight: 600,
                color: "var(--text)",
                fontFamily: "ui-sans-serif, system-ui, sans-serif",
                ...(editingColumn === i ? null : { display: "flex", alignItems: "center", gap: 5 }),
              }}
            >
              {editingColumn === i ? (
                <InlineEditor
                  initialText={columnLabel(o, i)}
                  onCommit={(text) => commitColumn(i, text)}
                  label="Column name"
                  maxLength={MAX_SHORT_LEN}
                  background="var(--card)"
                  color="var(--text)"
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
                      minWidth: 20,
                      height: 20,
                      boxSizing: "border-box",
                      padding: "0 4px",
                      border: `${over ? 2 : 1.25}px solid ${over ? "var(--warning)" : PEN}`,
                      borderRadius: "52% 48% 50% 50% / 49% 52% 48% 51%",
                      textAlign: "center",
                      lineHeight: over ? "16px" : "17.5px",
                      fontFamily: COUNT_FONT,
                      background: "var(--card)",
                    }}
                  >
                    {limit === null ? count : `${count}/${limit}`}
                  </span>
                  {over && <InkArt drawing={BARRIER} still className="h-5 w-5 shrink-0" />}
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
                  border: "1.25px dashed var(--border)",
                  borderRadius: "7px 5px 8px 6px / 6px 8px 5px 7px",
                  background: "transparent",
                  color: "var(--text)",
                  fontSize: 12,
                  fontFamily: "ui-sans-serif, system-ui, sans-serif",
                  cursor: "pointer",
                }}
              >
                <span className="block truncate">+ Add card</span>
              </button>
            )}
          </React.Fragment>
        );
      })}
      {o.locked && !editing && <LockBadge z={o.z} />}
    </div>
  );
}
