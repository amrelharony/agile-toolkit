import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { MAX_COLOR_LEN, SAFE_CSS_COLOR_RE } from "@/lib/whiteboard/object-validator";
import { STICKY_SHAPES, TEXT_DEFAULT_FONT_SIZE, type StickyShape } from "../constants";

/**
 * The style each creating tool gives what it makes: the last one picked
 * wins. A style picked on the property bar (or the phone's Style sheet)
 * for a selection of one kind becomes that kind's default for the next
 * object (useStylePatch), and the Sticky's colour flyout and peek set
 * the sticky's directly. The canvas store keeps them (`toolStyles`),
 * persisted and synced across devices; lib/create-object reads them.
 *
 * What each kind remembers:
 *   sticky → colour, size (none = Auto), font, and its box (`shape`)
 *   shape  → fill (null = none), stroke, stroke width, dashed
 *   text   → colour, size
 *   line   → stroke, stroke width, dashed (lines and arrows)
 *   pen    → colour, width
 *   highlighter → colour, width (a see-through pen stroke: isHighlighterStroke)
 * Connectors, frames, cards and the widgets keep their own defaults.
 */
export type StyleKind = "sticky" | "shape" | "text" | "line" | "pen" | "highlighter";

export interface StickyStyle {
  color: string;
  /** Unset: Auto, the size the note's box gives (lib/sticky-font). */
  fontSize?: number;
  /** Unset: the default sans. */
  fontFamily?: string;
  /** A click's box (STICKY_SHAPES). Unset: the standard one. */
  shape?: Exclude<StickyShape, "standard">;
}

/** The box a click (or a pasted line) gives a sticky in `style`. */
export function stickySize(style: Pick<StickyStyle, "shape"> | undefined): {
  w: number;
  h: number;
} {
  return STICKY_SHAPES[style?.shape ?? "standard"];
}

export interface ShapeStyle {
  /** null: no fill. */
  fill: string | null;
  stroke: string;
  strokeWidth: number;
  dashed: boolean;
}

export interface TextStyle {
  color: string;
  fontSize: number;
  /** Unset: regular. */
  fontWeight?: number;
}

export interface LineStyle {
  stroke: string;
  strokeWidth: number;
  dashed: boolean;
}

export interface PenStyle {
  color: string;
  width: number;
}

/** The Highlighter's: a pen stroke drawn see-through (HIGHLIGHTER_OPACITY). */
export type HighlighterStyle = PenStyle;

export interface ToolStyles {
  sticky: StickyStyle;
  shape: ShapeStyle;
  text: TextStyle;
  line: LineStyle;
  pen: PenStyle;
  highlighter: HighlighterStyle;
}

/** A sticky's colour before one is picked: the palette's first pastel, Yellow. */
export const DEFAULT_STICKY_COLOR = "#fde68a";
/** The Pen's colour and width before one is picked (a light grey, 3 px). */
export const PEN_DEFAULTS = { color: "#e5e7eb", width: 3 } as const;
/**
 * The Highlighter's before one is picked: a marker yellow, 20 px (its
 * widths are 12, 20 and 32), drawn at HIGHLIGHTER_OPACITY.
 */
export const HIGHLIGHTER_DEFAULTS = { color: "#facc15", width: 20 } as const;
/** How opaque a highlighter stroke's ink is: text under it shows through. */
export const HIGHLIGHTER_OPACITY = 0.35;

/** A Highlighter's stroke: a pen stroke drawn see-through. */
export function isHighlighterStroke(o: { type: string; opacity?: unknown }): boolean {
  return o.type === "freehand" && typeof o.opacity === "number" && o.opacity < 1;
}

/**
 * Each kind's style before anything is picked: what the tools always made.
 * A shape's soft 12% fill gives it presence on the dark board without
 * competing with stickies.
 */
export const DEFAULT_TOOL_STYLES: ToolStyles = {
  sticky: { color: DEFAULT_STICKY_COLOR },
  shape: { fill: "rgba(148, 163, 184, 0.12)", stroke: "#94a3b8", strokeWidth: 1.5, dashed: false },
  text: { color: "#e5e7eb", fontSize: TEXT_DEFAULT_FONT_SIZE },
  line: { stroke: "#94a3b8", strokeWidth: 2, dashed: false },
  pen: { color: PEN_DEFAULTS.color, width: PEN_DEFAULTS.width },
  highlighter: { color: HIGHLIGHTER_DEFAULTS.color, width: HIGHLIGHTER_DEFAULTS.width },
};

/** Which kind's style an object's is, or null for one whose style isn't remembered. */
export function styleKindOf(
  o: Pick<WhiteboardObject, "type"> & { opacity?: unknown }
): StyleKind | null {
  switch (o.type) {
    case "sticky":
      return "sticky";
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle":
      return "shape";
    case "text":
      return "text";
    case "line":
    case "arrow":
      return "line";
    case "freehand":
      return isHighlighterStroke(o) ? "highlighter" : "pen";
    default:
      return null;
  }
}

/**
 * The style a patch to an object of `kind` sets, in the kind's own terms
 * (a pen stroke's `stroke` is the Pen's colour), or null when it sets
 * none (tags, text, a timer's preset). A key the patch carries as
 * undefined is kept: a sticky's Auto size, a shape's None fill.
 */
export function styleFromPatch<K extends StyleKind>(
  kind: K,
  patch: Partial<WhiteboardObject>
): Partial<ToolStyles[K]> | null {
  const p = patch as Record<string, unknown>;
  const has = (key: string) => Object.prototype.hasOwnProperty.call(p, key);
  const out: Record<string, unknown> = {};
  switch (kind) {
    case "sticky":
      if (has("color")) out.color = p.color;
      if (has("fontSize")) out.fontSize = p.fontSize;
      if (has("fontFamily")) out.fontFamily = p.fontFamily;
      break;
    case "shape":
      if (has("fill")) out.fill = p.fill ?? null;
      if (has("stroke")) out.stroke = p.stroke;
      if (has("strokeWidth")) out.strokeWidth = p.strokeWidth;
      if (has("dashed")) out.dashed = p.dashed;
      break;
    case "text":
      if (has("color")) out.color = p.color;
      if (has("fontSize")) out.fontSize = p.fontSize;
      if (has("fontWeight")) out.fontWeight = p.fontWeight;
      break;
    case "line":
      if (has("stroke")) out.stroke = p.stroke;
      if (has("strokeWidth")) out.strokeWidth = p.strokeWidth;
      if (has("dashed")) out.dashed = p.dashed;
      break;
    case "pen":
    case "highlighter":
      if (has("stroke")) out.color = p.stroke;
      if (has("strokeWidth")) out.width = p.strokeWidth;
      break;
  }
  return Object.keys(out).length > 0 ? (out as Partial<ToolStyles[K]>) : null;
}

/**
 * What a style edit teaches the tools: one kind and its new style, when
 * every selected object is of one kind and the patches agree on a value
 * (a size stepped per object, or a dashed toggled per object, doesn't
 * count). Null when there's nothing to remember: a mixed selection, an
 * edit that isn't a style (tags, a widget's preset).
 */
export function rememberedStyle(
  selection: readonly WhiteboardObject[],
  updates: readonly { id: string; patch: Partial<WhiteboardObject> }[]
): { kind: StyleKind; style: Record<string, unknown> } | null {
  if (selection.length === 0 || updates.length === 0) return null;
  const kind = styleKindOf(selection[0]);
  if (!kind || selection.some((o) => styleKindOf(o) !== kind)) return null;
  const ids = new Set(selection.map((o) => o.id));
  let agreed: Record<string, unknown> | null = null;
  const differ: string[] = [];
  for (const { id, patch } of updates) {
    if (!ids.has(id)) return null;
    const style = (styleFromPatch(kind, patch) ?? {}) as Record<string, unknown>;
    if (agreed === null) {
      agreed = { ...style };
      continue;
    }
    for (const key of Object.keys({ ...agreed, ...style })) {
      if (agreed[key] !== style[key]) differ.push(key);
    }
  }
  if (!agreed) return null;
  for (const key of differ) delete agreed[key];
  return Object.keys(agreed).length > 0 ? { kind, style: agreed } : null;
}

// ─── Reading a saved or synced copy ───────────────────────────────────
// What's persisted or synced in from another device goes into new
// objects, which every peer validates; an object with a colour the
// validator refuses would fail the whole patch it rides in. So only
// values the validator would take come through, field by field.

const isColor = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length > 0 &&
  v.length <= MAX_COLOR_LEN &&
  SAFE_CSS_COLOR_RE.test(v.trim());
const isWidth = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 1000;
const isFontFamily = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= 200 && /^[a-zA-Z0-9 ,\-_"']+$/.test(v);

/** `patch` merged over `cur`, keeping only the values a peer would accept. */
export function mergeStyle<K extends StyleKind>(
  kind: K,
  cur: ToolStyles[K],
  patch: unknown
): ToolStyles[K] {
  if (!patch || typeof patch !== "object") return cur;
  const p = patch as Record<string, unknown>;
  const has = (key: string) => Object.prototype.hasOwnProperty.call(p, key);
  switch (kind) {
    case "sticky": {
      const s = { ...(cur as StickyStyle) };
      if (isColor(p.color)) s.color = p.color;
      if (has("fontSize")) {
        if (p.fontSize === undefined || p.fontSize === null) delete s.fontSize;
        else if (isWidth(p.fontSize)) s.fontSize = p.fontSize;
      }
      if (has("fontFamily")) {
        if (p.fontFamily === undefined || p.fontFamily === null || p.fontFamily === "") {
          delete s.fontFamily;
        } else if (isFontFamily(p.fontFamily)) s.fontFamily = p.fontFamily;
      }
      if (has("shape")) {
        if (p.shape === "square" || p.shape === "wide") s.shape = p.shape;
        else delete s.shape;
      }
      return s as ToolStyles[K];
    }
    case "shape": {
      const s = { ...(cur as ShapeStyle) };
      if (has("fill")) {
        if (p.fill === null || p.fill === undefined) s.fill = null;
        else if (isColor(p.fill)) s.fill = p.fill;
      }
      if (isColor(p.stroke)) s.stroke = p.stroke;
      if (isWidth(p.strokeWidth)) s.strokeWidth = p.strokeWidth;
      if (typeof p.dashed === "boolean") s.dashed = p.dashed;
      return s as ToolStyles[K];
    }
    case "text": {
      const s = { ...(cur as TextStyle) };
      if (isColor(p.color)) s.color = p.color;
      if (isWidth(p.fontSize)) s.fontSize = p.fontSize;
      if (isWidth(p.fontWeight)) s.fontWeight = p.fontWeight;
      return s as ToolStyles[K];
    }
    case "line": {
      const s = { ...(cur as LineStyle) };
      if (isColor(p.stroke)) s.stroke = p.stroke;
      if (isWidth(p.strokeWidth)) s.strokeWidth = p.strokeWidth;
      if (typeof p.dashed === "boolean") s.dashed = p.dashed;
      return s as ToolStyles[K];
    }
    case "pen":
    case "highlighter": {
      const s = { ...(cur as PenStyle) };
      if (isColor(p.color)) s.color = p.color;
      if (isWidth(p.width)) s.width = p.width;
      return s as ToolStyles[K];
    }
  }
  return cur;
}

const KINDS: readonly StyleKind[] = ["sticky", "shape", "text", "line", "pen", "highlighter"];

/**
 * The styles in a saved or synced copy, over `base`. `raw` is the copy's
 * `toolStyles`; `legacy` its older single fields (`stickyColor`,
 * `penColor`, `penWidth`), which are all a copy saved before these styles
 * has, and which a newer copy still writes beside them. Where both are
 * there they agree (one client wrote both), so the styles are read last.
 */
export function readToolStyles(
  raw: unknown,
  legacy: { stickyColor?: unknown; penColor?: unknown; penWidth?: unknown },
  base: ToolStyles = DEFAULT_TOOL_STYLES
): ToolStyles {
  const out: ToolStyles = {
    ...base,
    sticky: mergeStyle("sticky", base.sticky, { color: legacy.stickyColor }),
    pen: mergeStyle("pen", base.pen, { color: legacy.penColor, width: legacy.penWidth }),
  };
  if (raw && typeof raw === "object") {
    const r = raw as Record<string, unknown>;
    for (const kind of KINDS) {
      let saved = r[kind];
      // A whole saved style: a sticky's size, font or box left out of it
      // (JSON drops an unset one) is Auto, or the default, not "as before".
      if (kind === "sticky" && saved && typeof saved === "object") {
        saved = { fontSize: undefined, fontFamily: undefined, shape: undefined, ...saved };
      }
      (out as unknown as Record<StyleKind, unknown>)[kind] = mergeStyle(kind, out[kind], saved);
    }
  }
  return out;
}
