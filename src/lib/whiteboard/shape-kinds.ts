import type { WhiteboardShape } from "@/lib/stores/workspace-types";

/**
 * The shapes a shape object can be. Four are types of their own, as they
 * always were; the rest are rectangles that carry a `variant`. A teammate
 * on a version from before them, whose validator refuses a type it doesn't
 * know, then sees a rectangle with the same words, colours and place,
 * rather than nothing.
 */
export type ShapeVariant =
  | "rounded"
  | "pill"
  | "hexagon"
  | "star"
  | "callout"
  | "document"
  | "data";

export type ShapeKindId = WhiteboardShape["type"] | ShapeVariant;

export interface ShapeKindDef {
  id: ShapeKindId;
  label: string;
  /** A new one's size when it's clicked, not dragged; the shapes' own when left out. */
  size?: { w: number; h: number };
}

/** Every shape, in the order the pickers show them. */
export const SHAPE_KINDS: readonly ShapeKindDef[] = [
  { id: "rect", label: "Rectangle" },
  { id: "rounded", label: "Rounded rectangle" },
  { id: "ellipse", label: "Ellipse" },
  { id: "diamond", label: "Diamond" },
  { id: "triangle", label: "Triangle" },
  { id: "hexagon", label: "Hexagon", size: { w: 140, h: 120 } },
  { id: "star", label: "Star", size: { w: 140, h: 134 } },
  { id: "callout", label: "Speech bubble", size: { w: 180, h: 120 } },
  { id: "pill", label: "Start or end", size: { w: 160, h: 64 } },
  { id: "document", label: "Document", size: { w: 160, h: 110 } },
  { id: "data", label: "Data", size: { w: 170, h: 90 } },
];

const VARIANTS: ReadonlySet<string> = new Set<ShapeVariant>([
  "rounded",
  "pill",
  "hexagon",
  "star",
  "callout",
  "document",
  "data",
]);

export function isShapeVariant(v: unknown): v is ShapeVariant {
  return typeof v === "string" && VARIANTS.has(v);
}

const SHAPE_TYPES: ReadonlySet<string> = new Set<WhiteboardShape["type"]>([
  "rect",
  "ellipse",
  "diamond",
  "triangle",
]);

/** Whether `o` is a shape (a type of its own or a rectangle's variant). */
export function isShapeObject<T extends { type: string }>(
  o: T | null | undefined
): o is Extract<T, WhiteboardShape> {
  return !!o && SHAPE_TYPES.has(o.type);
}

/** Which shape `o` is drawn as. One from a newer version it doesn't know is its rectangle. */
export function shapeKindOf(o: Pick<WhiteboardShape, "type" | "variant">): ShapeKindId {
  return o.type === "rect" && isShapeVariant(o.variant) ? o.variant : o.type;
}

export function shapeKindDef(id: ShapeKindId): ShapeKindDef {
  return SHAPE_KINDS.find((k) => k.id === id) ?? SHAPE_KINDS[0];
}

/** What makes a shape a `kind`: its type, and its variant (none for a type of its own). */
export function shapeKindFields(kind: ShapeKindId): Pick<WhiteboardShape, "type" | "variant"> {
  return isShapeVariant(kind)
    ? { type: "rect", variant: kind }
    : { type: kind, variant: undefined };
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const poly = (pts: readonly (readonly [number, number])[]) =>
  `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;

/** A five-pointed star's corners, scaled to fill a box of 1 by 1. */
const STAR: readonly (readonly [number, number])[] = (() => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? 1 : 0.45;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  });
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  return pts.map(([x, y]) => [(x - x0) / w, (y - y0) / h] as const);
})();

/** How deep a speech bubble's tail, a document's wave and a slant go into a `w` by `h` box. */
const tailOf = (h: number) => Math.min(h * 0.22, 40);
const waveOf = (h: number) => Math.min(h * 0.14, 28);
const slantOf = (w: number, h: number) => Math.min(w * 0.2, h * 0.4);
const notchOf = (w: number, h: number) => Math.min(w * 0.25, h * 0.5);

/** A rectangle with corners of `r`, clockwise from the top left. */
function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const c = Math.max(0, Math.min(r, w / 2, h / 2));
  const arc = (px: number, py: number) => `A${n(c)} ${n(c)} 0 0 1 ${n(px)} ${n(py)}`;
  return (
    `M${n(x + c)} ${n(y)}H${n(x + w - c)}${arc(x + w, y + c)}V${n(y + h - c)}` +
    `${arc(x + w - c, y + h)}H${n(x + c)}${arc(x, y + h - c)}V${n(y + c)}${arc(x + c, y)}Z`
  );
}

/**
 * The outline of a `kind`, `w` by `h` with its top left at (`x`, `y`), as
 * an SVG path. One path for the board, its exports, the thumbnails and the
 * pickers' icons, so they can't differ.
 */
export function shapePath(kind: ShapeKindId, x: number, y: number, w: number, h: number): string {
  const W = Math.max(0, w);
  const H = Math.max(0, h);
  const at = (px: number, py: number) => [x + px, y + py] as const;
  switch (kind) {
    case "rect":
      return roundRect(x, y, W, H, 0);
    case "rounded":
      return roundRect(x, y, W, H, Math.min(Math.min(W, H) * 0.25, 28));
    case "pill":
      return roundRect(x, y, W, H, Math.min(W, H) / 2);
    case "ellipse": {
      const [rx, ry] = [n(W / 2), n(H / 2)];
      return `M${n(x)} ${n(y + H / 2)}A${rx} ${ry} 0 1 1 ${n(x + W)} ${n(y + H / 2)}A${rx} ${ry} 0 1 1 ${n(x)} ${n(y + H / 2)}Z`;
    }
    case "diamond":
      return poly([at(W / 2, 0), at(W, H / 2), at(W / 2, H), at(0, H / 2)]);
    case "triangle":
      return poly([at(W / 2, 0), at(W, H), at(0, H)]);
    case "hexagon": {
      const c = notchOf(W, H);
      return poly([at(c, 0), at(W - c, 0), at(W, H / 2), at(W - c, H), at(c, H), at(0, H / 2)]);
    }
    case "star":
      return poly(STAR.map(([px, py]) => at(px * W, py * H)));
    case "data": {
      const s = slantOf(W, H);
      return poly([at(s, 0), at(W, 0), at(W - s, H), at(0, H)]);
    }
    case "document": {
      const a = waveOf(H);
      const base = y + H - a;
      return (
        `M${n(x)} ${n(y)}H${n(x + W)}V${n(base)}` +
        `Q${n(x + W * 0.75)} ${n(base - a)} ${n(x + W / 2)} ${n(base)}` +
        `Q${n(x + W * 0.25)} ${n(base + a * 2)} ${n(x)} ${n(base)}Z`
      );
    }
    case "callout": {
      const t = tailOf(H);
      const b = y + H - t;
      const c = Math.max(0, Math.min(12, W / 2, (H - t) / 2));
      const arc = (px: number, py: number) => `A${n(c)} ${n(c)} 0 0 1 ${n(px)} ${n(py)}`;
      const tx = Math.min(W * 0.2, 36) + c;
      return (
        `M${n(x + c)} ${n(y)}H${n(x + W - c)}${arc(x + W, y + c)}V${n(b - c)}${arc(x + W - c, b)}` +
        `H${n(x + Math.min(tx + t * 0.9, W - c))}L${n(x + tx - t * 0.3)} ${n(y + H)}L${n(x + tx)} ${n(b)}` +
        `H${n(x + c)}${arc(x, b - c)}V${n(y + c)}${arc(x + c, y)}Z`
      );
    }
  }
}

/**
 * How far in from each side of its box a `kind`'s words go, so they stay
 * inside the outline. The four plain types keep the whole box, as ever.
 */
export function shapeTextInset(
  kind: ShapeKindId,
  w: number,
  h: number
): { top: number; right: number; bottom: number; left: number } {
  const all = (top: number, right: number, bottom: number, left: number) => ({
    top: Math.round(top),
    right: Math.round(right),
    bottom: Math.round(bottom),
    left: Math.round(left),
  });
  switch (kind) {
    case "star":
      return all(h * 0.34, w * 0.24, h * 0.24, w * 0.24);
    case "callout":
      return all(0, 0, tailOf(h), 0);
    case "document":
      return all(0, 0, waveOf(h) * 1.5, 0);
    case "data":
      return all(0, slantOf(w, h) * 0.75, 0, slantOf(w, h) * 0.75);
    case "hexagon":
      return all(0, notchOf(w, h) * 0.5, 0, notchOf(w, h) * 0.5);
    case "pill":
      return all(0, Math.min(w, h) * 0.2, 0, Math.min(w, h) * 0.2);
    default:
      return all(0, 0, 0, 0);
  }
}

/**
 * A shape's text size, px, by its smaller side. Floor 16 (matches sticky
 * body text, the smallest legible content) and ceiling 64 (matches sticky:
 * a huge shape gets poster-sized text, not chrome-sized). Divisor 7 keeps
 * the ramp the same shape as sticky:
 *     80×60 thumbnail → 16 px floor
 *     160×120 default → 17 px
 *     400×300         → 42 px
 *     600×500+        → 64 px ceiling
 */
export function shapeFontSize(w: number, h: number): number {
  return Math.max(16, Math.min(64, Math.floor(Math.min(w, h) / 7)));
}

/** The least an object's `opacity` can be: any less and it couldn't be found again. */
export const MIN_OPACITY = 0.1;

/** `o`'s opacity as drawn: its own, or 1 for none (or for one out of range). */
export function opacityOf(o: { opacity?: number }): number {
  const v = o.opacity;
  return typeof v === "number" && v >= MIN_OPACITY && v < 1 ? v : 1;
}
