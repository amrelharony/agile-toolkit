"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { MindMapAction } from "./use-mind-map-structural";

/**
 * What the open editor offers the edit bar (components/edit-accessory-bar)
 * beyond Done: bold and italic for rich text, a mind-map node's moves, a
 * table cell's. Each editor that has some puts them here while it's
 * mounted; Done needs none (every editor finishes as it loses focus).
 */
export interface EditSession {
  /** Bold and italic, in rich text (a sticky's, a text box's). */
  rich?: { toggle: (mark: "bold" | "italic") => void };
  /** A mind-map node's Child, Sibling and Promote, with what's typed so far. */
  mindMap?: { run: (action: MindMapAction) => void };
  /** A table cell's: the previous or next cell, or a new row below. */
  table?: { move: (dir: "prev" | "next") => void; addRow: () => void };
  /**
   * A sticky's Next: keeps what's typed and opens a new sticky below it,
   * its editor taking the keyboard over in the same tap (a touch keyboard
   * has no Tab).
   */
  next?: () => void;
}

/** The marks on at the rich editor's selection now, for B and I's pressed state. */
export interface EditMarks {
  bold: boolean;
  italic: boolean;
}

const NO_MARKS: EditMarks = { bold: false, italic: false };

export const useEditSessionStore = create<{ session: EditSession | null; marks: EditMarks }>(
  () => ({ session: null, marks: NO_MARKS })
);

/** The marks at the rich editor's selection, as it changes. */
export function setEditMarks(marks: EditMarks): void {
  const now = useEditSessionStore.getState().marks;
  if (now.bold !== marks.bold || now.italic !== marks.italic) {
    useEditSessionStore.setState({ marks });
  }
}

/**
 * Puts `session` up for the edit bar while the calling editor is mounted
 * (and it's not null). Pass one that keeps its identity (useMemo), or it
 * goes up again on every render.
 */
export function useEditSession(session: EditSession | null): void {
  useEffect(() => {
    if (!session) return;
    useEditSessionStore.setState({ session, marks: NO_MARKS });
    return () => {
      if (useEditSessionStore.getState().session === session) {
        useEditSessionStore.setState({ session: null, marks: NO_MARKS });
      }
    };
  }, [session]);
}
