import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type {
  WhiteboardCard,
  WhiteboardConnector,
  WhiteboardDiagramShape,
  WhiteboardEmbed,
  WhiteboardFrame,
  WhiteboardFreehand,
  WhiteboardKanbanFrame,
  WhiteboardLine,
  WhiteboardMindMapNode,
  WhiteboardObject,
  WhiteboardShape,
  WhiteboardSticky,
  WhiteboardTable,
  WhiteboardText,
  WhiteboardTimer,
  WhiteboardVoting,
} from "@/lib/stores/workspace-types";
import { wbId, withoutMarks } from "@/lib/whiteboard/clipboard";
import { MIND_MAP_NODE_DEFAULT } from "@/lib/whiteboard/mind-map-layout";
import { NEW_FRAME_LABEL } from "@/lib/whiteboard/frame-order";
import {
  authorFields,
  privateFields,
  withAuthor,
  type ObjectAuthor,
} from "@/lib/whiteboard/object-author";
import type { CanvasTool } from "../use-canvas-store";
import { isShapeVariant, shapeKindFields, type ShapeKindId } from "@/lib/whiteboard/shape-kinds";
import { DIAGRAM_SHAPE_DEFAULT, DIAGRAM_SHAPE_KINDS } from "../components/objects/diagram-shape";
import { SHAPE_DEFAULT } from "../constants";
import { clickedTextBox } from "./text-width";
import { plainShapeOf, shapeSize } from "./more-shapes";
import {
  DEFAULT_TOOL_STYLES,
  HIGHLIGHTER_OPACITY,
  stickySize,
  type HighlighterStyle,
  type LineStyle,
  type PenStyle,
  type ShapeStyle,
  type StickyStyle,
  type TextStyle,
  type ToolStyles,
} from "./tool-styles";

/**
 * The one way the board makes a new object. Every place that puts one on
 * the board (a click or a drag with a tool, the AI's stickies, cards and
 * mind maps, the voice note, a connector, a mind map's next node, a paste,
 * a template) builds it here, so each new object:
 *
 *   - starts at version 1 with fresh timestamps, on its board, at its z;
 *   - carries its maker (`createdBy`, `createdByName`: objectBase), so
 *     the maker's own copy says who wrote it, not only peers' copies;
 *   - a sticky made in private writing carries `privateBy` too (the
 *     author's `privately`, lib/canvas-author), whichever way it is made:
 *     its words then never leave this client until the reveal
 *     (lib/whiteboard/private-writing);
 *   - looks as its tool was last used (lib/tool-styles), passed in.
 *
 * Pure: the caller claims the z (claimNextZ / claimZRange, so a batch
 * doesn't collide), and reads the author (lib/canvas-author) and the
 * styles (the canvas store's selectToolStyles) when it creates. A
 * source-scan test (creation-stamp-guard) fails on an object literal that
 * starts at `version: 1` anywhere else in the canvas app.
 */

/** Where and by whom an object is made. */
export interface CreateContext {
  boardId: string;
  /** Its z, claimed by the caller. */
  z: number;
  /** Who makes it; none for a fixture (receivers then record the sender). */
  author?: ObjectAuthor | null;
  /** Its id: a fresh one when left out. */
  id?: string;
  /** Its createdAt and updatedAt: now when left out. */
  now?: string;
}

/** The fields every new object starts with. */
export type ObjectBase = Pick<
  WhiteboardObject,
  "id" | "boardId" | "version" | "z" | "createdAt" | "updatedAt" | "createdBy" | "createdByName"
>;

/** A new object's base: id, board, version 1, z, timestamps and its maker. */
export function objectBase(ctx: CreateContext): ObjectBase {
  const now = ctx.now ?? new Date().toISOString();
  return {
    id: ctx.id ?? wbId("wb"),
    boardId: ctx.boardId,
    version: 1,
    z: ctx.z,
    createdAt: now,
    updatedAt: now,
    ...authorFields(ctx.author),
  };
}

/** The same context for the next object of a batch: its own id and z. */
export function nextInBatch(ctx: CreateContext, i: number): CreateContext {
  return { ...ctx, id: undefined, z: ctx.z + i };
}

/** A rect of `size` centred on `at`. */
export function centredRect(at: Vec2, size: { w: number; h: number }): Rect {
  return { x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h };
}

/** A sticky note in `style` (its colour, and its size and font when set). */
export function makeSticky(
  ctx: CreateContext,
  rect: Rect,
  opts: { content?: string; style?: StickyStyle } = {}
): WhiteboardSticky {
  const style = opts.style ?? DEFAULT_TOOL_STYLES.sticky;
  return {
    ...objectBase(ctx),
    ...privateFields("sticky", ctx.author),
    type: "sticky",
    ...rect,
    content: opts.content ?? "",
    color: style.color,
    ...(style.fontSize !== undefined ? { fontSize: style.fontSize } : {}),
    ...(style.fontFamily ? { fontFamily: style.fontFamily } : {}),
  };
}

export type ShapeKind = WhiteboardShape["type"];

/** A rectangle, ellipse, diamond or triangle in `style`. */
export function makeShape(
  ctx: CreateContext,
  kind: ShapeKindId,
  rect: Rect,
  style: ShapeStyle = DEFAULT_TOOL_STYLES.shape
): WhiteboardShape {
  return {
    ...objectBase(ctx),
    type: shapeKindFields(kind).type,
    ...(isShapeVariant(kind) ? { variant: kind } : {}),
    ...rect,
    stroke: style.stroke,
    strokeWidth: style.strokeWidth,
    ...(style.fill !== null ? { fill: style.fill } : {}),
    ...(style.dashed ? { dashed: true } : {}),
  };
}

/**
 * A text box in `style`. With no `align` its text starts on its own
 * language's side, the left for English and the right for Arabic; a
 * template's heading says its own.
 */
export function makeText(
  ctx: CreateContext,
  rect: Rect,
  opts: {
    content?: string;
    style?: TextStyle;
    align?: WhiteboardText["align"];
    /** As wide as its text (lib/text-width). */
    autoWidth?: boolean;
  } = {}
): WhiteboardText {
  const style = opts.style ?? DEFAULT_TOOL_STYLES.text;
  return {
    ...objectBase(ctx),
    type: "text",
    ...rect,
    content: opts.content ?? "",
    fontSize: style.fontSize,
    ...(style.fontWeight ? { fontWeight: style.fontWeight } : {}),
    color: style.color,
    ...(opts.align ? { align: opts.align } : {}),
    ...(opts.autoWidth ? { autoWidth: true } : {}),
  };
}

/** A line or arrow starting at `at`, no length yet (the drag draws it). */
export function makeLine(
  ctx: CreateContext,
  kind: WhiteboardLine["type"],
  at: Vec2,
  style: LineStyle = DEFAULT_TOOL_STYLES.line
): WhiteboardLine {
  return {
    ...objectBase(ctx),
    type: kind,
    x: at.x,
    y: at.y,
    w: 0,
    h: 0,
    stroke: style.stroke,
    strokeWidth: style.strokeWidth,
    ...(style.dashed ? { dashed: true } : {}),
  };
}

/**
 * A Pen stroke's first point, which the drag extends. `pressure` only for
 * a stylus that reports it: a mouse's or a finger's stroke has no
 * `pressures`, keeping the polyline render and the stride-2 wire format
 * older clients read.
 */
export function makeFreehandDraft(
  ctx: CreateContext,
  at: Vec2,
  style: PenStyle = DEFAULT_TOOL_STYLES.pen,
  pressure?: number
): WhiteboardFreehand {
  return {
    ...objectBase(ctx),
    type: "freehand",
    x: at.x,
    y: at.y,
    w: 0,
    h: 0,
    points: [at.x, at.y],
    ...(pressure !== undefined ? { pressures: [pressure] } : {}),
    stroke: style.color,
    strokeWidth: style.width,
  };
}

/**
 * A Highlighter stroke's first point: a pen stroke drawn see-through
 * (HIGHLIGHTER_OPACITY), so the text under it shows. Never with pressures:
 * a highlighter is as wide all along, whatever draws it.
 */
export function makeHighlighterDraft(
  ctx: CreateContext,
  at: Vec2,
  style: HighlighterStyle = DEFAULT_TOOL_STYLES.highlighter
): WhiteboardFreehand {
  return { ...makeFreehandDraft(ctx, at, style), opacity: HIGHLIGHTER_OPACITY };
}

/** A frame, 640 x 400 when placed with a click. */
export const FRAME_DEFAULT = { w: 640, h: 400 } as const;

/** A frame; `fill` tints it (a template's columns), none leaves it clear. */
export function makeFrame(
  ctx: CreateContext,
  rect: Rect,
  label = NEW_FRAME_LABEL,
  fill?: string
): WhiteboardFrame {
  return { ...objectBase(ctx), type: "frame", ...rect, label, ...(fill ? { fill } : {}) };
}

/** A card, 200 x 120 when placed with a click, in the cyan accent. */
export const CARD_DEFAULT = { w: 200, h: 120 } as const;
export const CARD_COLOR = "#00f0ff";

export function makeCard(
  ctx: CreateContext,
  rect: Rect,
  fields: Partial<
    Pick<
      WhiteboardCard,
      "title" | "description" | "assignee" | "color" | "sourceRef" | "status" | "frameId"
    >
  > = {}
): WhiteboardCard {
  const { title = "New card", color = CARD_COLOR, ...rest } = fields;
  return { ...objectBase(ctx), type: "card", ...rect, title, color, ...definedOnly(rest) };
}

/** An embed, 480 x 270 (a video's 16:9) when pasted as a link. */
export const EMBED_DEFAULT = { w: 480, h: 270 } as const;

/** A YouTube, Loom or Figma link shown in place (components/objects/embed-object). */
export function makeEmbed(
  ctx: CreateContext,
  rect: Rect,
  src: string,
  kind: WhiteboardEmbed["kind"]
): WhiteboardEmbed {
  return { ...objectBase(ctx), type: "embed", ...rect, src, kind };
}

/** `o` without its undefined fields, so a new object never carries an empty key. */
function definedOnly<T extends object>(o: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(o) as (keyof T)[]) {
    if (o[key] !== undefined) out[key] = o[key];
  }
  return out;
}

/** A mind map's node: a root (no parent, its own map) or a parent's child. */
export function makeMindMapNode(
  ctx: CreateContext,
  at: Vec2,
  opts: Partial<
    Pick<WhiteboardMindMapNode, "text" | "parentNodeId" | "mindMapId" | "side" | "color">
  > = {}
): WhiteboardMindMapNode {
  const base = objectBase(ctx);
  return {
    ...base,
    type: "mindMapNode",
    x: at.x,
    y: at.y,
    w: MIND_MAP_NODE_DEFAULT.w,
    h: MIND_MAP_NODE_DEFAULT.h,
    text: opts.text ?? "",
    ...(opts.parentNodeId ? { parentNodeId: opts.parentNodeId } : {}),
    ...(opts.side ? { side: opts.side } : {}),
    ...(opts.color ? { color: opts.color } : {}),
    // A root's map is named by the root's own id, stable if it's re-parented.
    mindMapId: opts.mindMapId ?? base.id,
  };
}

/** A connector from one object to another, with an arrow at its end. */
export function makeConnector(
  ctx: CreateContext,
  ends: { fromId: string; toId: string }
): WhiteboardConnector {
  return {
    ...objectBase(ctx),
    type: "connector",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    fromId: ends.fromId,
    toId: ends.toId,
    fromAnchor: "auto",
    toAnchor: "auto",
    routing: "orthogonal",
    arrowEnd: true,
    stroke: "#94a3b8",
    strokeWidth: 2,
  };
}

/** A timer's box, and the length a new one counts down from (5 minutes). */
export const TIMER_DEFAULT = { w: 180, h: 130 } as const;
export const TIMER_DEFAULT_SEC = 300;

/** A stopped timer centred on `at`, full at `durationSec`, under `label`. */
export function makeTimer(
  ctx: CreateContext,
  at: Vec2,
  opts: { durationSec?: number; label?: string } = {}
): WhiteboardTimer {
  const durationSec = opts.durationSec ?? TIMER_DEFAULT_SEC;
  return {
    ...objectBase(ctx),
    type: "timer",
    ...centredRect(at, TIMER_DEFAULT),
    durationSec,
    running: false,
    remainingSec: durationSec,
    label: opts.label ?? "Timer",
  };
}

/** A vote's box, and the planning-poker scale a new one offers. */
export const VOTE_DEFAULT = { w: 280, h: 180 } as const;
export const VOTE_DEFAULT_QUESTION = "How would you estimate this?";
export const VOTE_DEFAULT_OPTIONS: readonly string[] = ["1", "2", "3", "5", "8", "13", "?", "☕"];
export const VOTE_T_SHIRT_OPTIONS: readonly string[] = ["XS", "S", "M", "L", "XL"];

/** A vote centred on `at`, nobody's choice in yet and hidden until revealed. */
export function makeVote(
  ctx: CreateContext,
  at: Vec2,
  opts: { question?: string; options?: readonly string[] } = {}
): WhiteboardVoting {
  return {
    ...objectBase(ctx),
    type: "voting",
    ...centredRect(at, VOTE_DEFAULT),
    question: opts.question ?? VOTE_DEFAULT_QUESTION,
    options: [...(opts.options ?? VOTE_DEFAULT_OPTIONS)],
    votes: {},
    revealed: false,
  };
}

/**
 * A table of `rows` in `rect`, its first row the header. Every row is
 * padded to the widest, as the validator wants it rectangular.
 */
export function makeTable(
  ctx: CreateContext,
  rect: Rect,
  rows: readonly string[][]
): WhiteboardTable {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  return {
    ...objectBase(ctx),
    type: "table",
    ...rect,
    rows: rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? "")),
    headerRow: true,
  };
}

/** The widgets a click places, each at its own size. */
export type WidgetKind = "kanban" | "timer" | "voting" | "table" | "diagramShape";

/** A diagram shape's kind when the picker hasn't been used (or named one it doesn't have). */
export const DEFAULT_DIAGRAM_KIND = "database";

/**
 * A widget centred on `at`: a three-column kanban, a 5-minute timer, a
 * planning-poker vote, a 3 x 3 table with a header, or a diagram shape of
 * `diagramKind`.
 */
export function makeWidget(
  ctx: CreateContext,
  kind: WidgetKind,
  at: Vec2,
  opts: { diagramKind?: string } = {}
):
  | WhiteboardKanbanFrame
  | WhiteboardTimer
  | WhiteboardVoting
  | WhiteboardTable
  | WhiteboardDiagramShape {
  switch (kind) {
    case "kanban":
      return {
        ...objectBase(ctx),
        type: "kanban",
        ...centredRect(at, { w: 720, h: 400 }),
        label: "Kanban",
        columns: ["todo", "in_progress", "done"],
        columnLabels: ["To Do", "In Progress", "Done"],
      };
    case "timer":
      return makeTimer(ctx, at);
    case "voting":
      return makeVote(ctx, at);
    case "table":
      // Header and two empty rows: a double-click starts editing a cell.
      return makeTable(ctx, { x: at.x - 240, y: at.y - 60, w: 480, h: 120 }, [
        ["Column A", "Column B", "Column C"],
        ["", "", ""],
        ["", "", ""],
      ]);
    case "diagramShape": {
      const picked = opts.diagramKind;
      return {
        ...objectBase(ctx),
        type: "diagramShape",
        ...centredRect(at, DIAGRAM_SHAPE_DEFAULT),
        kind: picked && DIAGRAM_SHAPE_KINDS[picked] ? picked : DEFAULT_DIAGRAM_KIND,
        label: "",
      };
    }
  }
}

/**
 * What a click with `tool` places at `at`, centred there (a text starts
 * there), in the tool's
 * style: null for a tool that places nothing (Select, Pan, the drawing
 * tools, Comment, Connector). `diagramKind`: the diagram picker's choice.
 */
export function makeForTool(
  ctx: CreateContext,
  tool: CanvasTool,
  at: Vec2,
  styles: ToolStyles = DEFAULT_TOOL_STYLES,
  opts: { diagramKind?: string } = {}
): WhiteboardObject | null {
  switch (tool) {
    case "sticky":
      return makeSticky(ctx, centredRect(at, stickySize(styles.sticky)), { style: styles.sticky });
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle":
      return makeShape(ctx, tool, centredRect(at, SHAPE_DEFAULT), styles.shape);
    case "text":
      // Empty, its editor open: nothing to type over, and the faint "Text"
      // shows only while it's left blank (a new one left blank goes again).
      // Its caret at the pointer, the box widening as it's typed in.
      return makeText(ctx, clickedTextBox(at, styles.text.fontSize), {
        style: styles.text,
        autoWidth: true,
      });
    case "frame":
      return makeFrame(ctx, centredRect(at, FRAME_DEFAULT));
    case "card":
      return makeCard(ctx, centredRect(at, CARD_DEFAULT));
    case "kanban":
    case "timer":
    case "voting":
    case "table":
      return makeWidget(ctx, tool, at);
    case "diagramShape": {
      // More shapes' tool: a plain shape (a star) in the shapes' style, or
      // a diagram shape.
      const plain = plainShapeOf(opts.diagramKind);
      if (plain) {
        return makeShape(
          ctx,
          plain,
          centredRect(at, shapeSize(plain, SHAPE_DEFAULT)),
          styles.shape
        );
      }
      return makeWidget(ctx, "diagramShape", at, { diagramKind: opts.diagramKind });
    }
    case "mindMap":
      return makeMindMapNode(ctx, {
        x: at.x - MIND_MAP_NODE_DEFAULT.w / 2,
        y: at.y - MIND_MAP_NODE_DEFAULT.h / 2,
      });
    default:
      return null;
  }
}

/** The tools whose drag draws the object's box (a click gives the default size). */
export type DragCreateTool = "sticky" | ShapeKind | "text" | "frame" | "card";

/**
 * What a drag with `tool` draws, or null for a tool whose drag draws no
 * box: the tool's own object, or the plain shape More shapes has picked.
 */
export function dragCreates(
  tool: CanvasTool,
  pick: string | undefined
): DragCreateTool | ShapeKindId | null {
  if (isDragCreateTool(tool)) return tool;
  return tool === "diagramShape" ? plainShapeOf(pick) : null;
}

export function isDragCreateTool(tool: CanvasTool): tool is DragCreateTool {
  return (
    tool === "sticky" ||
    tool === "rect" ||
    tool === "ellipse" ||
    tool === "diamond" ||
    tool === "triangle" ||
    tool === "text" ||
    tool === "frame" ||
    tool === "card"
  );
}

/**
 * The object a drag with `tool` starts at `at`, with no size yet: the
 * drag sizes it, and a press that ends as a click gives it its default.
 */
export function makeDragDraft(
  ctx: CreateContext,
  tool: DragCreateTool | ShapeKindId,
  at: Vec2,
  styles: ToolStyles = DEFAULT_TOOL_STYLES
): WhiteboardObject {
  const rect = { x: at.x, y: at.y, w: 0, h: 0 };
  switch (tool) {
    case "sticky":
      return makeSticky(ctx, rect, { style: styles.sticky });
    case "text":
      return makeText(ctx, rect, { style: styles.text });
    case "frame":
      return makeFrame(ctx, rect);
    case "card":
      return makeCard(ctx, rect);
    default:
      return makeShape(ctx, tool, rect, styles.shape);
  }
}

/**
 * `o` as a new object: a copy (paste, a saved template) placed by
 * `ctx.author`, with the context's id, board, z and timestamps, version 1,
 * and the copy's maker in place of the original's. The votes and
 * the stamps stay with the original.
 */
export function asNewObject<T extends WhiteboardObject>(o: T, ctx: CreateContext): T {
  return withAuthor(withoutMarks({ ...o, ...objectBase(ctx) }), ctx.author);
}

/**
 * Objects built elsewhere (an import, a built-in template) as `author`'s:
 * each one new to the board gets their stamp. One already on it (an
 * import run again updates its stickies in place) keeps the maker it has,
 * and its private mark.
 */
export function stampNewObjects<T extends WhiteboardObject>(
  objects: readonly T[],
  author: ObjectAuthor | null | undefined,
  onBoard: ReadonlyMap<string, WhiteboardObject> = new Map()
): T[] {
  return objects.map((o) => {
    const was = onBoard.get(o.id);
    if (!was) return withAuthor(o, author);
    const kept = withAuthor(o, null);
    if (was.createdBy) kept.createdBy = was.createdBy;
    if (was.createdByName) kept.createdByName = was.createdByName;
    if (kept.type === "sticky" && was.type === "sticky" && was.privateBy) {
      kept.privateBy = was.privateBy;
    }
    return kept;
  });
}
