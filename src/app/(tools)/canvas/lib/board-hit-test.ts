import { normalizedRect, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * World-space hit tests for the touch model. A finger's gesture is read
 * from what lies under it on the board, not from the DOM element the
 * press landed on: a double-tap that ends on a sticky edits it, one that
 * ends on bare board fits, and a frame's body counts as bare board until
 * the frame is selected (so a finger on a big frame pans the board
 * instead of dragging the frame away).
 */

/** Height of the label tab above a frame or kanban (frame-object: -26 px). */
export const TITLE_TAB_H = 26;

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

/** Thin strokes with no body a fingertip could reliably land on. */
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

/** Whether `world` is on a frame's or kanban's label tab, above its body. */
export function isTitleTab(o: WhiteboardObject, world: Vec2): boolean {
  if (!isContainer(o)) return false;
  const p = toLocalPoint(o, world);
  const w = Math.abs(o.w);
  return p.y >= -TITLE_TAB_H && p.y < 0 && p.x >= 0 && p.x <= w;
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
  for (const o of objects) {
    if (!hitsObject(o, world)) continue;
    if (top === null || o.z >= top.z) top = o;
  }
  if (!top) return null;
  return pansAsBoard(top, world, selection) ? null : top;
}

/**
 * Whether a finger on `o` at `world` moves the board rather than the
 * object: an unselected frame's or kanban's body. Its label tab always
 * grabs the container, and once selected the whole of it does.
 */
export function pansAsBoard(
  o: WhiteboardObject,
  world: Vec2,
  selection: readonly string[]
): boolean {
  return isContainer(o) && !selection.includes(o.id) && !isTitleTab(o, world);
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
