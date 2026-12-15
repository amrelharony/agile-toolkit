/**
 * Built-in board templates: what each one is (its gallery entry and its
 * category) and how it is built.
 *
 * `build(ctx)` lays a template out from near the origin and makes every
 * object with the canvas's one creation path (lib/create-object), so each
 * is a new object the board and every peer take: version 1, a fresh id,
 * stamped with whoever applies it, and only the object types every client
 * knows (an older client's validator refuses a whole patch over one type
 * it doesn't). The gallery then moves the lot beside what the board
 * already has (placeTemplate) and fits the view to it.
 *
 * The classic templates are here. The retro and planning pack, and the
 * gallery's full list in category order, are in ./template-pack.
 */

import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject, WhiteboardText } from "@/lib/stores/workspace-types";
import {
  makeCard,
  makeFrame,
  makeShape,
  makeSticky,
  makeTable,
  makeText,
  makeTimer,
  makeVote,
  type CreateContext,
} from "@/app/(tools)/canvas/lib/create-object";
import { translateFlatPoints } from "./freehand";
import type { ObjectAuthor } from "./object-author";

/** The six sticky pastels (the property bar's STICKY_COLORS, in another order). */
export const STICKY_PALETTE = [
  "#fde68a", // yellow
  "#bef264", // lime
  "#a5f3fc", // aqua
  "#fbcfe8", // pink
  "#c4b5fd", // lavender
  "#fca5a5", // coral
] as const;

/** A heading's ink, and a prompt's quieter one, on the dark board. */
export const TEMPLATE_INK = "#e5e7eb";
export const TEMPLATE_MUTED_INK = "#94a3b8";

/** The gallery's categories, in its order. */
export type TemplateCategory = "retro" | "planning" | "refinement" | "discovery" | "diagrams";

export const TEMPLATE_CATEGORIES: readonly { id: TemplateCategory; label: string }[] = [
  { id: "retro", label: "Retro" },
  { id: "planning", label: "Planning" },
  { id: "refinement", label: "Refinement" },
  { id: "discovery", label: "Discovery" },
  { id: "diagrams", label: "Diagrams" },
];

const CATEGORY_IDS = new Set<string>(TEMPLATE_CATEGORIES.map((c) => c.id));

/**
 * Where the gallery files a saved template, from the category it was saved
 * under: one of the gallery's own, or the two the save form used to offer
 * (Strategy and Brainstorm, now both Discovery). Anything else is null:
 * it shows under All and Custom only.
 */
export function savedTemplateCategory(raw: string | undefined): TemplateCategory | null {
  if (!raw) return null;
  if (CATEGORY_IDS.has(raw)) return raw as TemplateCategory;
  if (raw === "strategy" || raw === "brainstorm") return "discovery";
  return null;
}

/** Settings a board made from a template starts with. */
export interface TemplateDefaults {
  /** Whether stickies show who wrote them: off for a retro, where notes stay anonymous. */
  showAuthors?: boolean;
}

/** Who, where and when a template is built. */
export interface TemplateBuildContext {
  /** The board its objects go on; a gallery preview's own when left out. */
  boardId?: string;
  /** Whoever applies it: every object it makes is theirs. */
  author?: ObjectAuthor | null;
  /** The first object's z; the rest follow in order. 1 when left out. */
  z?: number;
  /** Their createdAt / updatedAt: now when left out. */
  now?: string;
}

export interface TemplateDef {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  /** Settings for the board, kept with the template for the board's settings to read. */
  defaults?: TemplateDefaults;
  /** Its objects, new each call, laid out from near the origin. */
  build: (ctx?: TemplateBuildContext) => WhiteboardObject[];
}

/** The board a preview's objects name (a thumbnail never reaches a board). */
export const TEMPLATE_PREVIEW_BOARD = "template-preview";

/**
 * The builders one template uses, for one build: each object gets the
 * build's board, author and time and the next z, so a template's objects
 * stack in the order it makes them. Every one comes from lib/create-object.
 */
export function templateBuilders(build: TemplateBuildContext = {}) {
  let z = build.z ?? 1;
  const now = build.now ?? new Date().toISOString();
  const next = (): CreateContext => ({
    boardId: build.boardId ?? TEMPLATE_PREVIEW_BOARD,
    z: z++,
    author: build.author ?? null,
    now,
  });
  return {
    sticky: (
      x: number,
      y: number,
      content: string,
      color: string = STICKY_PALETTE[0],
      w = 200,
      h = 160
    ) => makeSticky(next(), { x, y, w, h }, { content, style: { color } }),
    frame: (
      x: number,
      y: number,
      w: number,
      h: number,
      label: string,
      fill?: string,
      stickyColor?: string
    ) => {
      const frame = makeFrame(next(), { x, y, w, h }, label, fill);
      return stickyColor ? { ...frame, stickyColor } : frame;
    },
    text: (
      x: number,
      y: number,
      content: string,
      fontSize = 24,
      color = TEMPLATE_INK,
      w = 400,
      h = 40,
      align: WhiteboardText["align"] = "center"
    ) => makeText(next(), { x, y, w, h }, { content, style: { fontSize, color }, align }),
    rect: (x: number, y: number, w: number, h: number, fill?: string, stroke = "#475569") =>
      makeShape(
        next(),
        "rect",
        { x, y, w, h },
        { fill: fill ?? null, stroke, strokeWidth: 1, dashed: false }
      ),
    timer: (centre: Vec2, label: string, durationSec?: number) =>
      makeTimer(next(), centre, { label, durationSec }),
    vote: (centre: Vec2, question?: string, options?: readonly string[]) =>
      makeVote(next(), centre, { question, options }),
    table: (x: number, y: number, w: number, h: number, rows: readonly string[][]) =>
      makeTable(next(), { x, y, w, h }, rows),
    card: (x: number, y: number, w: number, h: number, title: string, description?: string) =>
      makeCard(next(), { x, y, w, h }, { title, description }),
  };
}

export type TemplateBuilders = ReturnType<typeof templateBuilders>;

/* ─── Placing a template on a board ─────────────────────────────────── */

/**
 * The box `objects` cover, or null for none. A connector's own box is a
 * placeholder (its ends are objects), and a line's w/h can run backwards.
 */
export function templateBounds(objects: readonly WhiteboardObject[]): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const o of objects) {
    if (o.type === "connector") continue;
    left = Math.min(left, o.x, o.x + o.w);
    top = Math.min(top, o.y, o.y + o.h);
    right = Math.max(right, o.x, o.x + o.w);
    bottom = Math.max(bottom, o.y, o.y + o.h);
  }
  if (!Number.isFinite(left)) return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/**
 * `objects` moved together so the top-left of what they cover lands on
 * `at` (a pen stroke's points move with it), and the box they then cover.
 */
export function placeTemplate<T extends WhiteboardObject>(
  objects: readonly T[],
  at: Vec2
): { objects: T[]; bounds: Rect | null } {
  const box = templateBounds(objects);
  if (!box) return { objects: [...objects], bounds: null };
  const dx = Math.round(at.x - box.x);
  const dy = Math.round(at.y - box.y);
  const moved = objects.map((o): T => {
    if (o.type === "connector" || (dx === 0 && dy === 0)) return o;
    if (o.type === "freehand") {
      return { ...o, x: o.x + dx, y: o.y + dy, points: translateFlatPoints(o.points, dx, dy) };
    }
    return { ...o, x: o.x + dx, y: o.y + dy };
  });
  return { objects: moved, bounds: { ...box, x: box.x + dx, y: box.y + dy } };
}

/* ─── The classic templates ─────────────────────────────────────────── */

const NEUTRAL_FILL = "#1e293b22";

export const TEMPLATES: TemplateDef[] = [
  {
    id: "mind-map",
    name: "Mind Map",
    description: "Central topic with 6 radial branches.",
    category: "diagrams",
    build: (ctx) => {
      const { sticky } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      const cx = 800;
      const cy = 500;
      out.push(sticky(cx - 120, cy - 60, "Central topic", STICKY_PALETTE[2], 240, 120));
      const radius = 280;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        out.push(
          sticky(
            cx + Math.cos(a) * radius - 90,
            cy + Math.sin(a) * radius - 60,
            `Branch ${i + 1}`,
            STICKY_PALETTE[(i + 1) % STICKY_PALETTE.length],
            180,
            120
          )
        );
      }
      return out;
    },
  },
  {
    id: "journey-map",
    name: "Customer Journey",
    description: "5 stages × 5 lanes (Action, Touchpoint, Thinking, Feeling, Opportunity).",
    category: "discovery",
    build: (ctx) => {
      const { frame, text } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      const colW = 240;
      const rowH = 140;
      const cols = ["Awareness", "Consideration", "Purchase", "Use", "Advocacy"];
      const rows = ["Action", "Touchpoint", "Thinking", "Feeling", "Opportunity"];
      // Header row
      cols.forEach((c, i) => out.push(text(40 + 160 + i * colW, 40, c, 18)));
      // Lane labels + frames
      rows.forEach((r, j) => {
        out.push(text(20, 100 + 80 + j * rowH, r, 16, TEMPLATE_MUTED_INK, 140, 32));
        out.push(frame(160, 100 + j * rowH, cols.length * colW, rowH, r, NEUTRAL_FILL));
      });
      return out;
    },
  },
  {
    id: "ecrs",
    name: "ECRS",
    description: "Eliminate · Combine · Rearrange · Simplify quadrants.",
    category: "discovery",
    build: (ctx) => {
      const { frame } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      const w = 600,
        h = 360;
      const labels = ["Eliminate", "Combine", "Rearrange", "Simplify"];
      labels.forEach((l, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        out.push(frame(60 + col * (w + 40), 60 + row * (h + 40), w, h, l, NEUTRAL_FILL));
      });
      return out;
    },
  },
  {
    id: "scamper",
    name: "SCAMPER",
    description:
      "7 stickies: Substitute / Combine / Adapt / Modify / Put-to-use / Eliminate / Reverse.",
    category: "discovery",
    build: (ctx) => {
      const { sticky } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      const labels = [
        "Substitute",
        "Combine",
        "Adapt",
        "Modify",
        "Put to use",
        "Eliminate",
        "Reverse",
      ];
      labels.forEach((l, i) => {
        out.push(
          sticky(
            60 + (i % 4) * 240,
            60 + Math.floor(i / 4) * 220,
            l,
            STICKY_PALETTE[i % STICKY_PALETTE.length],
            220,
            200
          )
        );
      });
      return out;
    },
  },
  {
    id: "swimlane",
    name: "Swimlane",
    description: "5 vertical lanes × 4 horizontal stages.",
    category: "diagrams",
    build: (ctx) => {
      const { frame, text } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      const lanes = ["Lane A", "Lane B", "Lane C", "Lane D", "Lane E"];
      const stages = ["To do", "In progress", "Review", "Done"];
      const laneW = 240;
      const stageH = 180;
      stages.forEach((s, j) =>
        out.push(text(20, 120 + j * stageH, s, 14, TEMPLATE_MUTED_INK, 140, 28))
      );
      lanes.forEach((l, i) => {
        out.push(text(180 + i * laneW, 40, l, 16, TEMPLATE_INK, laneW - 20, 32));
        stages.forEach((_, j) => {
          out.push(
            frame(180 + i * laneW, 100 + j * stageH, laneW - 20, stageH - 20, "", NEUTRAL_FILL)
          );
        });
      });
      return out;
    },
  },
  {
    id: "risk-matrix",
    name: "P × I Risk Matrix (5 × 5)",
    description: "Probability × Impact grid with low / med / high color bands.",
    category: "planning",
    build: (ctx) => {
      const { rect, text } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      const cell = 140;
      // Axis labels
      out.push(text(60, 60, "Probability →", 14, TEMPLATE_MUTED_INK, 160, 24));
      out.push(text(60, 100, "↑ Impact", 14, TEMPLATE_MUTED_INK, 160, 24));
      // Grid cells colored by risk magnitude.
      for (let p = 0; p < 5; p++) {
        for (let i = 0; i < 5; i++) {
          const score = (p + 1) * (5 - i);
          const fill = score >= 15 ? "#ef444433" : score >= 8 ? "#f59e0b33" : "#10b98133";
          out.push(rect(200 + p * cell, 60 + i * cell, cell - 4, cell - 4, fill));
        }
      }
      return out;
    },
  },
  {
    id: "empathy-map",
    name: "Empathy Map",
    description: "Says / Thinks / Does / Feels around Pains + Gains.",
    category: "discovery",
    build: (ctx) => {
      const { frame, text } = templateBuilders(ctx);
      const out: WhiteboardObject[] = [];
      out.push(text(560, 20, "Empathy Map", 24));
      const quads: [string, number, number][] = [
        ["Says", 100, 80],
        ["Thinks", 700, 80],
        ["Does", 100, 460],
        ["Feels", 700, 460],
      ];
      quads.forEach(([label, x, y]) => out.push(frame(x, y, 560, 340, label, NEUTRAL_FILL)));
      out.push(frame(380, 280, 600, 220, "Pains + Gains", "#7c3aed22"));
      return out;
    },
  },
  {
    id: "lean-canvas",
    name: "Lean Canvas",
    description: "Ash Maurya's 9-block one-page business plan.",
    category: "discovery",
    build: (ctx) =>
      buildNineBlockCanvas(ctx, [
        "Problem",
        "Solution",
        "Unique Value Prop",
        "Unfair Advantage",
        "Customer Segments",
        "Key Metrics",
        "Channels",
        "Cost Structure",
        "Revenue Streams",
      ]),
  },
  {
    id: "business-model",
    name: "Business Model Canvas",
    description: "Osterwalder's 9-block strategic canvas.",
    category: "discovery",
    build: (ctx) =>
      buildNineBlockCanvas(ctx, [
        "Key Partners",
        "Key Activities",
        "Value Propositions",
        "Customer Relationships",
        "Customer Segments",
        "Key Resources",
        "Channels",
        "Cost Structure",
        "Revenue Streams",
      ]),
  },
];

function buildNineBlockCanvas(
  ctx: TemplateBuildContext | undefined,
  labels: string[]
): WhiteboardObject[] {
  const { frame } = templateBuilders(ctx);
  const out: WhiteboardObject[] = [];
  const w = 280,
    h = 220,
    gap = 8;
  // Lean Canvas / BMC layout:
  //   Columns 0/2/4 (Problem, UVP, Customer Segments) are tall — they span
  //   both rows of the top half (height = 2h + gap).
  //   Columns 1/3 (Solution, Unfair Advantage) are half-height on top with
  //   blocks 5/6 (Key Metrics, Channels) stacked directly below them.
  //   Bottom row (Cost Structure, Revenue Streams) is two equal-width
  //   blocks spanning the full canvas width.
  // Block indices match the labels array order in the Lean Canvas and BMC
  // builders above.
  const positions: [number, number, number, number][] = [
    [0, 0, w, h * 2 + gap], // 0 — top-left tall
    [w + gap, 0, w, h], // 1 — top, col 2 half
    [(w + gap) * 2, 0, w, h * 2 + gap], // 2 — top, col 3 tall
    [(w + gap) * 3, 0, w, h], // 3 — top, col 4 half
    [(w + gap) * 4, 0, w, h * 2 + gap], // 4 — top-right tall
    [w + gap, h + gap, w, h], // 5 — under col 2
    [(w + gap) * 3, h + gap, w, h], // 6 — under col 4
    [0, (h + gap) * 2, (w + gap) * 2.5 - gap, h], // 7 — bottom-left wide
    [(w + gap) * 2.5, (h + gap) * 2, (w + gap) * 2.5 - gap, h], // 8 — bottom-right wide
  ];
  positions.forEach(([x, y, fw, fh], i) =>
    out.push(frame(40 + x, 40 + y, fw, fh, labels[i] ?? `Block ${i + 1}`, NEUTRAL_FILL))
  );
  return out;
}

/* ─── Previews ──────────────────────────────────────────────────────── */

const previews = new WeakMap<TemplateDef, readonly WhiteboardObject[]>();

/**
 * A template's objects for its gallery thumbnail: built once per template
 * and kept, so opening the gallery again draws from what it has.
 */
export function templatePreview(def: TemplateDef): readonly WhiteboardObject[] {
  let objects = previews.get(def);
  if (!objects) {
    objects = def.build({ now: "1970-01-01T00:00:00.000Z" });
    previews.set(def, objects);
  }
  return objects;
}
