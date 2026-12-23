import type { LucideIcon } from "lucide-react";
import {
  SHAPE_KINDS,
  isShapeVariant,
  shapeKindDef,
  type ShapeVariant,
} from "@/lib/whiteboard/shape-kinds";
import { DIAGRAM_SHAPE_KINDS } from "../components/objects/diagram-shape";

/**
 * What "More shapes" offers: the plain shapes with no tool of their own
 * (a star, a speech bubble, the flowchart ones), then the diagram shapes
 * with an icon (Database, Server…). Each is one pick of the More shapes
 * tool, kept as `pickedDiagramShape`: a diagram shape's kind, or a plain
 * shape's with PLAIN_PICK in front.
 */
const PLAIN_PICK = "shape:";

export const shapePick = (kind: ShapeVariant): string => `${PLAIN_PICK}${kind}`;

/** The plain shape a pick places, or null for a diagram shape's. */
export function plainShapeOf(pick: string | undefined): ShapeVariant | null {
  if (!pick?.startsWith(PLAIN_PICK)) return null;
  const kind = pick.slice(PLAIN_PICK.length);
  return isShapeVariant(kind) ? kind : null;
}

export interface MoreShape {
  /** The value the store keeps (`pickedDiagramShape`). */
  pick: string;
  label: string;
  /** A plain shape, drawn as its own outline (ShapeIcon). */
  kind?: ShapeVariant;
  /** A diagram shape's icon and its colour. */
  icon?: LucideIcon;
  tint?: string;
}

export interface MoreShapeGroup {
  id: "shapes" | "diagram";
  label: string;
  items: readonly MoreShape[];
}

/** Other words people look for a shape by. */
const ALSO: Readonly<Record<string, string>> = {
  [shapePick("rounded")]: "round corners box",
  [shapePick("hexagon")]: "preparation six",
  [shapePick("star")]: "favourite favorite rating",
  [shapePick("callout")]: "callout comment quote chat",
  [shapePick("pill")]: "terminator pill capsule oval flowchart",
  [shapePick("document")]: "page paper file report flowchart",
  [shapePick("data")]: "parallelogram input output flowchart",
  database: "sql storage data store",
  server: "host backend machine",
  cloud: "aws azure gcp internet",
  user: "person actor customer",
  process: "step action gear",
  decision: "if branch yes no question",
  queue: "list message bus",
  api: "endpoint web globe service",
  client: "browser desktop computer screen",
  mobile: "phone app device",
  container: "docker box",
  auth: "login security password lock",
  workflow: "flow steps",
  gateway: "merge router",
  cache: "redis memory layers",
  notification: "email mail message alert",
};

export const MORE_SHAPES: readonly MoreShapeGroup[] = [
  {
    id: "shapes",
    label: "Shapes",
    items: SHAPE_KINDS.flatMap(({ id, label }) =>
      isShapeVariant(id) ? [{ pick: shapePick(id), label, kind: id }] : []
    ),
  },
  {
    id: "diagram",
    label: "Diagram",
    items: Object.entries(DIAGRAM_SHAPE_KINDS).map(([kind, def]) => ({
      pick: kind,
      label: def.label,
      icon: def.icon,
      tint: def.tint,
    })),
  },
];

/** The groups with only what `query` finds: every word of it, in a name or its other words. */
export function findShapes(query: string): MoreShapeGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return MORE_SHAPES.map((g) => ({
    ...g,
    items: g.items.filter((s) => {
      const text = `${s.label} ${ALSO[s.pick] ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    }),
  })).filter((g) => g.items.length > 0);
}

/** A clicked `kind`'s size, the plain shapes' own (`fallback`) when it has none. */
export function shapeSize(
  kind: Parameters<typeof shapeKindDef>[0],
  fallback: { w: number; h: number }
): { w: number; h: number } {
  return shapeKindDef(kind).size ?? fallback;
}
