"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { describeSelection } from "@/lib/whiteboard/search";

// One message for the board's sr-only live region from outside
// WhiteboardCanvas (the status slot, board-status-slot): it reads in place
// of the selection's description until the selection changes, or until
// clearBoardAnnouncement ends it.
let announcement: { text: string; seq: number } | null = null;
let seq = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Says `text` once through the open board's live region. The same words
 * again still change the region: a no-break space comes or goes at their
 * end, unheard. Otherwise a status that gave way to one with nothing to
 * say (a selection's count, the mic) leaves its words in the region, and
 * the same status coming back changes nothing there, so a screen reader
 * says nothing the second time.
 */
export function announceOnBoard(text: string): void {
  seq += 1;
  const before = announcement?.text ?? "";
  const again = text !== "" && before.replace(/\u00a0$/, "") === text;
  announcement = { text: again && !before.endsWith("\u00a0") ? `${text}\u00a0` : text, seq };
  listeners.forEach((listener) => listener());
}

/**
 * Ends what announceOnBoard said once its status has gone: the region goes
 * quiet (an empty message, not the selection's description, which hasn't
 * changed and needn't be heard again). Otherwise the old text stays in the
 * region, and the same status coming back (Pen on, Done, Pen on) changes
 * nothing there, so a screen reader says nothing the second time.
 */
export function clearBoardAnnouncement(): void {
  if (!announcement || announcement.text === "") return;
  announceOnBoard("");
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
  objectsById: ReadonlyMap<string, WhiteboardObject>,
  /** Who wrote the one sticky selected, where the board says so: said with it. */
  author: string | null = null,
  /** The dot-vote count the one sticky selected shows, where a vote covers it (describeObject). */
  votes?: number
): string {
  const selectionText = useMemo(
    () =>
      describeSelection(
        selection.map((id) => objectsById.get(id)).filter((o): o is WhiteboardObject => !!o),
        author,
        votes
      ),
    [selection, objectsById, author, votes]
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
  // The board goes, and what it said last goes with it: the next board
  // starts quiet, and a status standing there is said afresh.
  useEffect(
    () => () => {
      announcement = null;
    },
    []
  );
  return latest && latest.seq > mark.seq ? latest.text : selectionText;
}
