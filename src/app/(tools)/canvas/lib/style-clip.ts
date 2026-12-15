import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Copy style / Paste style (Cmd+Alt+C / Cmd+Alt+V, the object menu): one
 * object's look, put on others as one undo step. Within a kind every
 * style field goes across (a sticky's colour, text colour, size and font;
 * a shape's fill, outline and text colour). Across kinds only what means
 * the same on both: a stroke's colour, width and dash, and a text's size
 * and font. A sticky's colour is its paper, a text's is its ink, so one
 * never lands on the other. A highlight's see-through ink (`opacity`) is a
 * pen stroke's style too, so a pen stroke and a highlight trade looks
 * whole; a line or an arrow never takes it.
 */

/**
 * What Copy style says in the board's status slot (lib/board-note), its
 * words as the toast had them. A note on the board is the inline
 * confirmation a copy's echo belongs in (test/notify/toast-inventory).
 */
export const STYLE_COPIED_NOTE = "Style copied";

type ObjectType = WhiteboardObject["type"];

/** What each kind's style is made of. */
const STYLE_FIELDS: Partial<Record<ObjectType, readonly string[]>> = {
  sticky: ["color", "textColor", "fontSize", "fontFamily"],
  rect: ["fill", "stroke", "strokeWidth", "dashed", "contentColor"],
  ellipse: ["fill", "stroke", "strokeWidth", "dashed", "contentColor"],
  diamond: ["fill", "stroke", "strokeWidth", "dashed", "contentColor"],
  triangle: ["fill", "stroke", "strokeWidth", "dashed", "contentColor"],
  text: ["color", "fontSize", "fontFamily", "fontWeight", "align"],
  line: ["stroke", "strokeWidth", "dashed"],
  arrow: ["stroke", "strokeWidth", "dashed"],
  connector: ["stroke", "strokeWidth", "dashed", "routing", "arrowStart", "arrowEnd"],
  freehand: ["stroke", "strokeWidth", "opacity"],
  frame: ["fill"],
  card: ["color"],
};

/** Kinds that share every field they both have. */
const FAMILY: Partial<Record<ObjectType, string>> = {
  rect: "shape",
  ellipse: "shape",
  diamond: "shape",
  triangle: "shape",
  line: "line",
  arrow: "line",
  connector: "line",
};

/** Fields that mean the same whatever kind has them. */
const SHARED_FIELDS = new Set(["stroke", "strokeWidth", "dashed", "fontSize", "fontFamily"]);

/** A copied style: whose it was, and its fields (undefined kept: "Auto", "no fill"). */
export interface StyleClip {
  type: ObjectType;
  style: Record<string, unknown>;
}

const familyOf = (t: ObjectType) => FAMILY[t] ?? t;

/** `o`'s style, or null for a kind with none (an image, a timer). */
export function styleOf(o: WhiteboardObject): StyleClip | null {
  const fields = STYLE_FIELDS[o.type];
  if (!fields) return null;
  const src = o as unknown as Record<string, unknown>;
  const style: Record<string, unknown> = {};
  for (const f of fields) style[f] = src[f];
  return { type: o.type, style };
}

/**
 * The patch that gives `target` the copied style: the fields it takes
 * that it doesn't already have. Null when nothing would change.
 */
export function stylePatchFor(
  target: WhiteboardObject,
  clip: StyleClip
): Partial<WhiteboardObject> | null {
  const fields = STYLE_FIELDS[target.type];
  if (!fields) return null;
  const sameFamily = familyOf(target.type) === familyOf(clip.type);
  const now = target as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const f of fields) {
    if (!Object.prototype.hasOwnProperty.call(clip.style, f)) continue;
    const value = clip.style[f];
    if (!sameFamily) {
      if (!SHARED_FIELDS.has(f)) continue;
      // Unset means another kind's default (a sticky's Auto size, a
      // shape's grey outline), and no outline is a shape's own: a line
      // or a pen stroke with none would vanish.
      if (value === undefined || (f === "stroke" && value === "transparent")) continue;
    }
    if (now[f] !== value) patch[f] = value;
  }
  return Object.keys(patch).length > 0 ? (patch as Partial<WhiteboardObject>) : null;
}
