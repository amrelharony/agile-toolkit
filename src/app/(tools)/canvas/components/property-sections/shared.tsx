"use client";

import type {
  WhiteboardObject,
  WhiteboardSticky,
  WhiteboardShape,
  WhiteboardText,
  WhiteboardLine,
  WhiteboardConnector,
  WhiteboardFreehand,
  WhiteboardFrame,
  WhiteboardCard,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardKanbanFrame,
} from "@/lib/stores/workspace-types";
import { isSprintBoard } from "../../lib/live-board-ids";

/** Sticky palette — matches templates.ts STICKY_PALETTE. */
export const STICKY_COLORS = ["#fde68a", "#fca5a5", "#bef264", "#a5f3fc", "#fbcfe8", "#c4b5fd"];
/** Stroke + fill palette for shapes / text / freehand. */
export const PAINT_COLORS = [
  "#e5e7eb",
  "#94a3b8",
  "#0b0f17",
  "#00f0ff",
  "#a78bfa",
  "#34d399",
  "#f59e0b",
  "#f87171",
  "#60a5fa",
];
/** Sans-first font picker — three options is enough to avoid a
 * dropdown library while still giving users an escape hatch from the
 * default. */
export const FONT_FAMILIES: { label: string; value: string | undefined }[] = [
  { label: "Sans", value: undefined },
  { label: "Serif", value: "ui-serif, Georgia, serif" },
  { label: "Mono", value: "ui-monospace, SFMono-Regular, monospace" },
];
export const FONT_SIZES = [10, 12, 14, 16, 20, 28, 40];
export const STROKE_WIDTHS = [1, 2, 4, 6];

/**
 * Touch size for the bar's small buttons: 44 px on coarse pointers, the
 * dense desktop size unchanged. (Utilities, so they also beat a button's
 * own `min-w-[…]`.)
 */
export const TOUCH = "pointer-coarse:min-h-11 pointer-coarse:min-w-11";

/** Patch the styles of one or more objects (the caller bumps versions). */
export type PatchStyles = (updates: { id: string; patch: Partial<WhiteboardObject> }[]) => void;

/**
 * The selection split by what each section edits. Built once per render
 * and handed to every section, so each one reads the same lists.
 */
export interface SelectionGroups {
  /** Every selected object. */
  all: readonly WhiteboardObject[];
  /** The object types present. */
  types: ReadonlySet<WhiteboardObject["type"]>;
  stickies: WhiteboardSticky[];
  shapes: WhiteboardShape[];
  texts: WhiteboardText[];
  /** Lines and arrows. */
  lines: WhiteboardLine[];
  connectors: WhiteboardConnector[];
  freehands: WhiteboardFreehand[];
  frames: WhiteboardFrame[];
  // Phase 25-26 types — single-edit only (no bulk apply for these).
  cards: WhiteboardCard[];
  timers: WhiteboardTimer[];
  votings: WhiteboardVoting[];
  /** Plain kanbans only (not Sprint boards). */
  kanbans: WhiteboardKanbanFrame[];
}

export function groupSelection(selection: readonly WhiteboardObject[]): SelectionGroups {
  return {
    all: selection,
    types: new Set(selection.map((o) => o.type)),
    stickies: selection.filter((o): o is WhiteboardSticky => o.type === "sticky"),
    shapes: selection.filter(
      (o): o is WhiteboardShape =>
        o.type === "rect" || o.type === "ellipse" || o.type === "diamond" || o.type === "triangle"
    ),
    texts: selection.filter((o): o is WhiteboardText => o.type === "text"),
    lines: selection.filter((o): o is WhiteboardLine => o.type === "line" || o.type === "arrow"),
    connectors: selection.filter((o): o is WhiteboardConnector => o.type === "connector"),
    freehands: selection.filter((o): o is WhiteboardFreehand => o.type === "freehand"),
    frames: selection.filter((o): o is WhiteboardFrame => o.type === "frame"),
    cards: selection.filter((o): o is WhiteboardCard => o.type === "card"),
    timers: selection.filter((o): o is WhiteboardTimer => o.type === "timer"),
    votings: selection.filter((o): o is WhiteboardVoting => o.type === "voting"),
    // A Sprint board's columns are the story statuses (its reconcile puts
    // them back), so the column presets are for plain kanbans only.
    kanbans: selection.filter(
      (o): o is WhiteboardKanbanFrame => o.type === "kanban" && !isSprintBoard(o)
    ),
  };
}

/** Every section's props: the grouped selection and the patch call. */
export interface SectionProps {
  sel: SelectionGroups;
  onPatch: PatchStyles;
}

/** Apply the same patch to every object in `targets`. */
export function patchAll<T extends WhiteboardObject>(
  onPatch: PatchStyles,
  targets: readonly T[],
  patch: Partial<T>
): void {
  if (targets.length === 0) return;
  onPatch(targets.map((o) => ({ id: o.id, patch: patch as Partial<WhiteboardObject> })));
}

/** The hairline that ends a group of controls. */
export function SectionDivider() {
  return <div className="w-px h-4 bg-border/70 mx-1.5" />;
}

/** Compact swatch row reused for fill / stroke / text-color pickers.
 *
 * Sleek redesign: dropped the inline "FILL"/"STROKE"/"TEXT" labels —
 * they were taking horizontal space and the colour clusters speak for
 * themselves with tooltip-aware swatches. The aria-label on the wrapper
 * still announces the role for screen readers, and each swatch's
 * title/aria carries the colour value. */
export function PaletteRow({
  label,
  colors,
  onPick,
}: {
  label: string;
  colors: readonly string[];
  onPick: (c: string) => void;
}) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label={label} title={label}>
      {colors.map((c) => (
        <Swatch
          key={c}
          label={`${label} ${c}`}
          title={`${label}: ${c}`}
          background={
            c === "transparent"
              ? "repeating-conic-gradient(#374151 0% 25%, transparent 0% 50%) 50% / 6px 6px"
              : c
          }
          onClick={() => onPick(c)}
        />
      ))}
      <SectionDivider />
    </div>
  );
}

/**
 * One colour swatch. The visible dot is 14 px with a mouse (full
 * circles, a hover ring instead of scale so neighbours don't jitter);
 * on touch the button grows to a 44 px target around a 20 px dot, so a
 * fingertip doesn't land on the next colour 2 px away. The bar scrolls
 * sideways, so it can take the extra width.
 */
export function Swatch({
  label,
  title,
  background,
  onClick,
}: {
  label: string;
  title: string;
  background: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      onClick={onClick}
      // Named group: a plain `group` would also light up from any
      // ancestor `.group` being hovered.
      className="group/swatch flex shrink-0 items-center justify-center rounded-full pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <span
        aria-hidden="true"
        className="block w-3.5 h-3.5 rounded-full border border-black/20 transition-shadow group-hover/swatch:ring-2 group-hover/swatch:ring-accent/50 pointer-coarse:w-5 pointer-coarse:h-5"
        style={{ background }}
      />
    </button>
  );
}
