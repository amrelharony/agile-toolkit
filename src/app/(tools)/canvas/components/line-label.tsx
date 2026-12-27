"use client";

import { useRef } from "react";
import type { Vec2 } from "@/lib/geometry/bbox";

/**
 * The words on a line, an arrow or a connector, over the middle of it, in
 * the SVG that draws it; while `editing`, a field in their place.
 */
export function LineLabel({
  id,
  name,
  at,
  label,
  color,
  editing,
  onPointerDown,
  onEdit,
  onCommit,
}: {
  id: string;
  /** What the label is on ("Connector"), for the field's name. */
  name: string;
  /** Halfway along the line. */
  at: Vec2;
  label: string | undefined;
  color: string;
  editing: boolean;
  /** A press on the words, where the object they're in doesn't hear it itself. */
  onPointerDown?: (e: React.PointerEvent) => void;
  onEdit?: () => void;
  onCommit?: (text: string) => void;
}) {
  if (editing) {
    return (
      <LineLabelEditor
        cx={at.x}
        cy={at.y - 4}
        name={name}
        initial={label ?? ""}
        onCommit={(text) => onCommit?.(text)}
      />
    );
  }
  if (!label) return null;
  return (
    <text
      data-canvas-object-id={id}
      x={at.x}
      y={at.y - 4}
      fontSize={12}
      fill={color}
      textAnchor="middle"
      style={{
        paintOrder: "stroke",
        stroke: "var(--wb-ground, #0b0f17)",
        strokeWidth: 3,
        // They're part of the line, above its hit stroke: a press on them
        // picks it and a double-click edits them, as on the line.
        pointerEvents: "auto",
        cursor: onPointerDown ? "pointer" : "inherit",
      }}
      onPointerDown={onPointerDown}
      onDoubleClick={onEdit}
    >
      {label}
    </text>
  );
}

/**
 * The field a label is typed in.
 *
 * Lives inside an SVG `<foreignObject>` so the HTML input scales with
 * the world transform (a label at zoom 2.0 looks twice the
 * normal size). Auto-focuses + selects on mount; commits on Enter /
 * blur, cancels on Esc.
 *
 * Sized at 140×24 world units so the box reads at typical zoom
 * without being overwhelming on highly-zoomed boards. The label
 * commits even when blank — empty string clears the label, matching
 * how stickies/text handle clearing.
 */
function LineLabelEditor({
  cx,
  cy,
  name,
  initial,
  onCommit,
}: {
  cx: number;
  cy: number;
  name: string;
  initial: string;
  onCommit: (text: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Focus + select-all on mount so the user can immediately overwrite
  // the existing label. Matches the InlineEditor pattern used for
  // stickies / text / shapes.
  const handleRef = (el: HTMLInputElement | null) => {
    inputRef.current = el;
    if (el) {
      el.focus();
      el.select();
    }
  };
  const commit = () => {
    const text = inputRef.current?.value ?? "";
    onCommit(text);
  };
  return (
    <foreignObject
      x={cx - 70}
      y={cy - 12}
      width={140}
      height={24}
      // Block pointer events from reaching the SVG hit path beneath —
      // otherwise clicking inside the input deselects the line.
      style={{ overflow: "visible" }}
    >
      <input
        ref={handleRef}
        type="text"
        dir="auto"
        aria-label={`${name} label`}
        defaultValue={initial}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            // Esc cancels — commit the ORIGINAL value so the
            // editingObjectId clears without mutating the label.
            onCommit(initial);
          }
        }}
        onBlur={commit}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        maxLength={200}
        // Inline styles because this lives inside SVG — Tailwind
        // classes apply but the host is foreignObject and we want
        // predictable rendering at any zoom level.
        style={{
          width: "100%",
          height: "100%",
          fontSize: 12,
          textAlign: "center",
          padding: "0 4px",
          border: "1px solid var(--accent)",
          borderRadius: 3,
          background: "var(--wb-ground, #0b0f17)",
          color: "var(--wb-ink, #e5e7eb)",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          outline: "none",
        }}
      />
    </foreignObject>
  );
}
