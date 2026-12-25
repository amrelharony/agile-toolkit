/**
 * A delete from one of the workspace's lists, with Undo.
 *
 * The store's own `remove…` actions do more than drop the row: they unpin
 * the canvas cards that pointed at it, and a workflow takes its steps along.
 * Undo gives all of that back, beside what was added or edited since.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { itemKey } from "@/lib/utils/put-back-doc";
import { putBackList } from "@/lib/utils/put-back-list";
import { undoable } from "@/lib/utils/undoable";

type RowList =
  | "hallucinations"
  | "redTeamFindings"
  | "hitlReviews"
  | "rlhfPairs"
  | "prompts"
  | "models"
  | "llmEvals"
  | "tokenSpend"
  | "vectorCollections"
  | "agentWorkflows"
  | "agentNodes"
  | "prioritizations"
  | "cynefinItems"
  | "staceyItems"
  | "oodaCycles"
  | "polarities"
  | "polarityPoles";

type Cards = readonly WhiteboardObject[] | undefined;

/** `now` with the cards a delete unpinned pinned again: each only while nothing else pinned it. */
function pinnedAgain(now: Cards, was: Cards, left: Cards): WhiteboardObject[] | null {
  const unpinned = new Map(
    (left ?? []).filter((o) => !o.sourceRef).map((o) => [o.id, true] as const)
  );
  const refs = new Map(
    (was ?? []).flatMap((o) => (o.sourceRef && unpinned.has(o.id) ? [[o.id, o.sourceRef]] : []))
  );
  if (refs.size === 0) return null;
  const at = new Date().toISOString();
  return (now ?? []).map((o) => {
    const sourceRef = refs.get(o.id);
    // version + updatedAt bump so peers accept the change (last write wins).
    return sourceRef && !o.sourceRef
      ? { ...o, sourceRef, version: o.version + 1, updatedAt: at }
      : o;
  });
}

/**
 * Runs `remove` (a store action) and offers Undo. `lists` are the ones it
 * takes rows from; `onUndone` runs after they are back.
 */
export function removeRowWithUndo({
  name,
  description,
  lists,
  remove,
  onUndone,
}: {
  /** What the row is called: its name, or the text it holds. */
  name: string;
  description?: string;
  lists: readonly RowList[];
  remove: () => void;
  onUndone?: () => void;
}): void {
  const was = useWorkspaceStore.getState();
  let left = was;
  undoable({
    label: `Deleted “${name.length > 40 ? `${cutText(name, 39)}…` : name}”`,
    description,
    apply: () => {
      remove();
      left = useWorkspaceStore.getState();
    },
    revert: () => {
      useWorkspaceStore.setState((now) => {
        const back = Object.fromEntries(
          lists.map((list) => [
            list,
            putBackList<unknown>(now[list] ?? [], was[list] ?? [], left[list] ?? [], itemKey),
          ])
        );
        const cards = pinnedAgain(
          now.whiteboardObjects,
          was.whiteboardObjects,
          left.whiteboardObjects
        );
        return cards ? { ...back, whiteboardObjects: cards } : back;
      });
      onUndone?.();
    },
  });
}
