import { SHAPE_KINDS, type ShapeKindId } from "@/lib/whiteboard/shape-kinds";
import { shapeInk, type ShapeInk } from "../lib/object-ink";

/** The icon's box for a `kind`: wide for a wide shape, square for the rest. */
const WIDE: ReadonlySet<ShapeKindId> = new Set<ShapeKindId>([
  "rect",
  "rounded",
  "pill",
  "callout",
  "document",
  "data",
]);

/** The pen's weight in the icon's 24 units, as in the rail's marks (tool-marks). */
const PEN = 1.6;

/** Each kind gone over with the board's own pen (lib/object-ink), once. */
const INK = Object.fromEntries(
  SHAPE_KINDS.map(({ id }) => {
    const h = id === "pill" ? 10 : WIDE.has(id) ? 15 : 18;
    return [id, shapeInk(id, { x: 2.4, y: (24 - h) / 2, w: 19.2, h }, { width: PEN, id })];
  })
) as Record<ShapeKindId, ShapeInk>;

/** A shape as an icon, drawn as the board draws it and painted as the rail's shapes are. */
export function ShapeIcon({ kind, className }: { kind: ShapeKindId; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={PEN}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path className="ink-paint ink-fill-accent2" d={INK[kind].area} stroke="none" />
      <path d={INK[kind].line} />
    </svg>
  );
}
