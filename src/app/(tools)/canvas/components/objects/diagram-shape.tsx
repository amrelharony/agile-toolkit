"use client";

import { useRef } from "react";
import {
  Database,
  Server,
  Cloud,
  User,
  Cog,
  Diamond as DiamondIcon,
  ListOrdered,
  Globe,
  Monitor,
  Smartphone,
  Container,
  Lock,
  Workflow,
  GitMerge,
  Layers,
  Mail,
  type LucideIcon,
} from "lucide-react";
import { DIAGRAM_ART } from "@/lib/ink/drawings/options/canvas";
import type { InkDrawing } from "@/lib/ink/types";
import { DIAGRAM_KINDS, type DiagramKind } from "@/lib/whiteboard/diagram-kinds";
import { inkOnLight } from "@/lib/whiteboard/paper-ink";
import { useBoardPaper } from "../../hooks/use-board-paper";
import type { WhiteboardDiagramShape, WhiteboardObject } from "@/lib/stores/workspace-types";
import { SHEET_CORNERS, cssCorners } from "../../lib/object-ink";
import { COUNT_FONT, TintedArt, sheetShadow } from "./drawn-parts";

const ICONS: Record<DiagramKind, LucideIcon> = {
  database: Database,
  server: Server,
  cloud: Cloud,
  user: User,
  process: Cog,
  decision: DiamondIcon,
  queue: ListOrdered,
  api: Globe,
  client: Monitor,
  mobile: Smartphone,
  container: Container,
  auth: Lock,
  workflow: Workflow,
  gateway: GitMerge,
  cache: Layers,
  notification: Mail,
};

/**
 * Registry of named diagram shapes. Each kind has:
 *   - `label`: human-readable name (used by the picker)
 *   - `icon`: lucide icon component, for the lists that show icons
 *   - `art`: what's drawn inside the box
 *   - `tint`: the colour of its border and of what the drawing is painted with
 *
 * Extending: add a row to lib/whiteboard/diagram-kinds, its icon above and
 * its drawing to lib/ink/drawings/options/canvas. The picker iterates this
 * object, the renderer looks up by kind.
 */
export const DIAGRAM_SHAPE_KINDS: Record<
  string,
  { label: string; icon: LucideIcon; art: InkDrawing; tint: string }
> = Object.fromEntries(
  Object.entries(DIAGRAM_KINDS).map(([kind, def]) => [
    kind,
    { ...def, icon: ICONS[kind as DiagramKind], art: DIAGRAM_ART[kind as DiagramKind] },
  ])
);

/**
 * Renders a named diagram shape as a slip of paper: its drawing at the top,
 * its label below. The registry's `tint` colours the outline and paints the
 * drawing, so each kind reads at a glance from across the canvas (a 40px-wide
 * database looks like one, not like "generic box #4").
 *
 * Falls back to a plain bordered box with the kind string if the
 * kind isn't in the registry — defensive in case a peer broadcasts
 * a shape we don't recognise yet.
 */
export function DiagramShape({
  object,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onShapeNext,
}: {
  object: WhiteboardDiagramShape;
  selected: boolean;
  editing: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
  onCommitEdit?: (text: string) => void;
  /** Tab in its label: commits it and opens a connected shape that way. */
  onShapeNext?: (text: string, dir: "right" | "below") => boolean;
}) {
  const def = DIAGRAM_SHAPE_KINDS[object.kind];
  const paper = useBoardPaper();
  const own = object.stroke ?? def?.tint ?? "#94a3b8";
  const tint = paper === "light" ? inkOnLight(own) : own;
  const fill = object.fill ?? "var(--card)";
  // The drawing scales with the shape's height; clamped so a very
  // small or very large shape still reads cleanly.
  const artSize = Math.max(20, Math.min(48, Math.floor(object.h * 0.4)));
  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onPointerDown={editing ? undefined : onPointerDown}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.();
      }}
      data-canvas-object-kind="diagramShape"
      data-canvas-object-id={object.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${object.x}px, ${object.y}px, 0)${object.rotation ? ` rotate(${object.rotation}deg)` : ""}`,
        width: object.w,
        height: object.h,
        background: fill,
        border: `1.5px solid ${tint}`,
        borderRadius: cssCorners(SHEET_CORNERS),
        boxShadow: sheetShadow(selected),
        color: "var(--text)",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        fontSize: 11,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        padding: 6,
        cursor: editing ? "text" : object.locked ? "default" : "move",
        zIndex: object.z,
        opacity: object.locked ? 0.85 : 1,
        userSelect: editing ? "text" : "none",
        WebkitUserSelect: editing ? "text" : "none",
        boxSizing: "border-box",
      }}
    >
      {def?.art ? (
        <TintedArt drawing={def.art} tint={tint} size={artSize} />
      ) : (
        <span style={{ fontSize: 12, color: tint, fontFamily: COUNT_FONT }}>{object.kind}</span>
      )}
      {editing ? (
        <ShapeLabelEditor
          initial={object.label}
          onCommit={(t) => onCommitEdit?.(t)}
          onCommitAndNext={onShapeNext}
        />
      ) : (
        <div
          style={{
            textAlign: "center",
            width: "100%",
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            lineHeight: 1.2,
          }}
        >
          {object.label || <span style={{ opacity: 0.45 }}>{def?.label ?? object.kind}</span>}
        </div>
      )}
    </div>
  );
}

/**
 * Inline label editor — same pattern as sticky/text but trimmed for
 * a single-line label. Single-line because diagram shapes are
 * usually icons + a short caption; multi-line bloats the diagram.
 */
function ShapeLabelEditor({
  initial,
  onCommit,
  onCommitAndNext,
}: {
  initial: string;
  onCommit: (text: string) => void;
  /** As InlineEditor's: Tab (Shift+Tab: below) goes on to a connected shape. */
  onCommitAndNext?: (text: string, dir: "right" | "below") => boolean;
}) {
  const ended = useRef(false);
  return (
    <input
      type="text"
      dir="auto"
      aria-label="Diagram shape label"
      autoFocus
      defaultValue={initial}
      maxLength={120}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        if (!ended.current) onCommit(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          onCommit((e.currentTarget as HTMLInputElement).value);
        } else if (e.key === "Tab" && onCommitAndNext && !(e.metaKey || e.ctrlKey || e.altKey)) {
          e.preventDefault();
          ended.current = true;
          ended.current = onCommitAndNext(e.currentTarget.value, e.shiftKey ? "below" : "right");
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{
        width: "100%",
        textAlign: "center",
        background: "transparent",
        border: "none",
        outline: "1px solid var(--accent)",
        outlineOffset: -1,
        borderRadius: 4,
        color: "inherit",
        fontFamily: "inherit",
        fontSize: "inherit",
        padding: "1px 4px",
      }}
    />
  );
}

/**
 * Default-size helper for a new diagram shape — exposed so the
 * picker / addObjectAt path size new shapes consistently.
 */
export const DIAGRAM_SHAPE_DEFAULT = { w: 120, h: 88 } as const;

/** Type-narrowing helper used by the renderer dispatch. */
export function isDiagramShape(o: WhiteboardObject): o is WhiteboardDiagramShape {
  return o.type === "diagramShape";
}
