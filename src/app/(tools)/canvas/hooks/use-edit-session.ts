"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { MindMapAction } from "./use-mind-map-structural";

export type RichMark = "bold" | "italic" | "strike";
export type RichList = "bullet" | "numbered";

/** What a rich editor does for its bar, at its selection, keeping focus. */
export interface RichEdit {
  toggle: (mark: RichMark) => void;
  /** Turns the lines selected into that list, or back. */
  list: (kind: RichList) => void;
  /** Links what's selected (with nothing selected, types the address in), or takes the link off. */
  link: (href: string | null) => void;
  /** Focus back in the text. */
  focus: () => void;
  /** Ends the edit, keeping what was typed. */
  finish: () => void;
}

/**
 * What the open editor offers the edit bar (components/edit-accessory-bar)
 * and the format bar (components/format-bar) beyond Done: rich text's
 * formatting, a mind-map node's moves, a
 * table cell's. Each editor that has some puts them here while it's
 * mounted; Done needs none (every editor finishes as it loses focus).
 */
export interface EditSession {
  /** Rich text's formatting (a sticky's, a text box's). */
  rich?: RichEdit;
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

/** What's on at the rich editor's selection now, for its buttons' pressed state. */
export interface EditMarks {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  list: RichList | null;
  /** The link's address, or null. */
  link: string | null;
}

const NO_MARKS: EditMarks = { bold: false, italic: false, strike: false, list: null, link: null };

export const useEditSessionStore = create<{
  session: EditSession | null;
  marks: EditMarks;
  /** The format bar shows the link's address to type (its Link button, Ctrl+K). */
  linkField: boolean;
}>(() => ({ session: null, marks: NO_MARKS, linkField: false }));

export const openLinkField = (): void => useEditSessionStore.setState({ linkField: true });
export const closeLinkField = (): void => useEditSessionStore.setState({ linkField: false });

/** The marks at the rich editor's selection, as it changes. */
export function setEditMarks(marks: EditMarks): void {
  const now = useEditSessionStore.getState().marks;
  const keys = Object.keys(marks) as (keyof EditMarks)[];
  if (keys.some((key) => now[key] !== marks[key])) useEditSessionStore.setState({ marks });
}

/**
 * Puts `session` up for the edit bar while the calling editor is mounted
 * (and it's not null). Pass one that keeps its identity (useMemo), or it
 * goes up again on every render.
 */
export function useEditSession(session: EditSession | null): void {
  useEffect(() => {
    if (!session) return;
    useEditSessionStore.setState({ session, marks: NO_MARKS, linkField: false });
    return () => {
      if (useEditSessionStore.getState().session === session) {
        useEditSessionStore.setState({ session: null, marks: NO_MARKS, linkField: false });
      }
    };
  }, [session]);
}
