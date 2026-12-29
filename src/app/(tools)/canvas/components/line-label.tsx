"use client";

import { useMemo, useRef } from "react";
import type { Vec2 } from "@/lib/geometry/bbox";
import { widthOf } from "@/lib/whiteboard/svg-boxes";
import { labelTab } from "../lib/object-ink";
import { PEN } from "./objects/drawn-parts";

const LABEL_PX = 12;

/**
 * The words on a line, an arrow or a connector, on a paper tab over the
 * middle of it, in the SVG that draws it; while `editing`, a field in their
 * place.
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
  const width = useMemo(() => (label ? widthOf(label, LABEL_PX) : 0), [label]);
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
  // They're part of the line, above its hit stroke: a press on them or on
  // their tab picks it and a double-click edits them, as on the line.
  const press = {
    "data-canvas-object-id": id,
    onPointerDown,
    onDoubleClick: onEdit,
  };
  const pressStyle = {
    pointerEvents: "auto",
    cursor: onPointerDown ? "pointer" : "inherit",
  } as const;
  return (
    <>
      <path
        {...press}
        d={labelTab(at.x, at.y - 4, width)}
        strokeWidth={1.25}
        style={{ ...pressStyle, fill: "var(--card)", stroke: PEN }}
      />
      <text
        {...press}
        x={at.x}
        y={at.y - 4}
        fontSize={LABEL_PX}
        fill={color}
        textAnchor="middle"
        style={pressStyle}
      >
        {label}
      </text>
    </>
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
          border: "1.5px solid var(--accent)",
          borderRadius: "5px 6px 4px 6px / 6px 4px 5px 5px",
          background: "var(--card)",
          color: "var(--text)",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          outline: "none",
        }}
      />
    </foreignObject>
  );
}
