import { normalizedRect, rectUnion, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import { TIDY_GAP } from "@/lib/whiteboard/layout";
import type { ListPlace } from "./board-list";
import {
  frameAt,
  centreOf,
  frameMembers,
  isHoldingFrame,
  withGroupMates,
} from "./frame-membership";
import { columnIndexAt, columnWidth, isPlainKanban, kanbanAt } from "./kanban-columns";
import { KANBAN_STACK_TOP, mergeEntries, restackEntries, withEntries } from "./kanban-layout";
import { isLiveChild } from "./live-boards";
import { isUserLocked } from "./locked-background";
import { takesASpot } from "./next-sticky";

/**
 * Where things go when they're put somewhere by name rather than dropped:
 * the list's Move to… and its new notes, and grouping (lib/group-by). The
 * first free spot of the frame, in the order it's read; a frame with none
 * grows down to make one, unless it's locked or something stands there;
 * then the note goes over the last ones, a little off them, still in the
 * frame. Pure: the caller claims the z, and writes it as one step.
 */

/** A frame's margin, as Tidy contents leaves (lib/frame-membership). */
export const FRAME_INSET = 16;
/** Its right and bottom margin at the least, so two 200 px notes fit a retro column. */
const FRAME_EDGE = 8;
/** Between the frames and what is put on the open board under them. */
const UNDER_FRAMES = 48;
/** The open board's row, when what's on it is narrower. */
const OPEN_ROW = 5 * (200 + TIDY_GAP);
/** How far each of a pile stands off the one under it. */
const PILE_STEP = 24;

interface Size {
  w: number;
  h: number;
}

/** `size` (a whole box, maybe) with its corner at (x, y). */
const placed = (x: number, y: number, { w, h }: Size): Rect => ({ x, y, w, h });

/** Whether `r` with a small margin round it stands on `b`. */
const near = (r: Rect, b: Rect) =>
  r.x < b.x + b.w + 7 && b.x < r.x + r.w + 7 && r.y < b.y + b.h + 7 && b.y < r.y + r.h + 7;

/**
 * The first free `size` in `box` past `blockers`, reading order: lined up
 * with what is there, TIDY_GAP off it. Null with no room.
 */
export function freeSpot(box: Rect, size: Size, blockers: readonly Rect[]): Rect | null {
  const left = box.x;
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  const inside = blockers.filter((b) => b.x < right && b.x + b.w > left && b.y + b.h > box.y);
  const once = (values: number[]) => Array.from(new Set(values.map((v) => Math.round(v))));
  const xs = once([left, ...inside.flatMap((b) => [b.x, b.x + b.w + TIDY_GAP])])
    .filter((x) => x >= left - 1 && x + size.w <= right + 1)
    .sort((a, b) => a - b);
  // Wider than its frame: from the left edge, whatever hangs over.
  if (xs.length === 0) xs.push(left);
  const ys = once([box.y, ...inside.flatMap((b) => [b.y, b.y + b.h + TIDY_GAP])])
    .filter((y) => y >= box.y - 1 && y + size.h <= bottom + 1)
    .sort((a, b) => a - b);
  for (const y of ys) {
    for (const x of xs) {
      const r = placed(x, y, size);
      if (!inside.some((b) => near(r, b))) return r;
    }
  }
  return null;
}

/** The part of frame `f` notes go in. */
const insideOf = (f: Rect): Rect => ({
  x: f.x + FRAME_INSET,
  y: f.y + FRAME_INSET,
  w: f.w - FRAME_INSET - FRAME_EDGE,
  h: f.h - FRAME_INSET - FRAME_EDGE,
});

/**
 * A spot of `size` in frame `f` on `objects`, and the frame's new height
 * when it has to grow for it.
 */
export function spotInFrame(
  f: WhiteboardFrame,
  size: Size,
  objects: readonly WhiteboardObject[]
): { rect: Rect; growTo: number | null } {
  const held = frameMembers(objects).get(f.id) ?? [];
  const mine = new Set(held.map((o) => o.id));
  const blockers = objects
    .filter((o) => takesASpot(o) || (o.id !== f.id && (o.type === "frame" || o.type === "kanban")))
    // The frame this one is a section of isn't in the way.
    .filter((o) => o.id !== f.id && !(o.type === "frame" && covers(o, f)))
    .map((o) => normalizedRect(o));
  const box = insideOf(f);
  const free = freeSpot(box, size, blockers);
  if (free) return { rect: free, growTo: null };
  const low = held.reduce((y, o) => Math.max(y, o.y + o.h), f.y);
  const under = placed(box.x, low + TIDY_GAP, size);
  const growTo = under.y + size.h + FRAME_INSET - f.y;
  const added = { x: f.x, y: f.y + f.h, w: f.w, h: Math.max(0, growTo - f.h) };
  const inTheWay = objects.some(
    (o) =>
      o.id !== f.id && !mine.has(o.id) && !(o.type === "frame" && covers(o, f)) && meets(o, added)
  );
  if (!f.locked && !inTheWay) return { rect: under, growTo: Math.max(f.h, growTo) };
  // A pile at its foot: every one of them in the frame, by its centre.
  const n = held.filter((o) => takesASpot(o)).length % 6;
  const x = Math.min(box.x + n * PILE_STEP, f.x + f.w - size.w / 2 - 1);
  return {
    rect: placed(x, f.y + f.h - FRAME_EDGE - size.h / 2 - 1 - (5 - n) * 4, size),
    growTo: null,
  };
}

const covers = (a: Rect, b: Rect) =>
  a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

const meets = (o: WhiteboardObject, r: Rect) => {
  const b = normalizedRect(o);
  return b.x < r.x + r.w && r.x < b.x + b.w && b.y < r.y + r.h && r.y < b.y + b.h;
};

/**
 * A spot of `size` out of every frame: under them all, filled a row at a
 * time; on a board with none, the first gap among what's there. `middle`:
 * where on an empty board.
 */
export function spotInOpen(size: Size, objects: readonly WhiteboardObject[], middle: Vec2): Rect {
  const things = objects.filter((o) => o.type !== "connector").map((o) => normalizedRect(o));
  if (things.length === 0) return placed(middle.x - size.w / 2, middle.y - size.h / 2, size);
  const boxes = objects
    .filter((o) => o.type === "frame" || o.type === "kanban")
    .map((o) => normalizedRect(o));
  const all = (boxes.length > 0 ? boxes : things).reduce((a, b) => rectUnion(a, b));
  const y = boxes.length > 0 ? all.y + all.h + UNDER_FRAMES : all.y;
  const area = { x: all.x, y, w: Math.max(all.w, OPEN_ROW, size.w), h: Number.MAX_SAFE_INTEGER };
  return freeSpot(area, size, things) ?? placed(all.x, y, size);
}

/** `o` moved by (dx, dy); a freehand's ink with its box. */
export function shiftedBy<T extends WhiteboardObject>(o: T, dx: number, dy: number): T {
  return o.type === "freehand"
    ? { ...o, x: o.x + dx, y: o.y + dy, points: translateFlatPoints(o.points, dx, dy) }
    : { ...o, x: o.x + dx, y: o.y + dy };
}

/** What Move to… can take: not a box, a line that follows its ends, or a map's topic. */
export function canMoveTo(
  o: WhiteboardObject,
  byId: ReadonlyMap<string, WhiteboardObject>
): boolean {
  return (
    o.type !== "frame" &&
    o.type !== "kanban" &&
    o.type !== "connector" &&
    o.type !== "mindMapNode" &&
    !isLiveChild(o, byId)
  );
}

export interface ListMove {
  /** Each thing changed, as it is after (versions aside). */
  changed: WhiteboardObject[];
  /** How many of the chosen moved. */
  moved: number;
  /** How many stayed: locked, or not the list's to move. */
  kept: number;
}

/** What is to move, a group as one: its members, and the box round them. */
export interface MoveUnit {
  members: WhiteboardObject[];
  box: Rect;
}

/** `ids` as units, in the order given; and how many of them can't move. */
export function moveUnits(
  ids: readonly string[],
  objects: readonly WhiteboardObject[]
): { units: MoveUnit[]; kept: number } {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const done = new Set<string>();
  const units: MoveUnit[] = [];
  let kept = 0;
  for (const id of ids) {
    const o = byId.get(id);
    if (!o || done.has(id)) continue;
    const members = withGroupMates([o], objects, byId);
    members.forEach((m) => done.add(m.id));
    if (members.some((m) => !canMoveTo(m, byId) || isUserLocked(m, byId))) {
      kept += ids.filter((x) => members.some((m) => m.id === x)).length;
      continue;
    }
    units.push({
      members,
      box: members.map((m) => normalizedRect(m)).reduce((a, b) => rectUnion(a, b)),
    });
  }
  return { units, kept };
}

/** Whether `o` is in `place` already. */
function isIn(
  o: WhiteboardObject,
  place: ListPlace,
  objects: readonly WhiteboardObject[]
): boolean {
  const at = centreOf(o);
  const k = kanbanAt(objects, at, { plainOnly: true });
  if (place.kind === "column") return k?.id === place.id && columnIndexAt(k, at.x) === place.col;
  const f = k ? null : frameAt(objects, at);
  return place.kind === "frame" ? f?.id === place.id : !k && !f;
}

/** `ids` put in `place`, in the order given. */
export function moveTo(
  place: ListPlace,
  ids: readonly string[],
  objects: readonly WhiteboardObject[]
): ListMove {
  const target = place.kind === "open" ? null : objects.find((o) => o.id === place.id);
  if (place.kind === "frame" && !isHoldingFrame(target)) return { changed: [], moved: 0, kept: 0 };
  const { units, kept: stuck } = moveUnits(ids, objects);
  let kept = stuck;
  let moved = 0;
  const going = units.filter((u) => !u.members.every((o) => isIn(o, place, objects)));
  // The board as it is with what moves lifted off it: they don't block each other's way.
  const lifted = new Set(going.flatMap((u) => u.members.map((o) => o.id)));
  let board = objects.filter((o) => !lifted.has(o.id));
  const changed = new Map<string, WhiteboardObject>();
  const put = (o: WhiteboardObject) => {
    changed.set(o.id, o);
    board = board.some((x) => x.id === o.id)
      ? board.map((x) => (x.id === o.id ? o : x))
      : [...board, o];
  };
  const was = going.flatMap((u) => u.members);
  for (const unit of going) {
    if (place.kind === "column") {
      const k = board.find((o) => o.id === place.id);
      const card = unit.members[0];
      if (!k || k.type !== "kanban" || !isPlainKanban(k)) continue;
      if (unit.members.length !== 1 || card.type !== "card") {
        // A column holds cards: a note stays where it is.
        unit.members.forEach(put);
        kept += unit.members.length;
        continue;
      }
      const colW = columnWidth(k);
      const last = board
        .filter((o) => o.type === "card" && isIn(o, place, board))
        .reduce((y, o) => Math.max(y, o.y + o.h), k.y + KANBAN_STACK_TOP);
      // Its centre in the column, under every card there: the stacking puts it straight.
      const cy = Math.min(k.y + k.h - 1, last + 1);
      put({
        ...card,
        x: k.x + (place.col + 0.5) * colW - card.w / 2,
        y: cy - card.h / 2,
        status: k.columns[place.col],
        frameId: k.id,
      });
      moved += 1;
      continue;
    }
    const f = place.kind === "frame" ? board.find((o) => o.id === place.id) : null;
    const spot = isHoldingFrame(f)
      ? spotInFrame(f, unit.box, board)
      : { rect: spotInOpen(unit.box, board, centreOf(unit.box)), growTo: null };
    if (isHoldingFrame(f) && spot.growTo !== null) put({ ...f, h: spot.growTo });
    const dx = spot.rect.x - unit.box.x;
    const dy = spot.rect.y - unit.box.y;
    for (const o of unit.members) {
      const next = shiftedBy(o, dx, dy);
      put({ ...next, frameId: place.kind === "frame" ? place.id : undefined } as WhiteboardObject);
      moved += 1;
    }
  }
  // The columns cards came from close up, and the one they went to makes room.
  const cards = was.map((o) => changed.get(o.id) ?? o);
  for (const e of mergeEntries(restackEntries(board, { cards, was }))) {
    const o = withEntries(
      board.filter((x) => x.id === e.id),
      [e]
    )[0];
    if (o) changed.set(o.id, o);
  }
  const before = new Map(objects.map((o) => [o.id, o]));
  return {
    changed: Array.from(changed.values()).filter((o) => o !== before.get(o.id)),
    moved,
    kept,
  };
}
