import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  aabbContains,
  aabbIntersect,
  pointInPolygon,
  rectOverlapsPolygon,
  type Rect,
  type Vec2,
} from "@/lib/geometry/bbox";
import { sayBoardNote } from "./board-note";
import { hitsObject } from "./board-hit-test";
import { liveContainerOf } from "./live-board-ids";
import { drawnRect } from "./turn";

/**
 * Locked objects are the board's background: a locked column frame, an
 * imported agenda page, a template's header. Delete, Cut, the arrow keys
 * and Select all pass them by, and a mouse press on one starts a marquee
 * or a pan as bare board would. Shift-click or a right-click still
 * selects one (to unlock it, or arrange it). A live board's cards are
 * locked by their board, not their user, and keep their own rules
 * (lib/live-boards).
 */

/** Locked by its user (Lock, Cmd+L), not by the live board that lays it out. */
export function isUserLocked(
  o: WhiteboardObject | undefined,
  byId: ReadonlyMap<string, WhiteboardObject>
): boolean {
  return !!o?.locked && liveContainerOf(o.id, byId) === null;
}

/** `ids` split into the user-locked ones and the rest. */
export function splitUserLocked(
  ids: readonly string[],
  byId: ReadonlyMap<string, WhiteboardObject>
): { locked: string[]; rest: string[] } {
  const locked: string[] = [];
  const rest: string[] = [];
  for (const id of ids) (isUserLocked(byId.get(id), byId) ? locked : rest).push(id);
  return { locked, rest };
}

/**
 * The object a finger held at `world` is on, when its user locked it: the
 * topmost there (a frame's body too, which a finger presses as board).
 * The board menu's Unlock is for it. Null when the topmost isn't locked,
 * or there's nothing there.
 */
export function topLockedAt(
  objects: readonly WhiteboardObject[],
  world: Vec2,
  byId: ReadonlyMap<string, WhiteboardObject>
): WhiteboardObject | null {
  let top: WhiteboardObject | null = null;
  for (const o of objects) {
    if (!hitsObject(o, world)) continue;
    if (top === null || o.z >= top.z) top = o;
  }
  return top && isUserLocked(top, byId) ? top : null;
}

/**
 * Whether only a marquee or lasso round all of `o` takes it: a locked
 * object (a page in the background) or a frame (a section of the board,
 * whose body a press starts a marquee on), so one drawn inside it picks
 * up what's on it, not it.
 */
function takenWhole(o: WhiteboardObject, byId: ReadonlyMap<string, WhiteboardObject>): boolean {
  return o.type === "frame" || isUserLocked(o, byId);
}

/**
 * Whether a marquee over `rect` takes `o`: any overlap does, but a locked
 * object or a frame only when the marquee holds all of it (takenWhole).
 */
export function marqueeTakes(
  o: WhiteboardObject,
  rect: Rect,
  byId: ReadonlyMap<string, WhiteboardObject>
): boolean {
  // drawnRect: an up-left line has negative w/h, and a turned object covers
  // the board it's drawn on, not its own box.
  const box = drawnRect(o);
  return takenWhole(o, byId) ? aabbContains(rect, box) : aabbIntersect(rect, box);
}

/** marqueeTakes for a lasso (`flat`: its points, x and y in turn). */
export function lassoTakes(
  o: WhiteboardObject,
  flat: readonly number[],
  byId: ReadonlyMap<string, WhiteboardObject>
): boolean {
  const box = drawnRect(o);
  if (!takenWhole(o, byId)) return rectOverlapsPolygon(box, flat);
  const { x, y, w, h } = box;
  return [
    { x, y },
    { x: x + w, y },
    { x, y: y + h },
    { x: x + w, y: y + h },
  ].every((p) => pointInPolygon(p, flat));
}

/** What Delete, Cut or a nudge says it passed by. */
export function keptLockedNote(n: number): string {
  return `Kept ${n} locked`;
}

/** What Select all says it left out. */
export function leftOutLockedNote(n: number): string {
  return `Left out ${n} locked`;
}

// Presses an object handed on to the board (onObjectPointerDown), so the
// board's own handler starts the marquee or pan rather than ignoring a
// press that isn't on bare board.
const passed = new WeakSet<Event>();

/** Hands this press on an object to the board, as a press on bare board. */
export function passPressToBoard(e: Event): void {
  passed.add(e);
}

/** True for a press an object handed on to the board. */
export function isPassedPress(e: Event): boolean {
  return passed.has(e);
}

/**
 * Whether a press on `o` goes through it to the board: a mouse's plain
 * left press, with the Select tool, on an object its user locked and
 * that isn't selected yet. Shift, Cmd or Ctrl still select it, and the
 * right button opens its menu.
 */
export function pressPassesLocked(
  e: { pointerType: string; button: number; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  o: WhiteboardObject | undefined,
  byId: ReadonlyMap<string, WhiteboardObject>,
  selection: readonly string[]
): boolean {
  return (
    e.pointerType === "mouse" &&
    e.button === 0 &&
    !e.shiftKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !!o &&
    !selection.includes(o.id) &&
    isUserLocked(o, byId)
  );
}

export const LOCKED_HINT_KEY = "agile-toolkit:canvas-locked-hint";

/**
 * How to reach a locked object, said in the board's status slot
 * (lib/board-note): two lines there on a 320 px window.
 */
export const LOCKED_HINT_NOTE = "Locked: Shift-click or right-click to select";

/** The first press that goes through a locked object says how to reach one; once per browser. */
export function lockedHintOnce(): void {
  try {
    if (localStorage.getItem(LOCKED_HINT_KEY)) return;
    localStorage.setItem(LOCKED_HINT_KEY, "1");
  } catch {
    return;
  }
  sayBoardNote(LOCKED_HINT_NOTE);
}
