/**
 * A copy of a whole board: a new board that holds the same things in the
 * same places.
 *
 * What it doesn't take, and why:
 * - The comments, the votes on the stickies and those in a vote: they are
 *   about the original. A vote starts again, as one from a template does.
 * - The session (its owner, its settings): whoever runs the copy starts one.
 * - A teammate's private notes (lib/whiteboard/private-writing): not the
 *   copier's to read, so not theirs to copy.
 * - A live board's own cards: the copy of the live board builds its own.
 */

import type { Whiteboard, WhiteboardObject } from "@/lib/stores/workspace-types";
import { duplicateObjects } from "@/lib/whiteboard/clipboard";
import type { ObjectAuthor } from "@/lib/whiteboard/object-author";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";
import { liveContainerOf } from "./live-board-ids";
import { withoutLiveChildren } from "./live-boards";
import { restickCopy } from "@/lib/whiteboard/stuck-line";

/** "Retro copy", then "Retro copy 2": never a name another board has. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/ copy(?: \d+)?$/, "") || name;
  const names = new Set(taken);
  let next = `${base} copy`;
  for (let n = 2; names.has(next); n++) next = `${base} copy ${n}`;
  return next;
}

export function copyOfBoard(
  board: Whiteboard,
  boardObjects: readonly WhiteboardObject[],
  { id, name, now, author }: { id: string; name: string; now: string; author: ObjectAuthor | null }
): { board: Whiteboard; objects: WhiteboardObject[] } {
  const readable = boardObjects.filter((o) => !isHiddenFrom(o, author?.id));
  const originals = withoutLiveChildren(readable);
  const copies = duplicateObjects(originals, id, author, 0);

  const copyOf = new Map(originals.map((o, i) => [o.id, copies[i].id]));
  const byId = new Map(boardObjects.map((o) => [o.id, o]));
  // A live board's card has the id its board gives it, on the copy too.
  const onCopy = (original: string): string | undefined => {
    const own = copyOf.get(original);
    if (own) return own;
    const live = liveContainerOf(original, byId);
    const liveCopy = live && copyOf.get(live.id);
    return liveCopy ? liveCopy + original.slice(live.id.length) : undefined;
  };

  const objects = copies.flatMap((copy, i) => {
    const o = originals[i];
    const next = { ...copy };
    if (o.frameId) next.frameId = onCopy(o.frameId);
    restickCopy(next, onCopy);
    if (next.type === "connector" && o.type === "connector") {
      const fromId = onCopy(o.fromId);
      const toId = onCopy(o.toId);
      // To something that isn't on the copy: an arrow to nowhere.
      if (!fromId || !toId) return [];
      next.fromId = fromId;
      next.toId = toId;
    }
    if (next.type === "voting") {
      next.votes = {};
      next.revealed = false;
      delete next.round;
    }
    return [next];
  });

  const copied: Whiteboard = { ...board, id, name, createdAt: now, updatedAt: now };
  delete copied.session;
  return { board: copied, objects };
}
