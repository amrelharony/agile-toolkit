import { normalizedRect, rectUnion, type Rect } from "@/lib/geometry/bbox";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { TIDY_GAP } from "@/lib/whiteboard/layout";
import { frameOf, heldApart, tidyContentsLayout } from "./frame-membership";
import { FRAME_INSET, moveUnits, shiftedBy, spotInFrame, type ListMove } from "./list-moves";

/**
 * Sort into groups: the notes chosen, sorted by what they have in common,
 * a frame for each lot. A frame is a section the pager walks, the list
 * reads and Present shows, so a pile sorted once is sorted everywhere.
 * Notes that are all in one frame already stay in it, in that order:
 * frames never nest. The same layout makes the list's New frame.
 */

export type GroupBy = "color" | "person" | "tag" | "votes";

export interface NoteLot {
  name: string;
  ids: string[];
}

/** What sorting needs to know that isn't on the object. */
export interface GroupFacts {
  colorName: (color: string) => string;
  /** Who made it, as everyone reads it; null where the board doesn't say. */
  person: (o: WhiteboardObject) => string | null;
}

/** An object's paper: what "by colour" goes by. */
function paperOf(o: WhiteboardObject): string | undefined {
  if (o.type === "sticky" || o.type === "card") return o.color;
  return "fill" in o && typeof o.fill === "string" ? o.fill : undefined;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * `objects` in lots, each in the order given. Colours come in the order
 * they're first met, people and tags by name, votes from the most; what
 * has none is last. A note with several tags goes with its first.
 */
export function noteLots(
  by: GroupBy,
  objects: readonly WhiteboardObject[],
  facts: GroupFacts
): NoteLot[] {
  const lots = new Map<string, { lot: NoteLot; rank: string | number; last: boolean }>();
  objects.forEach((o, i) => {
    let name: string;
    let rank: string | number;
    let last = false;
    if (by === "votes") {
      const n = o.type === "sticky" ? (o.dotVotes ?? 0) : 0;
      name = n > 0 ? count(n, "vote") : "No votes";
      rank = -n;
    } else if (by === "color") {
      const paper = paperOf(o);
      name = paper ? facts.colorName(paper) : "No colour";
      rank = i;
      last = !paper;
    } else {
      const own = by === "tag" ? o.tags?.[0] : facts.person(o);
      name = own ?? (by === "tag" ? "No tag" : "No name");
      rank = name.toLowerCase();
      last = !own;
    }
    const lot = lots.get(name);
    if (lot) lot.lot.ids.push(o.id);
    else lots.set(name, { lot: { name, ids: [o.id] }, rank, last });
  });
  return Array.from(lots.values())
    .sort((a, b) => {
      if (a.last !== b.last) return a.last ? 1 : -1;
      if (typeof a.rank === "number" && typeof b.rank === "number") return a.rank - b.rank;
      return String(a.rank).localeCompare(String(b.rank));
    })
    .map((l) => l.lot);
}

/** The ways that part `objects` into two lots or more: the only ones worth offering. */
export function groupChoices(objects: readonly WhiteboardObject[], facts: GroupFacts): GroupBy[] {
  if (objects.length < 2) return [];
  return (["color", "person", "tag", "votes"] as const).filter(
    (by) => noteLots(by, objects, facts).length > 1
  );
}

/** Between the board and the new frames, and between each two of them. */
const CLEAR = 64;
const BETWEEN = 32;
/** A new frame's least width: a retro column's, two notes side by side. */
const FRAME_W = 440;
/** The most notes side by side in one. */
const MOST_ACROSS = 4;
/** The new frames in a row before the next row starts. */
const ROW_OF = 6;

/** The one frame all of `objects` are in, or null. */
export function commonFrame(
  chosen: readonly WhiteboardObject[],
  objects: readonly WhiteboardObject[]
): WhiteboardFrame | null {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const first = chosen[0] && frameOf(chosen[0], objects, byId);
  return first && chosen.every((o) => frameOf(o, objects, byId)?.id === first.id) ? first : null;
}

/**
 * `lots` with each group in one of them: the one with the most of it (the
 * first on a tie), as Tidy leaves a group two frames share (heldApart). A
 * group moves as one, so in two lots it would be laid out in both.
 */
function groupsApart(lots: readonly NoteLot[], objects: readonly WhiteboardObject[]): NoteLot[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const held = new Map(lots.map((l) => [l.name, l.ids.flatMap((id) => byId.get(id) ?? [])]));
  const apart = heldApart(
    lots.map((l) => ({ id: l.name })),
    held
  );
  const all = Array.from(held.values()).flat();
  return lots.map(({ name }) => {
    const own = apart.get(name) ?? [];
    const groups = new Set(own.map((o) => o.groupId).filter(Boolean));
    const mates = all.filter((o) => groups.has(o.groupId) && !own.includes(o));
    return { name, ids: [...own, ...mates].map((o) => o.id) };
  });
}

export interface SortedLots extends ListMove {
  /** The new frames, among `changed`: the view goes to them. */
  frames: WhiteboardFrame[];
}

/**
 * Each of `lots` in a new frame (`makeFrame`), in a row to the right of
 * everything on the board.
 */
export function lotsInFrames(
  lots: readonly NoteLot[],
  objects: readonly WhiteboardObject[],
  makeFrame: (rect: Rect, label: string) => WhiteboardFrame
): SortedLots {
  const boxes = objects.filter((o) => o.type !== "connector").map((o) => normalizedRect(o));
  if (boxes.length === 0) return { changed: [], frames: [], moved: 0, kept: 0 };
  const all = boxes.reduce((a, b) => rectUnion(a, b));
  const frames: WhiteboardFrame[] = [];
  const changed: WhiteboardObject[] = [];
  let kept = 0;
  let moved = 0;
  let x = all.x + all.w + CLEAR;
  let y = all.y;
  let rowH = 0;
  for (const lot of groupsApart(lots, objects)) {
    const { units, kept: stuck } = moveUnits(lot.ids, objects);
    kept += stuck;
    if (units.length === 0) continue;
    if (frames.length > 0 && frames.length % ROW_OF === 0) {
      x = all.x + all.w + CLEAR;
      y += rowH + CLEAR;
      rowH = 0;
    }
    const across = Math.min(MOST_ACROSS, Math.max(2, Math.ceil(Math.sqrt(units.length))));
    const widest = Math.max(...units.map((u) => u.box.w));
    const fits = Math.min(across, units.length) * (widest + TIDY_GAP) + FRAME_INSET;
    const box = { x, y, w: Math.max(FRAME_W, Math.ceil(fits)), h: FRAME_W };
    // Laid out from a clean column, in the order given: tidying reads it from there.
    let at = 0;
    const nodes = units.map((u, i) => {
      const node = { id: String(i), x: 0, y: at, w: u.box.w, h: u.box.h };
      at += u.box.h + 1;
      return node;
    });
    const { spots, h } = tidyContentsLayout(box, nodes);
    const frame = makeFrame({ ...box, h }, lot.name);
    frames.push(frame);
    changed.push(frame);
    units.forEach((u, i) => {
      const dx = spots[String(i)].x - u.box.x;
      const dy = spots[String(i)].y - u.box.y;
      for (const o of u.members) {
        changed.push({ ...shiftedBy(o, dx, dy), frameId: frame.id } as WhiteboardObject);
        moved += 1;
      }
    });
    x += box.w + BETWEEN;
    rowH = Math.max(rowH, h);
  }
  return { changed, frames, moved, kept };
}

/** `lots` in the frame they're all in, one lot after another from its top. */
export function lotsInFrame(
  lots: readonly NoteLot[],
  frame: WhiteboardFrame,
  objects: readonly WhiteboardObject[]
): ListMove {
  const parts = groupsApart(lots, objects).map((l) => moveUnits(l.ids, objects));
  const units = parts.flatMap((p) => p.units);
  const lifted = new Set(units.flatMap((u) => u.members.map((o) => o.id)));
  let board = objects.filter((o) => !lifted.has(o.id));
  let home = frame;
  const changed: WhiteboardObject[] = [];
  for (const u of units) {
    const spot = spotInFrame(home, u.box, board);
    if (spot.growTo !== null) {
      home = { ...home, h: spot.growTo };
      board = board.map((o) => (o.id === home.id ? home : o));
    }
    const placed = u.members.map(
      (o) =>
        ({
          ...shiftedBy(o, spot.rect.x - u.box.x, spot.rect.y - u.box.y),
          frameId: frame.id,
        }) as WhiteboardObject
    );
    changed.push(...placed);
    board = [...board, ...placed];
  }
  if (home !== frame) changed.push(home);
  return { changed, moved: lifted.size, kept: parts.reduce((n, p) => n + p.kept, 0) };
}
