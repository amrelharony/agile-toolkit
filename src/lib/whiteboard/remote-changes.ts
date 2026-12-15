import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Teammates' changes as they land on this screen, for whoever must tell
 * them from this person's own: the canvas's undo takes back only this
 * person's last change and keeps what a teammate did since
 * (C/use-undo-stack). The canvas room (use-canvas-room) notes every merge
 * of peers' patches here, cascades included (a removed frame's notes, a
 * connector that went with its end).
 */

/** One object a teammate's patch changed: as it was, as it is (either missing: made, or gone). */
export interface RemoteObjectChange {
  id: string;
  before?: WhiteboardObject;
  after?: WhiteboardObject;
  /** The teammate's id (a patch's `by`), when it is known. */
  by?: string;
}

export interface RemoteChange {
  boardId: string;
  changes: readonly RemoteObjectChange[];
}

type Listener = (change: RemoteChange) => void;

const listeners = new Set<Listener>();

/** Tell the listeners what a merge of peers' patches changed on `boardId`. */
export function noteRemoteChange(change: RemoteChange): void {
  if (change.changes.length === 0) return;
  listeners.forEach((listener) => listener(change));
}

/** Hear every teammate's change as it lands; returns the way to stop. */
export function onRemoteChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * What changed between two copies of a board (`before`, `after`): the
 * objects made, changed (another version) or gone. `by` names who did it,
 * per object, when it can.
 */
export function boardChanges(
  before: readonly WhiteboardObject[],
  after: readonly WhiteboardObject[],
  by: (id: string, after: WhiteboardObject | undefined) => string | undefined
): RemoteObjectChange[] {
  const was = new Map(before.map((o) => [o.id, o]));
  const out: RemoteObjectChange[] = [];
  for (const o of after) {
    const prev = was.get(o.id);
    was.delete(o.id);
    if (prev && prev.version === o.version) continue;
    out.push({ id: o.id, before: prev, after: o, by: by(o.id, o) });
  }
  was.forEach((prev, id) => out.push({ id, before: prev, by: by(id, undefined) }));
  return out;
}
