import { shapePath, type ShapeKindId } from "@/lib/whiteboard/shape-kinds";

/** The icon's box for a `kind`: wide for a wide shape, square for the rest. */
const WIDE: ReadonlySet<ShapeKindId> = new Set<ShapeKindId>([
  "rect",
  "rounded",
  "pill",
  "callout",
  "document",
  "data",
]);

/** A shape's outline as an icon, from the same path the board draws (lib/whiteboard/shape-kinds). */
export function ShapeIcon({ kind, className }: { kind: ShapeKindId; className?: string }) {
  const h = kind === "pill" ? 10 : WIDE.has(kind) ? 15 : 18;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={shapePath(kind, 3, (24 - h) / 2, 18, h)} />
    </svg>
  );
}
