"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { describeSelection } from "@/lib/whiteboard/search";

// One message for the board's sr-only live region from outside
// WhiteboardCanvas (the phone's status slot, later): it reads in place of
// the selection's description until the selection changes. Nothing calls
// it yet, so the region says exactly what it said before.
let announcement: { text: string; seq: number } | null = null;
let seq = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Says `text` once through the open board's live region. */
export function announceOnBoard(text: string): void {
  seq += 1;
  announcement = { text, seq };
  listeners.forEach((listener) => listener());
}

/**
 * The text of the board's live region (role="status").
 *
 * Spoken selection: objects are pointer surfaces, not focus targets —
 * Tab moves the selection while focus stays on the board — so without a
 * live region a screen-reader user hears nothing as they cycle (WCAG
 * 4.1.2). Drags rebuild the string but leave its text unchanged, so they
 * don't re-announce. A message from announceOnBoard replaces it until the
 * selection's description next changes.
 */
export function useBoardAnnouncer(
  selection: readonly string[],
  objectsById: ReadonlyMap<string, WhiteboardObject>
): string {
  const selectionText = useMemo(
    () =>
      describeSelection(
        selection.map((id) => objectsById.get(id)).filter((o): o is WhiteboardObject => !!o)
      ),
    [selection, objectsById]
  );
  const latest = useSyncExternalStore(
    subscribe,
    () => announcement,
    () => null
  );
  // The announcement count when the selection's text last changed: only
  // a message sent after that is newer than what the selection says.
  const [mark, setMark] = useState(() => ({ text: selectionText, seq }));
  if (mark.text !== selectionText) setMark({ text: selectionText, seq });
  return latest && latest.seq > mark.seq ? latest.text : selectionText;
}
