import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { NEW_FRAME_LABEL, newFrameName } from "@/lib/whiteboard/frame-order";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import { gridLayout, readingRows, TIDY_GAP, type TidyNode } from "@/lib/whiteboard/layout";
import { isLiveChild, isStoryMapBoard } from "./live-board-ids";

/**
 * What a frame holds (Canvas round 2, PR 10): a section's stickies, cards,
 * shapes and ink, which go where it goes. Membership is where things are,
 * not a list kept anywhere, so a board from before frames carried
 * anything, or one an old client edits, works the same:
 *
 *   - an object is in the frame its centre is in, and where frames
 *     overlap the topmost (highest z; a later one on a tie) takes it;
 *   - only an unrotated frame holds anything (its box is then what the
 *     user sees), and not a story map's, whose board lays out its own;
 *   - frames never nest, and a kanban keeps its own (lib/kanban-columns),
 *     kanban first: what is in a kanban's box, or a card a kanban holds
 *     by its frameId, is in no frame;
 *   - connectors follow their ends, and a live board's cards their board.
 *
 * An object's `frameId` records it. Only this client's own edits write it
 * (a make, a drop, a paste, a duplicate, a tidy, a chain), never to match
 * a peer's move, so two clients never trade writes over it; the random
 * pick reads it. What has to name the right frame (the list, the CSV's
 * frame column) goes by where things are instead.
 */

/** An object's centre (a line's too: its w and h can run backwards). */
export function centreOf(o: Rect): Vec2 {
  return { x: o.x + o.w / 2, y: o.y + o.h / 2 };
}

/** A frame that holds what is in it: unrotated, and not a story map's. */
export function isHoldingFrame(o: WhiteboardObject | null | undefined): o is WhiteboardFrame {
  return !!o && o.type === "frame" && !o.rotation && !isStoryMapBoard(o);
}

/** What a frame can hold: not a frame or a kanban, a connector, or a live board's card. */
export function sitsInFrames(
  o: WhiteboardObject,
  byId: ReadonlyMap<string, WhiteboardObject>
): boolean {
  return (
    o.type !== "frame" && o.type !== "kanban" && o.type !== "connector" && !isLiveChild(o, byId)
  );
}

function holds(box: Rect, at: Vec2): boolean {
  return at.x >= box.x && at.x <= box.x + box.w && at.y >= box.y && at.y <= box.y + box.h;
}

const byIdOf = (objects: readonly WhiteboardObject[]) => new Map(objects.map((o) => [o.id, o]));

/** The topmost holding frame whose box holds `at`, or null. */
export function frameAt(objects: readonly WhiteboardObject[], at: Vec2): WhiteboardFrame | null {
  let top: WhiteboardFrame | null = null;
  for (const o of objects) {
    if (!isHoldingFrame(o) || !holds(o, at)) continue;
    if (top === null || o.z >= top.z) top = o;
  }
  return top;
}

/** Whether a kanban holds `o`: by its centre in an unrotated one's box, or a card by frameId. */
function heldByKanban(
  o: WhiteboardObject,
  kanbans: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>
): boolean {
  if (o.type === "card" && o.frameId && byId.get(o.frameId)?.type === "kanban") return true;
  const c = centreOf(o);
  return kanbans.some((k) => holds(k, c));
}

const unrotatedKanbans = (objects: readonly WhiteboardObject[]) =>
  objects.filter((o) => o.type === "kanban" && !o.rotation);

/** The frame `o` is in, or null. */
export function frameOf(
  o: WhiteboardObject,
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject> = byIdOf(objects)
): WhiteboardFrame | null {
  if (!sitsInFrames(o, byId) || heldByKanban(o, unrotatedKanbans(objects), byId)) return null;
  return frameAt(objects, centreOf(o));
}

/** What each holding frame holds, by its id, in the board's order: one pass over the board. */
export function frameMembers(
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject> = byIdOf(objects)
): Map<string, WhiteboardObject[]> {
  const out = new Map<string, WhiteboardObject[]>();
  const frames = objects.filter(isHoldingFrame);
  if (frames.length === 0) return out;
  const kanbans = unrotatedKanbans(objects);
  for (const o of objects) {
    if (!sitsInFrames(o, byId) || heldByKanban(o, kanbans, byId)) continue;
    const c = centreOf(o);
    let top: WhiteboardFrame | null = null;
    for (const f of frames) {
      if (holds(f, c) && (top === null || f.z >= top.z)) top = f;
    }
    if (!top) continue;
    const list = out.get(top.id);
    if (list) list.push(o);
    else out.set(top.id, [o]);
  }
  return out;
}

/** What `frame` holds. */
export function frameChildren(
  frame: WhiteboardObject,
  objects: readonly WhiteboardObject[],
  byId?: ReadonlyMap<string, WhiteboardObject>
): WhiteboardObject[] {
  if (!isHoldingFrame(frame)) return [];
  return frameMembers(objects, byId).get(frame.id) ?? [];
}

/**
 * `members` (what a frame holds) with the rest of each group one of them
 * is in: a group moves as one, so a frame moved or tidied takes a group
 * that crosses its edge whole rather than split it. Locked ones too, for
 * the caller to leave where they are.
 */
export function withGroupMates(
  members: readonly WhiteboardObject[],
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject> = byIdOf(objects)
): WhiteboardObject[] {
  const groups = new Set(members.flatMap((o) => (o.groupId ? [o.groupId] : [])));
  if (groups.size === 0) return [...members];
  const have = new Set(members.map((o) => o.id));
  const out = [...members];
  for (const o of objects) {
    if (!o.groupId || !groups.has(o.groupId) || have.has(o.id)) continue;
    if (sitsInFrames(o, byId)) out.push(o);
  }
  return out;
}

/**
 * `held` (frameMembers') for `frames` aligned or tidied together: a group
 * two of them hold parts of is left to one, the one holding the most of
 * it (the first on a tie), which takes it whole (withGroupMates). Else
 * each would move it, or lay it out, and the last to write would win.
 */
export function heldApart(
  frames: readonly { id: string }[],
  held: ReadonlyMap<string, readonly WhiteboardObject[]>
): Map<string, readonly WhiteboardObject[]> {
  const owner = new Map<string, { id: string; n: number }>();
  for (const f of frames) {
    const counts = new Map<string, number>();
    for (const o of held.get(f.id) ?? []) {
      if (o.groupId) counts.set(o.groupId, (counts.get(o.groupId) ?? 0) + 1);
    }
    for (const [group, n] of Array.from(counts.entries())) {
      const best = owner.get(group);
      if (!best || n > best.n) owner.set(group, { id: f.id, n });
    }
  }
  const out = new Map(held);
  for (const f of frames) {
    const mine = (o: WhiteboardObject) => !o.groupId || owner.get(o.groupId)?.id === f.id;
    const own = held.get(f.id);
    if (own) out.set(f.id, own.filter(mine));
  }
  return out;
}

/**
 * What frame `f` takes along when it moves (`held`: frameMembers'): what
 * it holds and the rest of a group that crosses its edge, but for locked
 * things, which stay put. With the z it goes under what it holds at, so
 * all of that shows over it wherever it lands (its own, under it all
 * already).
 */
export function frameCarry(
  f: WhiteboardFrame,
  held: ReadonlyMap<string, readonly WhiteboardObject[]>,
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>
): { carried: WhiteboardObject[]; z: number } {
  const own = held.get(f.id) ?? [];
  const free = (o: WhiteboardObject) => !o.locked;
  return {
    carried: withGroupMates(own, objects, byId).filter(free),
    z: zUnder(f, own.filter(free)),
  };
}

/**
 * How many things each frame holds, for its tab ("Glad · 7"): its text
 * boxes aside, which are its headings and questions, not the team's notes.
 * A frame holding none has no entry.
 */
export function frameCounts(objects: readonly WhiteboardObject[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, members] of Array.from(frameMembers(objects).entries())) {
    const n = members.filter((o) => o.type !== "text").length;
    if (n > 0) out.set(id, n);
  }
  return out;
}

/**
 * `o` with its `frameId` naming the frame it is in now (none, out of every
 * frame), or `o` itself when it says so already. A kanban's hold is the
 * kanban's own (lib/kanban-columns): a card a kanban holds, or anything in
 * a kanban's box, keeps what it has.
 */
export function withFrameId<T extends WhiteboardObject>(
  o: T,
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject> = byIdOf(objects)
): T {
  if (!sitsInFrames(o, byId) || heldByKanban(o, unrotatedKanbans(objects), byId)) return o;
  const want = frameAt(objects, centreOf(o))?.id;
  if (o.frameId === want || (!o.frameId && !want)) return o;
  return { ...o, frameId: want };
}

const isBox = (o: WhiteboardObject) => o.type === "frame" || o.type === "kanban";

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** How much of `a`'s area is in `b`. */
function shareIn(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h) : 0;
}

/**
 * Whether new frame `o` is drawn inside `box` as a section of it: `box`
 * the bigger, with three quarters of `o` or more in it, so a section
 * drawn a little past its edge still is one. A copy of the same size
 * over it is not.
 */
const drawnInside = (o: Rect, box: Rect) => box.w * box.h > o.w * o.h && shareIn(o, box) >= 0.75;

/**
 * The z new frame `o` takes on `board` (the board with it): under what
 * it holds there, so all of it shows and takes its own presses, and
 * under what it lands across:
 *
 *   - a holding frame whose middle it covers, or that it would take
 *     something from it holds now. Frames never nest, so a frame drawn
 *     round a retro's columns, or across one's edge round its notes,
 *     leaves that column on top with all it holds, which the topmost
 *     frame would take. One that only clips a column, holding none of
 *     its things, needn't give way to it;
 *   - any other box it overlaps (a kanban, a story map, a turned frame),
 *     whose things are its own however frames stack: a frame over its
 *     cards would hide them and take their presses.
 *
 * One drawn inside a bigger frame, round some of its notes, goes over it
 * and takes them, wherever in it it's drawn: never under that frame, nor
 * under anything that is, for a neighbour it clips past the frame's edge
 * or a low note of the neighbour's it takes. A retro's columns are only
 * 32 px apart, each under the one to its right, and a section sticking
 * out a little would end under its own column, holding nothing.
 */
function newFrameZ(o: WhiteboardFrame, board: readonly WhiteboardObject[]): number {
  const before = board.filter((x) => x.id !== o.id);
  const held = frameMembers(before);
  const covers = (x: WhiteboardObject) => holds(o, centreOf(x));
  const across = before.filter((x) => isBox(x) && overlaps(o, x));
  let floor = -Infinity;
  for (const x of across) if (drawnInside(o, x) && x.z > floor) floor = x.z;
  const under = across.filter(
    (x) =>
      !drawnInside(o, x) &&
      x.z > floor &&
      (!isHoldingFrame(x) || covers(x) || (held.get(x.id) ?? []).some(covers))
  );
  const children = frameChildren(o, board).filter((c) => c.z > floor);
  return zUnder(o, [...children, ...under]);
}

/**
 * A new object as it is made where it is (`objects`: the board without
 * it): in the frame there (its frameId), and a sticky in that frame's
 * sticky colour (a retro column's pastel) in place of the tool's. A new
 * frame gets the next number ("Frame 2"), and goes under what it is drawn round or across (newFrameZ), so
 * it all still shows and takes its own presses.
 */
export function placedNew<T extends WhiteboardObject>(
  o: T,
  objects: readonly WhiteboardObject[]
): T {
  if (isHoldingFrame(o)) {
    const label = o.label === NEW_FRAME_LABEL ? newFrameName(objects) : o.label;
    return { ...o, label, z: newFrameZ(o, [...objects, o]) };
  }
  const placed = withFrameId(o, objects);
  if (placed.type !== "sticky" || !placed.frameId) return placed;
  const frame = objects.find((x) => x.id === placed.frameId);
  return frame?.type === "frame" && frame.stickyColor
    ? ({ ...placed, color: frame.stickyColor } as T)
    : placed;
}

/** `objects` each with their frameId as they now stand among `board` (withFrameId). */
export function withFrameIds<T extends WhiteboardObject>(
  objects: readonly T[],
  board: readonly WhiteboardObject[]
): T[] {
  const byId = byIdOf(board);
  return objects.map((o) => withFrameId(o, board, byId));
}

/** Between a frame's copy and the frame or kanban it's set beside. */
const BESIDE_GAP = 32;

/** `o` moved by (dx, dy); a freehand's ink with its box. */
function shifted<T extends WhiteboardObject>(o: T, dx: number, dy: number): T {
  return o.type === "freehand"
    ? { ...o, x: o.x + dx, y: o.y + dy, points: translateFlatPoints(o.points, dx, dy) }
    : { ...o, x: o.x + dx, y: o.y + dy };
}

/**
 * Copies `made` (a duplicate's or a paste's, `offset` from their
 * originals) set clear of the frames and kanbans on `board` (the board
 * without them): as they are when no frame among them lands on one, else
 * level with their originals and to the right of what's in the way, as
 * the next column. A frame's copy over its original would be the topmost
 * frame there, and take everything the original holds.
 */
export function besideFrames<T extends WhiteboardObject>(
  made: readonly T[],
  board: readonly WhiteboardObject[],
  offset: Vec2
): T[] {
  const boxes = made.filter(isBox);
  if (boxes.length === 0) return [...made];
  const mine = new Set(made.map((o) => o.id));
  const others = board.filter((o) => isBox(o) && !mine.has(o.id));
  const inWay = (dx: number, dy: number) =>
    others.filter((b) =>
      boxes.some((r) => overlaps({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }, b))
    );
  if (inWay(0, 0).length === 0) return [...made];
  const left = Math.min(...boxes.map((r) => r.x));
  const dy = -offset.y;
  let dx = -offset.x;
  // Each step clears all it met, so one per frame or kanban at most.
  for (let step = 0; step <= others.length; step++) {
    const hit = inWay(dx, dy);
    if (hit.length === 0) break;
    dx = Math.max(...hit.map((b) => b.x + b.w)) + BESIDE_GAP - left;
  }
  return made.map((o) => shifted(o, dx, dy));
}

/**
 * Copies `made` (a paste's or a duplicate's, stacked over all of `board`,
 * the board without them) as they land: each frame among them under what
 * it holds and the frames it lands across, as one drawn there (newFrameZ),
 * then each in the frame it's in (its frameId).
 */
export function placedCopies<T extends WhiteboardObject>(
  made: readonly T[],
  board: readonly WhiteboardObject[]
): T[] {
  const out = [...made];
  out.forEach((o, i) => {
    if (!isHoldingFrame(o)) return;
    const z = newFrameZ(o, [...board, ...out]);
    if (z !== o.z) out[i] = { ...o, z };
  });
  return withFrameIds(out, [...board, ...out]);
}

/**
 * What a drop changes about `o`: the frame it is in now (its frameId),
 * and whether it goes up over that frame, one drawn over where it landed,
 * so it shows (and takes a press) above it. Null when neither changes.
 */
export function frameDropChange(
  o: WhiteboardObject,
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>
): { frameId: string | undefined; raise: boolean } | null {
  const next = withFrameId(o, objects, byId);
  const frame = next.frameId ? byId.get(next.frameId) : undefined;
  const raise = isHoldingFrame(frame) && o.z <= frame.z;
  if (next === o && !raise) return null;
  return { frameId: next.frameId, raise };
}

/**
 * What goes up in a drop, bottom first, when some of what moved (`moved`,
 * in the board's order) goes up over the frame it landed in (`raise`):
 * those, and every other moved thing stacked over the lowest of them but
 * a frame or a kanban, in the order they were stacked. So a label dropped
 * with its shape stays over it, and a pile keeps its order. Empty when
 * nothing goes up.
 */
export function raiseOrder(
  moved: readonly WhiteboardObject[],
  raise: ReadonlySet<string>
): string[] {
  let low = Infinity;
  for (const o of moved) if (raise.has(o.id) && o.z < low) low = o.z;
  if (low === Infinity) return [];
  return moved
    .map((o, i) => ({ o, i }))
    .filter(({ o }) => raise.has(o.id) || (o.z >= low && !isBox(o)))
    .sort((a, b) => a.o.z - b.o.z || a.i - b.i)
    .map(({ o }) => o.id);
}

/**
 * The z a frame takes under what it holds, so all of it shows over the
 * frame and takes its own presses: just under the lowest of them, or its
 * own when it is under them all already (or holds nothing).
 */
export function zUnder(frame: WhiteboardObject, held: readonly WhiteboardObject[]): number {
  let low = Infinity;
  for (const o of held) if (o.z < low) low = o.z;
  return low > frame.z ? frame.z : low - 1;
}

/**
 * Tidy contents' margin inside a frame (top and left), the narrower one
 * at its right, and its gap under the frame's headings. A retro column
 * (440 wide) then holds two of its 200 px notes side by side, at 16 and
 * 232, where its template and Tab put them.
 */
const TIDY_INSET = 16;
const TIDY_RIGHT = 8;
const UNDER_HEADING = 8;

/**
 * Where Tidy contents puts a frame's things (`units`, a group as one, the
 * locked left out by the caller): in reading order (lib/whiteboard/layout),
 * TIDY_GAP apart, from the frame's top-left inside its margins, and under
 * its headings (`headings`: the text boxes it holds above the rest, which
 * stay put), in as many columns as fit its width (one, when even one
 * doesn't). `h`: the frame's height to hold them all, its own when they
 * fit.
 */
export function tidyContentsLayout(
  frame: Rect,
  units: readonly TidyNode[],
  headings: readonly Rect[] = []
): { spots: Record<string, Vec2>; h: number } {
  if (units.length === 0) return { spots: {}, h: frame.h };
  let top = frame.y + TIDY_INSET;
  for (const t of headings) top = Math.max(top, t.y + t.h + UNDER_HEADING);
  const room = frame.w - TIDY_INSET - TIDY_RIGHT;
  const ordered = readingRows(units).flat();
  // The most columns whose widest node each still fits across the frame.
  let cols = 1;
  for (let c = ordered.length; c > 1; c--) {
    const widths = new Array<number>(c).fill(0);
    ordered.forEach((n, i) => {
      widths[i % c] = Math.max(widths[i % c], n.w);
    });
    if (widths.reduce((a, b) => a + b, 0) + (c - 1) * TIDY_GAP <= room) {
      cols = c;
      break;
    }
  }
  const spots = gridLayout(ordered, {
    cols,
    gap: TIDY_GAP,
    originX: frame.x + TIDY_INSET,
    originY: top,
    fit: true,
  });
  let bottom = top;
  for (const n of ordered) bottom = Math.max(bottom, spots[n.id].y + n.h);
  return { spots, h: Math.max(frame.h, bottom + TIDY_INSET - frame.y) };
}

/** The frame holding each object on `objects`, by the object's id (none: no entry). */
function holders(objects: readonly WhiteboardObject[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, members] of Array.from(frameMembers(objects).entries())) {
    for (const o of members) out.set(o.id, id);
  }
  return out;
}

/**
 * Whether Tidy contents' `updates` for frame `frameId` on `objects` leave
 * every frame holding what it held, and what they move in that frame. A
 * frame grown down into the one under it, or notes laid out past a
 * locked frame's edge, would hand notes from one frame to another.
 */
export function tidyKeepsFrames(
  frameId: string,
  updates: readonly WhiteboardObject[],
  objects: readonly WhiteboardObject[]
): boolean {
  const changed = new Map(updates.map((u) => [u.id, u]));
  const before = holders(objects);
  const after = holders(objects.map((o) => changed.get(o.id) ?? o));
  return objects.every((o) =>
    changed.has(o.id) && o.id !== frameId
      ? after.get(o.id) === frameId
      : after.get(o.id) === before.get(o.id)
  );
}

/**
 * The frames a drag is taking objects into, for their highlight: each a
 * dragged object's centre is over now that it wasn't in as the drag began
 * (`from`: where each started). Moving within its own frame, or a press
 * that hasn't moved, highlights nothing; a frame dragged carries what it
 * holds, and nothing is dropped into it.
 */
export function dropTargets(
  objects: readonly WhiteboardObject[],
  from: Readonly<Record<string, Rect>>
): Set<string> {
  const out = new Set<string>();
  const ids = Object.keys(from);
  if (ids.length === 0) return out;
  const byId = byIdOf(objects);
  if (ids.some((id) => byId.get(id)?.type === "frame")) return out;
  const kanbans = unrotatedKanbans(objects);
  for (const id of ids) {
    const o = byId.get(id);
    if (!o || !sitsInFrames(o, byId) || heldByKanban(o, kanbans, byId)) continue;
    const now = frameAt(objects, centreOf(o));
    if (now && now.id !== frameAt(objects, centreOf(from[id]))?.id) out.add(now.id);
  }
  return out;
}
