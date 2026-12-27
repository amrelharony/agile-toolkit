"use client";

import { useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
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
  WhiteboardImage,
  WhiteboardTable,
  WhiteboardMindMapNode,
} from "@/lib/stores/workspace-types";
import { inkOnLight, type BoardPaper } from "@/lib/whiteboard/paper-ink";
import { useBoardPaper } from "../../hooks/use-board-paper";
import { isSprintBoard } from "../../lib/live-board-ids";
import { TOUCH, useBarLayout, useInBarPopover } from "./primitives";

export { TOUCH };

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
/**
 * The Highlighter's colours: bright, so its see-through ink still shows
 * on the dark board, and tints a pastel note without hiding its text.
 */
export const HIGHLIGHTER_COLORS = ["#facc15", "#34d399", "#00f0ff", "#f472b6", "#fb923c"];
/** The Highlighter's widths, px. */
export const HIGHLIGHTER_WIDTHS = [12, 20, 32];

/**
 * The palettes' colours by name, for the swatches' labels: a screen
 * reader says "Fill Yellow", not "Fill #f59e0b". "transparent" is None.
 */
const COLOR_NAMES: Readonly<Record<string, string>> = {
  // STICKY_COLORS
  "#fde68a": "Yellow",
  "#fca5a5": "Coral",
  "#bef264": "Lime",
  "#a5f3fc": "Aqua",
  "#fbcfe8": "Pink",
  "#c4b5fd": "Lavender",
  // PAINT_COLORS
  "#e5e7eb": "Light grey",
  "#94a3b8": "Grey",
  "#0b0f17": "Black",
  "#00f0ff": "Cyan",
  "#a78bfa": "Purple",
  "#34d399": "Green",
  // Not "Yellow": that's the sticky colour above, and this one reads orange.
  "#f59e0b": "Amber",
  "#f87171": "Red",
  "#60a5fa": "Blue",
  // HIGHLIGHTER_COLORS (with Green and Cyan above)
  "#facc15": "Bright yellow",
  "#f472b6": "Hot pink",
  "#fb923c": "Orange",
  // STICKY_INKS
  "#334155": "Slate",
  "#1e40af": "Navy",
  "#5b21b6": "Purple",
  "#14532d": "Forest",
  "#7f1d1d": "Maroon",
  "#78350f": "Brown",
  "#ffffff": "White",
  transparent: "None",
};

/** A palette colour's name ("Yellow"), or the colour itself if it has none. */
export function colorName(c: string): string {
  return COLOR_NAMES[c.toLowerCase()] ?? c;
}

/**
 * The value every one of `items` shares, or null when they differ (or
 * there are none). A swatch shows as picked only when it's every
 * selected object's colour.
 */
export function sharedValue<T>(
  items: readonly T[],
  read: (item: T) => string | undefined
): string | null {
  if (items.length === 0) return null;
  const first = read(items[0]) ?? null;
  for (let i = 1; i < items.length; i++) {
    if ((read(items[i]) ?? null) !== first) return null;
  }
  return first;
}

/**
 * The key of a field that saves into the selected objects: another once an
 * object comes in that wasn't there, so what was typed for one is never saved
 * into the one that takes its place. While one of several goes (a teammate
 * deletes it), the field stays, with the cursor and what's typed for the rest.
 */
export function useFieldKey(objects: readonly { id: string }[]): number {
  const ids = objects.map((o) => o.id);
  const held = useRef({ ids, key: 0 });
  const joined = ids.some((id) => !held.current.ids.includes(id));
  held.current = { ids, key: held.current.key + (joined ? 1 : 0) };
  return held.current.key;
}

/** A picked swatch's check mark: dark on a light colour, light on a dark one. */
export function onColor(c: string): string {
  const m = /^#([0-9a-f]{6})/i.exec(c);
  if (!m) return "text-text";
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? "text-black" : "text-white";
}
/**
 * A sticky's text when it has no colour of its own: the renderer's default
 * (objects/sticky-object). The bar's "A" calls it Auto.
 */
export const AUTO_STICKY_INK = "#0b0f17";

/**
 * Text colours for a sticky, dark enough to read on every pastel (4.5:1 on
 * the palest, Coral) plus White for a note in a dark colour. The "A" offers
 * only those that read on every selected note (lib/whiteboard/color-contrast), so an
 * ink can't make a note unreadable. Auto (AUTO_STICKY_INK) comes first.
 */
export const STICKY_INKS = [
  "#334155",
  "#1e40af",
  "#5b21b6",
  "#14532d",
  "#7f1d1d",
  "#78350f",
  "#ffffff",
];

/** Sans-first font picker — three options is enough to avoid a
 * dropdown library while still giving users an escape hatch from the
 * default. */
export const FONT_FAMILIES: { id: FontFamilyId; label: string; value: string | undefined }[] = [
  { id: "sans", label: "Sans", value: undefined },
  { id: "serif", label: "Serif", value: "ui-serif, Georgia, serif" },
  { id: "mono", label: "Mono", value: "ui-monospace, SFMono-Regular, monospace" },
];
export type FontFamilyId = "sans" | "serif" | "mono";

/** Which of FONT_FAMILIES a `fontFamily` is, or "other" for one set elsewhere. */
export function fontFamilyId(value: string | undefined): FontFamilyId | "other" {
  return FONT_FAMILIES.find((f) => f.value === (value || undefined))?.id ?? "other";
}

/**
 * The named text sizes, in px. Earlier picks from the old row of numbers
 * land on a step (14, 20, 28, 40) or show as Custom; a sticky's Auto (no
 * size of its own) comes before them.
 */
export const FONT_SIZE_STEPS = [
  { id: "S", name: "Small", px: 14 },
  { id: "M", name: "Medium", px: 20 },
  { id: "L", name: "Large", px: 28 },
  { id: "XL", name: "Extra large", px: 40 },
] as const;
export type FontSizeStepId = (typeof FONT_SIZE_STEPS)[number]["id"];

/** The custom size's range, px. */
export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 96;
/** The custom size stepper's − and + go from one of these to the next. */
export const FONT_SIZE_LADDER = [
  10, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 96,
];

/** The next size up (1) or down (-1) the ladder from `from`, kept in range. */
export function nextFontSize(from: number, dir: 1 | -1): number {
  if (dir > 0) return FONT_SIZE_LADDER.find((v) => v > from) ?? FONT_SIZE_MAX;
  for (let i = FONT_SIZE_LADDER.length - 1; i >= 0; i--) {
    if (FONT_SIZE_LADDER[i] < from) return FONT_SIZE_LADDER[i];
  }
  return FONT_SIZE_MIN;
}

/** A typed size, whole and in range. */
export function clampFontSize(px: number): number {
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(px)));
}

export const STROKE_WIDTHS = [1, 2, 4, 6];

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
  images: WhiteboardImage[];
  tables: WhiteboardTable[];
  topics: WhiteboardMindMapNode[];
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
    images: selection.filter((o): o is WhiteboardImage => o.type === "image"),
    tables: selection.filter((o): o is WhiteboardTable => o.type === "table"),
    topics: selection.filter((o): o is WhiteboardMindMapNode => o.type === "mindMapNode"),
  };
}

/** Every section's props: the grouped selection and the patch call. */
export interface SectionProps {
  sel: SelectionGroups;
  onPatch: PatchStyles;
}

/** Apply the same patch to every object in `targets`, as one undo step. */
export function patchAll(
  onPatch: PatchStyles,
  targets: readonly { id: string }[],
  patch: Partial<WhiteboardObject>
): void {
  if (targets.length === 0) return;
  onPatch(targets.map((o) => ({ id: o.id, patch })));
}

/** Compact swatch row reused for fill / stroke / text-color pickers.
 *
 * Sleek redesign: dropped the inline "FILL"/"STROKE"/"TEXT" labels —
 * they were taking horizontal space and the colour clusters speak for
 * themselves with tooltip-aware swatches. The aria-label on the wrapper
 * still announces the role for screen readers, and each swatch's
 * label names its colour ("Fill Amber"). In the phone's Style sheet the
 * row wraps, under its section's heading. */
export function PaletteRow({
  label,
  colors,
  current = null,
  ink = false,
  onPick,
}: {
  label: string;
  colors: readonly string[];
  /** Colours for what's written straight on the paper: each shows as this board draws it. */
  ink?: boolean;
  /** The colour every target has now ("transparent" for none), or null. */
  current?: string | null;
  onPick: (c: string) => void;
}) {
  const paper = useBoardPaper();
  return (
    <SwatchGroup label={label}>
      {(ink ? inksOn(paper, colors) : colors.map(asItIs)).map(({ color, shown, name }) => (
        <Swatch
          key={color}
          label={`${label} ${name}`}
          title={`${label}: ${name}`}
          color={shown}
          pressed={current !== null && current.toLowerCase() === color.toLowerCase()}
          onClick={() => onPick(color)}
        />
      ))}
    </SwatchGroup>
  );
}

/** A colour to pick: what's saved, how it shows, and its name. */
export interface PaletteInk {
  color: string;
  shown: string;
  name: string;
}

const asItIs = (color: string): PaletteInk => ({ color, shown: color, name: colorName(color) });

/**
 * A palette as ink on this person's paper (lib/whiteboard/paper-ink). On a
 * light board the light grey is the black, so the black that would vanish on
 * everyone else's dark board isn't offered beside it.
 */
export function inksOn(paper: BoardPaper, colors: readonly string[]): PaletteInk[] {
  if (paper === "dark") return colors.map(asItIs);
  return colors
    .filter((c) => c !== "#0b0f17")
    .map((color) => ({
      color,
      shown: inkOnLight(color),
      name: color === "#e5e7eb" ? "Black" : colorName(color),
    }));
}

/**
 * A named row of swatches: one line in the bar's strip, wrapping in the
 * sheet and in a bar's popover. A popover is at most 20rem wide, and on a
 * touch screen with the bar (a tablet) seven 44 px swatches are wider
 * than that, so a row that didn't wrap would scroll sideways in it.
 */
export function SwatchGroup({ label, children }: { label: string; children: ReactNode }) {
  const sheet = useBarLayout() === "sheet";
  const wrap = useInBarPopover() || sheet;
  return (
    <div
      className={cn(
        "flex items-center",
        wrap ? "flex-wrap" : "shrink-0",
        sheet ? "gap-1" : "gap-0.5"
      )}
      role="group"
      aria-label={label}
      title={sheet ? undefined : label}
    >
      {children}
    </div>
  );
}

/** The checkerboard that stands for "no colour". */
const NO_COLOR_BG = "repeating-conic-gradient(#374151 0% 25%, transparent 0% 50%) 50% / 6px 6px";

/**
 * One colour swatch. The visible dot is 14 px with a mouse (full
 * circles, a hover ring instead of scale so neighbours don't jitter);
 * on touch the button grows to a 44 px target around a 20 px dot, so a
 * fingertip doesn't land on the next colour 2 px away. The bar scrolls
 * sideways, so it can take the extra width. In the phone's Style sheet
 * every swatch is 44 px around a 24 px dot, whatever the pointer. The
 * picked one (aria-pressed) carries a check mark as well as a ring: the
 * ring is a shadow, which high contrast mode drops, and the mark is drawn
 * in the text colour, which it keeps.
 */
export function Swatch({
  label,
  title,
  color,
  pressed = false,
  onClick,
}: {
  label: string;
  title: string;
  /** A CSS colour, or "transparent" for none. */
  color: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  const sheet = useBarLayout() === "sheet";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      // Named group: a plain `group` would also light up from any
      // ancestor `.group` being hovered.
      className={cn(
        "group/swatch flex shrink-0 items-center justify-center rounded-full",
        sheet ? "h-11 w-11" : "pointer-coarse:h-11 pointer-coarse:w-11"
      )}
    >
      <span
        aria-hidden="true"
        data-swatch-dot=""
        className={cn(
          "flex items-center justify-center rounded-full border border-black/20 transition-shadow group-hover/swatch:ring-2 group-hover/swatch:ring-accent/50",
          sheet ? "h-6 w-6" : "w-3.5 h-3.5 pointer-coarse:w-5 pointer-coarse:h-5",
          pressed && "ring-2 ring-accent group-hover/swatch:ring-accent"
        )}
        style={{ background: color === "transparent" ? NO_COLOR_BG : color }}
      >
        {pressed && (
          <Check
            data-swatch-check=""
            className={cn(
              sheet ? "h-4 w-4" : "h-2.5 w-2.5 pointer-coarse:h-3.5 pointer-coarse:w-3.5",
              onColor(color)
            )}
            strokeWidth={3.5}
          />
        )}
      </span>
    </button>
  );
}
