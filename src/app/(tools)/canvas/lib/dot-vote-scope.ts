import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import type { DotVoteScope } from "@/lib/whiteboard/dot-vote";
import { frameMembers, isHoldingFrame } from "./frame-membership";

/**
 * Which stickies a dot vote covers (Canvas round 2, PR 15), worked out on
 * each client from the board as it is now, so it follows the board: a
 * sticky put into a frame the vote covers joins it, one taken out leaves.
 * Pure.
 */

/**
 * PR 16's mark on a sticky written while private writing is on: its
 * writer's room id. Read here before that PR adds it to the sticky's type.
 */
function privateAuthor(o: WhiteboardSticky): string | null {
  const by = (o as WhiteboardSticky & { privateBy?: unknown }).privateBy;
  return typeof by === "string" && by.length > 0 ? by : null;
}

/** Someone else's private sticky ("Writing…"): out of every dot vote. */
export function othersPrivate(o: WhiteboardSticky, me: string): boolean {
  const by = privateAuthor(o);
  return by !== null && by !== me;
}

const votable = (o: WhiteboardObject | undefined, me: string): o is WhiteboardSticky =>
  !!o && o.type === "sticky" && !othersPrivate(o, me);

/** Each sticky's frame by id, as frame membership has it (lib/frame-membership). */
function stickyFrames(
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>
): Map<string, string> {
  const out = new Map<string, string>();
  frameMembers(objects, byId).forEach((members, frameId) => {
    for (const o of members) if (o.type === "sticky") out.set(o.id, frameId);
  });
  return out;
}

/**
 * The stickies `scope` covers on the board now, by id, for `me` (their
 * room id):
 *
 * - selection: the stickies it named that are still on the board;
 * - frames: the stickies those frames hold, by frame membership (the
 *   frame its centre is in, the topmost where they overlap); one that
 *   membership puts in no frame counts by its `frameId`, which a frame
 *   turned since (holding nothing) leaves it;
 * - board: every sticky.
 *
 * Never someone else's private sticky: its text is hidden until reveal.
 */
export function resolveDotVoteScope(
  scope: DotVoteScope,
  objects: readonly WhiteboardObject[],
  me: string,
  byId: ReadonlyMap<string, WhiteboardObject> = new Map(objects.map((o) => [o.id, o]))
): Set<string> {
  const out = new Set<string>();
  if (scope.kind === "selection") {
    for (const id of scope.ids) if (votable(byId.get(id), me)) out.add(id);
    return out;
  }
  if (scope.kind === "board") {
    for (const o of objects) if (votable(o, me)) out.add(o.id);
    return out;
  }
  const frames = new Set(scope.ids);
  const inFrame = stickyFrames(objects, byId);
  for (const o of objects) {
    if (!votable(o, me)) continue;
    const frame = inFrame.get(o.id) ?? o.frameId;
    if (frame !== undefined && frames.has(frame)) out.add(o.id);
  }
  return out;
}

/** What a new dot vote can cover, from the selection: its sheet's choices. */
export interface DotVoteScopeChoices {
  /** Two or more stickies selected: those. */
  selection: { ids: string[]; count: number } | null;
  /** Frames selected, or the frames the selected stickies are in, holding stickies. */
  frames: { ids: string[]; count: number; names: string[] } | null;
  board: { count: number };
}

/** The sheet's choices for `selection` on `objects`, for `me`. */
export function dotVoteScopeChoices(
  selection: readonly string[],
  objects: readonly WhiteboardObject[],
  me: string,
  byId: ReadonlyMap<string, WhiteboardObject> = new Map(objects.map((o) => [o.id, o]))
): DotVoteScopeChoices {
  const stickies = selection.filter((id) => votable(byId.get(id), me));
  const inFrame = stickyFrames(objects, byId);
  const frameIds: string[] = [];
  const addFrame = (id: string | undefined) => {
    if (id && !frameIds.includes(id) && isHoldingFrame(byId.get(id))) frameIds.push(id);
  };
  for (const id of selection) {
    const o = byId.get(id);
    if (isHoldingFrame(o)) addFrame(o.id);
    else if (o?.type === "sticky") addFrame(inFrame.get(o.id));
  }
  const framed =
    frameIds.length > 0
      ? resolveDotVoteScope({ kind: "frames", ids: frameIds }, objects, me, byId)
      : new Set<string>();
  const names = frameIds.map((id) => {
    const f = byId.get(id);
    return (f?.type === "frame" && f.label.trim()) || "Untitled frame";
  });
  return {
    selection: stickies.length >= 2 ? { ids: stickies, count: stickies.length } : null,
    frames: framed.size > 0 ? { ids: frameIds, count: framed.size, names } : null,
    board: { count: resolveDotVoteScope({ kind: "board", ids: [] }, objects, me, byId).size },
  };
}

/**
 * `ids` (stickies) by the frame each is in now, loose ones together: Sort
 * by votes lays each lot out where it is, so a frame's stickies stay in
 * their frame.
 */
export function stickiesByFrame(
  ids: Iterable<string>,
  objects: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject> = new Map(objects.map((o) => [o.id, o]))
): string[][] {
  const inFrame = stickyFrames(objects, byId);
  const lots = new Map<string, string[]>();
  for (const id of Array.from(ids)) {
    const key = inFrame.get(id) ?? "";
    const lot = lots.get(key);
    if (lot) lot.push(id);
    else lots.set(key, [id]);
  }
  return Array.from(lots.values());
}
