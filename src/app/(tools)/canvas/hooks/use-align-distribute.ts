"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import {
  align as alignFn,
  anyOverlap,
  distribute as distributeFn,
  distributeHasRoom,
  type AlignOp,
  type AlignTarget,
  type DistributeOp,
} from "@/lib/whiteboard/align";
import { normalizedRect, type Rect } from "@/lib/geometry/bbox";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import { tidyUp, type TidyNode } from "@/lib/whiteboard/layout";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { sayBoardNote } from "../lib/board-note";
import { isLiveContainer, liveChildrenOf, liveContainerOf } from "../lib/live-board-ids";
import { frameCarry, frameMembers, heldApart, isHoldingFrame } from "../lib/frame-membership";
import type { UndoToken } from "../use-undo-stack";
import { countObjects } from "./use-canvas-shortcuts";
import type { OfferUndo } from "./use-undo-toast";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** `o` moved by (dx, dy), version-bumped; a freehand's ink with its box. */
function moved(o: WhiteboardObject, dx: number, dy: number, now: string): WhiteboardObject {
  // Freehand ink lives in world-absolute `points` — translate them with
  // the bbox or the move shifts the box, not the ink. Branched ternary
  // (not a conditional spread) so TS keeps the per-type narrowing —
  // `card` has a numeric `points` field.
  return o.type === "freehand"
    ? {
        ...o,
        x: o.x + dx,
        y: o.y + dy,
        points: translateFlatPoints(o.points, dx, dy),
        version: o.version + 1,
        updatedAt: now,
      }
    : { ...o, x: o.x + dx, y: o.y + dy, version: o.version + 1, updatedAt: now };
}

/**
 * Whether (dx, dy) moves anything. Centring halves sizes and distributing
 * adds up fractional gaps, so running either again on objects it already
 * placed comes out a hair (~1e-13 px) off: that is no move, and must not
 * record an undo step or send a patch.
 */
const MOVE_EPSILON = 1e-6;
const isMove = (dx: number, dy: number) =>
  Math.abs(dx) >= MOVE_EPSILON || Math.abs(dy) >= MOVE_EPSILON;

/**
 * One thing Tidy up, Align and Distribute move as a whole: an object, a
 * group, a live board with its cards, a frame with what it holds.
 */
interface TidyUnit {
  id: string;
  /** The selected objects in it. */
  members: WhiteboardObject[];
  /** Everything that moves with it: its members, a live board's cards, a frame's contents. */
  movers: WhiteboardObject[];
  rect: Rect;
}

function unionRect(objects: readonly WhiteboardObject[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of objects) {
    const r = normalizedRect(o);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * The selection as Tidy up's units, and how many selected objects stay
 * put. A group is one unit; one with a locked member stays put whole, as
 * a locked object does. Connectors follow their ends, a live board's
 * cards their board, and a frame's contents the frame (which brings them
 * along, as a drag does, its locked ones aside: lib/frame-membership), so
 * none of those is a unit of its own.
 */
export function tidyUnits(
  selection: readonly string[],
  objectsById: ReadonlyMap<string, WhiteboardObject>
): { units: TidyUnit[]; locked: number } {
  const { all, held, byKey } = unitKeys(selection, objectsById);
  const units: TidyUnit[] = [];
  let locked = 0;
  for (const [key, members] of Array.from(byKey.entries())) {
    if (members.some((o) => o.locked)) {
      locked += members.length;
      continue;
    }
    const movers = [...members];
    for (const o of members) {
      if (isLiveContainer(o)) movers.push(...liveChildrenOf(o.id, all));
      movers.push(...(held.get(o.id) ?? []));
    }
    units.push({ id: key, members, movers, rect: unionRect(members) });
  }
  return { units, locked };
}

/**
 * tidyUnits' first step: the selection by unit (a group's key, or an
 * object's), locked or not, leaving out what follows something else (a
 * connector, a live board's card, a selected frame's contents), and what
 * each selected frame carries.
 */
function unitKeys(
  selection: readonly string[],
  objectsById: ReadonlyMap<string, WhiteboardObject>
) {
  const all = Array.from(objectsById.values());
  // What the selected (unlocked) frames carry.
  const held = new Map<string, WhiteboardObject[]>();
  const carried = new Set<string>();
  const frames = selection
    .map((id) => objectsById.get(id))
    .filter((o): o is WhiteboardFrame => isHoldingFrame(o) && !o.locked);
  if (frames.length > 0) {
    // A group two of them hold parts of moves with just one.
    const members = heldApart(frames, frameMembers(all, objectsById));
    for (const f of frames) {
      const inside = frameCarry(f, members, all, objectsById).carried;
      held.set(f.id, inside);
      for (const c of inside) carried.add(c.id);
    }
  }
  const byKey = new Map<string, WhiteboardObject[]>();
  for (const id of selection) {
    const o = objectsById.get(id);
    if (!o || o.type === "connector" || liveContainerOf(o.id, objectsById)) continue;
    if (carried.has(o.id)) continue;
    const key = o.groupId ? `group:${o.groupId}` : `object:${o.id}`;
    const members = byKey.get(key);
    if (members) members.push(o);
    else byKey.set(key, [o]);
  }
  return { all, held, byKey };
}

/** Each unit's moves to where `result` puts its box's min-corner: its movers by the same. */
function unitMoves(
  units: readonly TidyUnit[],
  result: Record<string, { x: number; y: number }>
): WhiteboardObject[] {
  const now = new Date().toISOString();
  const out: WhiteboardObject[] = [];
  for (const u of units) {
    const to = result[u.id];
    if (!to) continue;
    const dx = to.x - u.rect.x;
    const dy = to.y - u.rect.y;
    if (isMove(dx, dy)) for (const o of u.movers) out.push(moved(o, dx, dy, now));
  }
  return out;
}

/** Each unit's movers moved to its new top-left in `spots` (tidyUp's), what moves at all. */
function movesTo(
  units: readonly TidyUnit[],
  spots: Record<string, { x: number; y: number }>
): WhiteboardObject[] {
  const stamp = new Date().toISOString();
  const updates: WhiteboardObject[] = [];
  for (const u of units) {
    const dx = spots[u.id].x - u.rect.x;
    const dy = spots[u.id].y - u.rect.y;
    if (!isMove(dx, dy)) continue;
    for (const o of u.movers) updates.push(moved(o, dx, dy, stamp));
  }
  return updates;
}

const unitTargets = (units: readonly TidyUnit[]): AlignTarget[] =>
  units.map((u) => ({ id: u.id, rect: u.rect }));

/**
 * What Align or Distribute moves for `selection`: its units (tidyUnits),
 * each a group or a frame with its contents moving as one; or, when the
 * selection is one group and nothing else, its members one by one, as a
 * group is lined up inside itself, its locked ones staying put. Null when
 * that's one frame (it moves with its contents, so there's nothing to
 * line up).
 */
function alignUnits(
  selection: readonly string[],
  objectsById: ReadonlyMap<string, WhiteboardObject>
): TidyUnit[] | null {
  const groups = Array.from(unitKeys(selection, objectsById).byKey.values());
  if (groups.length === 1 && groups[0].length > 1) {
    // One group: its members, each on its own (a frame among them still
    // with what it holds). A locked one stays put, as it would alone; the
    // group as a whole would, for tidyUnits.
    return groups[0].flatMap((m) =>
      tidyUnits([m.id], objectsById).units.map((u) => ({ ...u, id: `object:${m.id}` }))
    );
  }
  const { units } = tidyUnits(selection, objectsById);
  return units.length === 1 && units[0].movers.length > 1 ? null : units;
}

/**
 * Align, distribute and Tidy up, for the floating align toolbar and a
 * compact board's More sheet (the board's edit API has Tidy up too).
 *
 * Locked objects are filtered out — the toolbar still works on the
 * remaining selection, matching Miro's behaviour. Each one version-bumps
 * every object it moves so realtime peers see the change, and snapshots
 * only when something moves (so the undo stack doesn't fill with no-op
 * entries the user has to Cmd+Z past to reach a real edit).
 *
 * Align needs ≥2 selected objects; distribute needs ≥3. A distribute
 * that can't space them out says why (they overlap, or there's no room
 * that way) and offers Tidy up instead. Tidy up (≥2) lays the selection
 * out as a grid in reading order (lib/whiteboard/layout), a group moving
 * as one, locked objects staying put, as one undo step with "Tidied 12
 * objects · Undo". What they say when nothing moves is a board note, in
 * the board's status slot (lib/board-note).
 */
export function useAlignDistribute(params: {
  selection: readonly string[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  upsertMany: (objs: WhiteboardObject[]) => void;
  pushSnapshot: () => UndoToken | null | void;
  log: LogFn;
  /** Offers an Undo for a Tidy up (useUndoToast). */
  onUndoable?: OfferUndo;
  /** A viewer's or commenter's board: none of these edit it. */
  readOnly?: boolean;
}) {
  const { selection, objectsById, upsertMany, pushSnapshot, log, readOnly } = params;
  // The latest board, for a Tidy up run later from a note's button.
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  });

  const onAlign = useCallback(
    (op: AlignOp) => {
      if (readOnly) return;
      // Groups, and frames with their contents, line up as units.
      const units = alignUnits(selection, objectsById);
      if (!units) {
        sayBoardNote("Nothing to align: one frame holds it all");
        return;
      }
      if (units.length < 2) return;
      const updates = unitMoves(units, alignFn(unitTargets(units), op));
      if (updates.length === 0) return;
      pushSnapshot();
      upsertMany(updates);
      log(CANVAS_ACTIONS.OBJECTS_MOVED, { count: updates.length, action: op });
    },
    [selection, objectsById, upsertMany, log, pushSnapshot, readOnly]
  );

  const tidyIds = useCallback((ids: readonly string[]) => {
    const now = latest.current;
    if (now.readOnly) return;
    const { units, locked } = tidyUnits(ids, now.objectsById);
    const keptNote = locked > 0 ? `, ${locked} locked stayed put` : "";
    if (units.length < 2) {
      sayBoardNote(
        locked > 0
          ? "Nothing to tidy: locked objects stay put"
          : units.length === 1 && units[0].members.length > 1
            ? "Nothing to tidy: a group moves as one"
            : "Nothing to tidy"
      );
      return;
    }
    const nodes: TidyNode[] = units.map((u) => ({ id: u.id, ...u.rect }));
    const spots = tidyUp(nodes);
    const updates = movesTo(units, spots);
    if (updates.length === 0) {
      sayBoardNote("Already tidy");
      return;
    }
    const token = now.pushSnapshot();
    now.upsertMany(updates);
    const count = units.reduce((n, u) => n + u.members.length, 0);
    now.log(CANVAS_ACTIONS.OBJECTS_MOVED, { count, action: "tidy-up" });
    now.onUndoable?.(`Tidied ${countObjects(count)}${keptNote}`, token ?? null);
  }, []);

  const onTidyUp = useCallback(() => tidyIds(selection), [tidyIds, selection]);

  /**
   * A dot vote's Sort by votes: each lot of stickies (a frame's, the loose
   * ones) tidied where it is, most votes first (`votes`, by id: a group's
   * members' added up), a tie in reading order. All of it one undo step.
   */
  const sortByVotes = useCallback(
    (lots: readonly (readonly string[])[], votes: ReadonlyMap<string, number>) => {
      const now = latest.current;
      if (now.readOnly) return;
      const updates: WhiteboardObject[] = [];
      let count = 0;
      let sortable = false;
      for (const ids of lots) {
        const { units } = tidyUnits(ids, now.objectsById);
        if (units.length < 2) continue;
        sortable = true;
        const score = new Map(
          units.map((u) => [u.id, u.members.reduce((n, o) => n + (votes.get(o.id) ?? 0), 0)])
        );
        const nodes: TidyNode[] = units.map((u) => ({ id: u.id, ...u.rect }));
        const moves = movesTo(units, tidyUp(nodes, { rank: (id) => score.get(id) ?? 0 }));
        updates.push(...moves);
        count += units.reduce((n, u) => n + u.members.length, 0);
      }
      if (!sortable) {
        sayBoardNote("Nothing to sort: too few stickies");
        return;
      }
      if (updates.length === 0) {
        sayBoardNote("Already in vote order");
        return;
      }
      const token = now.pushSnapshot();
      now.upsertMany(updates);
      now.log(CANVAS_ACTIONS.OBJECTS_MOVED, { count, action: "sort-by-votes" });
      now.onUndoable?.(`Sorted ${countObjects(count)} by votes`, token ?? null);
    },
    []
  );

  const onDistribute = useCallback(
    (op: DistributeOp) => {
      if (readOnly) return;
      const units = alignUnits(selection, objectsById);
      if (!units) {
        sayBoardNote("Nothing to space out: one frame holds it all");
        return;
      }
      if (units.length < 3) return;
      const targets = unitTargets(units);
      const updates = unitMoves(units, distributeFn(targets, op));
      if (updates.length === 0) {
        // Nothing moved: no undo step, and a word on why. A pile that
        // overlaps (silent writing's) has no room to space out; Tidy up
        // is what it needs. Rects that don't overlap but are lined up the
        // other way (a column spaced across) have no room that way.
        if (distributeHasRoom(targets, op)) {
          sayBoardNote("Already evenly spaced");
        } else {
          const ids = [...selection];
          const why = anyOverlap(targets)
            ? "No room to space these out: they overlap"
            : `No room to space these ${op === "distribute-h" ? "across" : "down"}`;
          sayBoardNote(why, {
            label: "Tidy up instead",
            name: "Tidy up instead",
            onClick: () => tidyIds(ids),
          });
        }
        return;
      }
      pushSnapshot();
      upsertMany(updates);
      log(CANVAS_ACTIONS.OBJECTS_MOVED, { count: updates.length, action: op });
    },
    [selection, objectsById, upsertMany, log, pushSnapshot, readOnly, tidyIds]
  );

  return { onAlign, onDistribute, onTidyUp, sortByVotes };
}
