/**
 * What this client knows was deleted from its board while the page is
 * open, by whoever: each object's tombstone, its last copy one version on.
 *
 * A teammate whose laptop slept meanwhile still holds the object, and its
 * heartbeat lists it. Nobody remembered the deletion, so everyone took the
 * id for one they were missing, asked for it, and it came back on every
 * board. Now a copy left over from before the deletion is passed by
 * (diff-sync's mergeInbound), and whoever holds it is told of the removal
 * again (use-canvas-room).
 *
 * Only a left-over copy is. An Undo writes the object one version on, as
 * the tombstone is, and a teammate's edit the deletion never saw is as
 * new: both are taken as ever. An earlier version of the board put back,
 * or a live board's card made again under its own id, may start from a
 * lower version, so the time of writing tells them; and the client that
 * writes one lifts it to where its deletion left off, past every old copy.
 *
 * Pure: no React, no store.
 */
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { MAX_VERSION, neverFlat } from "./object-validator";

/** Most deletions kept: the oldest go first. */
const MOST_KEPT = 2_000;

/**
 * `o` with nothing heavy or readable in it: no picture, drawing, table or
 * words. A guest who joins later is told of the deletion too (use-canvas-
 * room), and what was deleted before they came isn't theirs to read.
 */
function emptied(o: WhiteboardObject): WhiteboardObject {
  const out = { ...neverFlat(o) };
  if ("content" in out && out.content) out.content = "";
  if ("label" in out && out.label) out.label = "";
  delete out.tags;
  delete out.stamps;
  delete out.createdByName;
  switch (out.type) {
    case "image":
      out.src = "";
      delete out.alt;
      break;
    case "embed":
      out.src = "";
      break;
    case "freehand":
      out.points = [];
      delete out.pressures;
      break;
    case "table":
      out.rows = [];
      delete out.columnFractions;
      delete out.cellColors;
      break;
    case "card":
      out.title = "";
      delete out.description;
      delete out.assignee;
      break;
    case "kanban":
      delete out.columnLabels;
      break;
    case "voting":
      out.question = "";
      out.options = [];
      out.votes = {};
      break;
    case "mindMapNode":
      out.text = "";
      break;
  }
  return out;
}

/**
 * A removed object's last copy, one version on and written now: sent in
 * the removal's own patch, it makes the sender the object's last writer
 * on every receiver, whose ownership check then takes the removal. It
 * goes in the same breath as it comes, so nobody sees it: it carries no
 * picture, drawing, table or words, whose weight could keep the whole
 * message from arriving. Never older than the copy, whose writer's clock
 * may run ahead of this one (fromBefore).
 */
export function tombstone(copy: WhiteboardObject, at: string): WhiteboardObject {
  return {
    ...emptied(copy),
    version: Math.min(copy.version + 1, MAX_VERSION),
    updatedAt: copy.updatedAt && copy.updatedAt > at ? copy.updatedAt : at,
  };
}

/** Whether `o` is a copy from before the deletion `last` is the tombstone of, nothing done to it since. */
export function fromBefore(o: WhiteboardObject, last: WhiteboardObject): boolean {
  return o.version < last.version && (o.updatedAt ?? "") <= last.updatedAt;
}

export interface DeletedObjects {
  /** Remember a deletion by its tombstone. */
  note(last: WhiteboardObject): void;
  /** Whether `o`, which the board hasn't got, is a copy from before its deletion. */
  isLeftOver(o: WhiteboardObject): boolean;
  /** Those of `board`'s objects under the version they were deleted at, lifted to it. */
  lifted(board: readonly WhiteboardObject[]): WhiteboardObject[];
  /** The tombstones of `ids`, or every one. */
  tombstones(ids?: readonly string[]): WhiteboardObject[];
}

export function createDeletedObjects(): DeletedObjects {
  const byId = new Map<string, WhiteboardObject>();
  return {
    note(last) {
      const was = byId.get(last.id);
      const kept = emptied(last);
      // Deleted again, after coming back from a lower version.
      if (was && was.version > kept.version) kept.version = was.version;
      if (was && was.updatedAt > kept.updatedAt) kept.updatedAt = was.updatedAt;
      byId.delete(last.id);
      byId.set(last.id, kept);
      if (byId.size > MOST_KEPT) byId.delete(byId.keys().next().value as string);
    },
    isLeftOver(o) {
      const last = byId.get(o.id);
      return !!last && fromBefore(o, last);
    },
    lifted(board) {
      if (byId.size === 0) return [];
      return board.flatMap((o) => {
        const last = byId.get(o.id);
        return last && o.version < last.version ? [{ ...o, version: last.version }] : [];
      });
    },
    tombstones(ids) {
      if (!ids) return Array.from(byId.values());
      return ids.flatMap((id) => byId.get(id) ?? []);
    },
  };
}
