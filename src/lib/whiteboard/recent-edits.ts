import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { sameStored } from "@/lib/utils/put-back";

/**
 * Two people changing different things about one object at the same moment.
 *
 * A patch carries whole objects and the later version wins (diff-sync), so
 * while Karim drags a note, each of his patches also carries the note's
 * words as he has them. Mona's new words, sent a moment before he had them,
 * lost to his next frame, on every screen, hers too. Here each person's
 * room remembers what it just changed and what it was before. A patch that
 * wins, but still has one of those old values, came from someone who hadn't
 * seen the change: it takes the rest of the patch and keeps its own value,
 * and says so to the room with the next version.
 *
 * A teammate who had seen the change and really did put the old value back
 * within that moment looks the same. The moment is short for that.
 */

/** How long a change of mine may still be news to a teammate, ms. */
export const RECENT_EDIT_MS = 1_500;

/** The object's own bookkeeping, and what merges by its own rules (ballots, stamps, dots, a private note's writer). */
const NOT_KEPT = new Set([
  "id",
  "boardId",
  "type",
  "version",
  "updatedAt",
  "updatedBy",
  "createdAt",
  "createdBy",
  "createdByName",
  "stamps",
  "dotVotes",
  "privateBy",
]);

/** A widget's state is one thing: its clock, or its round, whoever set it last. */
const WHOLE = new Set<WhiteboardObject["type"]>(["timer", "voting"]);

interface FieldEdit {
  mine: unknown;
  /** What it was before, as a teammate may still have it. */
  past: { value: unknown; at: number }[];
}

export interface RecentEdits {
  /** This person changed `before` to `after`. */
  note(before: WhiteboardObject, after: WhiteboardObject, now: number): void;
  /**
   * `incoming` is about to replace this screen's `local`: a copy of it with
   * what this person changed that its sender hadn't seen, or null when
   * there's nothing to keep.
   */
  keep(
    incoming: WhiteboardObject,
    local: WhiteboardObject | undefined,
    now: number
  ): WhiteboardObject | null;
  clear(): void;
}

type Fields = Record<string, unknown>;

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  return sameStored(a, b);
}

export function createRecentEdits(): RecentEdits {
  const byId = new Map<string, Map<string, FieldEdit>>();

  const prune = (now: number) => {
    byId.forEach((fields, id) => {
      fields.forEach((edit, key) => {
        edit.past = edit.past.filter((p) => now - p.at <= RECENT_EDIT_MS);
        if (edit.past.length === 0) fields.delete(key);
      });
      if (fields.size === 0) byId.delete(id);
    });
  };

  return {
    note(before, after, now) {
      prune(now);
      if (WHOLE.has(after.type) || before.type !== after.type) return;
      const was = before as unknown as Fields;
      const is = after as unknown as Fields;
      for (const key of Array.from(new Set([...Object.keys(was), ...Object.keys(is)]))) {
        if (NOT_KEPT.has(key) || same(was[key], is[key])) continue;
        let fields = byId.get(after.id);
        if (!fields) byId.set(after.id, (fields = new Map()));
        const edit = fields.get(key) ?? { mine: undefined, past: [] };
        edit.mine = is[key];
        edit.past.push({ value: was[key], at: now });
        fields.set(key, edit);
      }
    },
    keep(incoming, local, now) {
      const fields = byId.get(incoming.id);
      if (!fields || !local || local.type !== incoming.type) return null;
      const theirs = incoming as unknown as Fields;
      const ours = local as unknown as Fields;
      let kept: Fields | null = null;
      fields.forEach((edit, key) => {
        if (same(theirs[key], edit.mine) || !same(ours[key], edit.mine)) return;
        const stale = edit.past.some(
          (p) => now - p.at <= RECENT_EDIT_MS && same(p.value, theirs[key])
        );
        if (!stale) return;
        kept ??= { ...theirs };
        if (edit.mine === undefined) delete kept[key];
        else kept[key] = edit.mine;
      });
      return kept as unknown as WhiteboardObject | null;
    },
    clear: () => byId.clear(),
  };
}
