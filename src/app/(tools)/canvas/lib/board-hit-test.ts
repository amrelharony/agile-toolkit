import { normalizedRect, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { hiddenTopics } from "@/lib/whiteboard/mind-map-layout";
import { isHoldingFrame } from "./frame-membership";

/**
 * Hit tests for the touch model. A finger's gesture is read from what
 * lies under it on the board: a double-tap that ends on a sticky edits
 * it, one that ends on bare board fits, and a frame's body counts as
 * bare board until the frame is selected (so a finger on a big frame
 * pans the board instead of dragging the frame away).
 *
 * The element a press landed on answers first when it belongs to an
 * object (objects' elements carry their id, a label tab its container's):
 * what's drawn there can differ from the stored geometry, as a text box
 * grows with its lines, a connector is a routed stroke and a label tab
 * is as wide as its text. Otherwise the board is tested in world space.
 */

/** Containers whose body is board to a finger until they're selected. */
export const isContainer = (o: WhiteboardObject) => o.type === "frame" || o.type === "kanban";

/**
 * Objects a double-tap edits in place (the inline editors), the same set
 * a second tap on the only selected object edits. Tables and frames have
 * their own double-tap edits; connectors, lines and ink have no area.
 */
export function isTextBearing(o: WhiteboardObject): boolean {
  return (
    o.type === "sticky" ||
    o.type === "text" ||
    o.type === "rect" ||
    o.type === "ellipse" ||
    o.type === "diamond" ||
    o.type === "triangle" ||
    o.type === "card" ||
    o.type === "mindMapNode" ||
    o.type === "diagramShape"
  );
}

/** Thin strokes, with no body a point could reliably land on: only their
 * elements find them (doubleTapTarget). */
const isStroke = (o: WhiteboardObject) =>
  o.type === "connector" || o.type === "line" || o.type === "arrow" || o.type === "freehand";

/**
 * `world` in the object's own frame: relative to its top-left, with its
 * rotation undone (objects rotate about their centre, as the CSS
 * transform does). Kanban boards never render rotated.
 */
export function toLocalPoint(o: WhiteboardObject, world: Vec2): Vec2 {
  const r = normalizedRect(o);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const deg = o.type === "kanban" ? 0 : (o.rotation ?? 0);
  let dx = world.x - cx;
  let dy = world.y - cy;
  if (deg) {
    const rad = (-deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    [dx, dy] = [dx * cos - dy * sin, dx * sin + dy * cos];
  }
  return { x: dx + r.w / 2, y: dy + r.h / 2 };
}

/**
 * The world box (axis-aligned) around `local`, a rect in the object's own
 * frame (toLocalPoint's): its corners turned with the object about its
 * centre.
 */
export function localBoxToWorld(o: WhiteboardObject, local: Rect): Rect {
  const r = normalizedRect(o);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const deg = o.type === "kanban" ? 0 : (o.rotation ?? 0);
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    [local.x, local.y],
    [local.x + local.w, local.y],
    [local.x, local.y + local.h],
    [local.x + local.w, local.y + local.h],
  ].map(([x, y]) => {
    const dx = x - r.w / 2;
    const dy = y - r.h / 2;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** A rough average glyph width of the board's sans, in ems. */
const GLYPH_EM = 0.6;

/** How frame-object and kanban-object lay out their label tab. */
const TAB_STYLES = {
  frame: { top: -26, font: 14, padX: 8, padY: 2, minW: 60 },
  kanban: { top: -22, font: 12, padX: 6, padY: 1, minW: 0 },
} as const;

/**
 * Where a frame's or kanban's label tab is drawn, in its own frame (see
 * toLocalPoint), or null for anything else. Estimated from the label's
 * length: the tab is only as wide as its text, so the board beside it is
 * bare. Placed with `left: 6`, it wraps at the container's right edge
 * when the label has a space to break at (growing down a line at a
 * time), and runs past it when it hasn't.
 */
export function titleTabBox(o: WhiteboardObject): Rect | null {
  if (o.type !== "frame" && o.type !== "kanban") return null;
  const s = TAB_STYLES[o.type];
  const text = o.type === "frame" ? o.label || "Frame" : `▣ ${o.label}`;
  const textW = text.length * s.font * GLYPH_EM;
  const lineH = s.font * 1.5;
  const room = Math.abs(o.w) - 6;
  let w = Math.max(s.minW, textW + 2 * s.padX);
  let lines = 1;
  if (w > room && /\s/.test(text.trim())) {
    w = Math.max(s.minW, room);
    lines = Math.ceil(textW / Math.max(1, w - 2 * s.padX));
  }
  return { x: 6, y: s.top, w, h: 2 * s.padY + lines * lineH };
}

/** Whether `world` is on a frame's or kanban's label tab (titleTabBox). */
export function isTitleTab(o: WhiteboardObject, world: Vec2): boolean {
  const box = titleTabBox(o);
  if (!box) return false;
  const p = toLocalPoint(o, world);
  return p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
}

/** Marks a container's label tab in the DOM, with the container's id. */
export const TITLE_TAB_ATTR = "data-canvas-title-tab";

/**
 * The container whose label tab `target` (a press's element) is on, or
 * null: the DOM's exact answer where titleTabBox can only estimate.
 */
export function titleTabOf(target: EventTarget | null): string | null {
  if (typeof Element === "undefined" || !(target instanceof Element)) return null;
  return target.closest(`[${TITLE_TAB_ATTR}]`)?.getAttribute(TITLE_TAB_ATTR) ?? null;
}

/** Marks an object's element (a connector's stroke and label too) with its id. */
export const OBJECT_ID_ATTR = "data-canvas-object-id";

/** The object whose element `target` (a press's element) is in, or null. */
export function objectIdOf(target: EventTarget | null): string | null {
  if (typeof Element === "undefined" || !(target instanceof Element)) return null;
  return target.closest(`[${OBJECT_ID_ATTR}]`)?.getAttribute(OBJECT_ID_ATTR) ?? null;
}

/** Whether `world` lies on `o` (a container's label tab included). */
export function hitsObject(o: WhiteboardObject, world: Vec2): boolean {
  if (isStroke(o)) return false;
  if (isTitleTab(o, world)) return true;
  const p = toLocalPoint(o, world);
  return p.x >= 0 && p.y >= 0 && p.x <= Math.abs(o.w) && p.y <= Math.abs(o.h);
}

/**
 * The topmost object under `world` (highest z; a later one wins a tie,
 * as it paints later), or null for bare board. An unselected frame's or
 * kanban's body counts as bare board; its label tab doesn't.
 */
export function objectAtPoint(
  objects: readonly WhiteboardObject[],
  world: Vec2,
  selection: readonly string[] = []
): WhiteboardObject | null {
  let top: WhiteboardObject | null = null;
  const hidden = hiddenTopics(objects).ids;
  for (const o of objects) {
    if (hidden.has(o.id) || !hitsObject(o, world)) continue;
    if (top === null || o.z >= top.z) top = o;
  }
  if (!top) return null;
  return pansAsBoard(top, isTitleTab(top, world), selection) ? null : top;
}

/**
 * What a double-tap landed on: the object whose element its second press
 * hit (`pressed`), else the topmost at `world`. Null is bare board, as is
 * an unselected frame's or kanban's body.
 */
export function doubleTapTarget(
  objects: readonly WhiteboardObject[],
  world: Vec2,
  selection: readonly string[],
  pressed: EventTarget | null
): WhiteboardObject | null {
  const tab = titleTabOf(pressed);
  const id = tab ?? objectIdOf(pressed);
  const o = id === null ? undefined : objects.find((x) => x.id === id);
  if (o) return pansAsBoard(o, tab === o.id, selection) ? null : o;
  return objectAtPoint(objects, world, selection);
}

/**
 * Whether a finger on `o` moves the board rather than the object: an
 * unselected frame's or kanban's body. Its label tab (`onTab`) always
 * grabs the container, and once selected the whole of it does.
 */
export function pansAsBoard(
  o: WhiteboardObject,
  onTab: boolean,
  selection: readonly string[]
): boolean {
  return isContainer(o) && !selection.includes(o.id) && !onTab;
}

/**
 * Whether a mouse's or a pen's press on frame `o` goes through it to the
 * board, as a finger's on its body does (pansAsBoard): a frame is a
 * section of the board. A plain left press on an unselected frame's body
 * with Select starts a marquee there, and with a tool that puts something
 * on the board (`places`, a sticky's) puts it there, in the frame, the
 * frame selected or not. Its name tab (`onTab`) always takes the frame,
 * and so do Shift, Cmd and Ctrl (to add it) and the right button; a
 * selected frame's body drags it, with what it holds. Only a frame that
 * holds what's in it is a section: a Story map's live container and a
 * turned frame are grabbed by their body, as they always were.
 */
export function framePressPassesToBoard(
  e: { pointerType: string; button: number; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  o: WhiteboardObject | undefined,
  {
    onTab,
    select,
    places,
    selection,
  }: {
    onTab: boolean;
    /** The Select tool is on. */
    select: boolean;
    /** The tool on puts something on the board (lib/tool-catalog's placesOnBoard). */
    places: boolean;
    selection: readonly string[];
  }
): boolean {
  if (!isHoldingFrame(o) || onTab || e.pointerType === "touch") return false;
  if (e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey) return false;
  return select ? !selection.includes(o.id) : places;
}

/**
 * The table cell under `local` (a point in the table's own frame, see
 * toLocalPoint), clamped into the grid. `rowHeights` are the rendered
 * rows' heights in px (unscaled); when they're missing or zero (not laid
 * out yet), the rows share the table's height equally. `scroll` is the
 * table's own scroll offset, which a tall table has.
 */
export function tableCellAt(
  table: { w: number; h: number; rows: readonly (readonly string[])[] },
  fractions: readonly number[],
  rowHeights: readonly number[],
  local: Vec2,
  scroll: Vec2 = { x: 0, y: 0 }
): { row: number; col: number } | null {
  const numRows = table.rows.length;
  const numCols = table.rows[0]?.length ?? 0;
  if (numRows === 0 || numCols === 0) return null;
  const x = local.x + scroll.x;
  const y = local.y + scroll.y;

  let col = numCols - 1;
  let edge = 0;
  for (let i = 0; i < numCols; i++) {
    edge += (fractions[i] ?? 1 / numCols) * Math.abs(table.w);
    if (x < edge) {
      col = i;
      break;
    }
  }

  const measured = rowHeights.length === numRows && rowHeights.every((h) => h > 0);
  const heights = measured
    ? rowHeights
    : Array.from({ length: numRows }, () => Math.abs(table.h) / numRows);
  let row = numRows - 1;
  let top = 0;
  for (let i = 0; i < numRows; i++) {
    top += heights[i];
    if (y < top) {
      row = i;
      break;
    }
  }
  return { row: Math.max(0, row), col: Math.max(0, col) };
}

/**
 * Where cell (`row`, `col`) is drawn in the table's own frame
 * (toLocalPoint's), with tableCellAt's grid: its rows as tall as rendered
 * (`rowHeights`, shared equally when missing or not laid out yet) and
 * scrolled by the table's own `scroll`. Null for an empty table.
 */
export function tableCellBox(
  table: { w: number; h: number; rows: readonly (readonly string[])[] },
  fractions: readonly number[],
  rowHeights: readonly number[],
  cell: { row: number; col: number },
  scroll: Vec2 = { x: 0, y: 0 }
): Rect | null {
  const numRows = table.rows.length;
  const numCols = table.rows[0]?.length ?? 0;
  if (numRows === 0 || numCols === 0) return null;
  const row = Math.min(Math.max(0, cell.row), numRows - 1);
  const col = Math.min(Math.max(0, cell.col), numCols - 1);
  const width = (i: number) => (fractions[i] ?? 1 / numCols) * Math.abs(table.w);
  const measured = rowHeights.length === numRows && rowHeights.every((h) => h > 0);
  const height = (i: number) => (measured ? rowHeights[i] : Math.abs(table.h) / numRows);
  let x = 0;
  for (let i = 0; i < col; i++) x += width(i);
  let y = 0;
  for (let i = 0; i < row; i++) y += height(i);
  return { x: x - scroll.x, y: y - scroll.y, w: width(col), h: height(row) };
}
