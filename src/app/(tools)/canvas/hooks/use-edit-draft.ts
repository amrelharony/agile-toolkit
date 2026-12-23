"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "../use-canvas-store";

/**
 * What's being typed is saved as it goes, not only as the edit ends.
 *
 * A phone closes a tab in the background without a word, and what was in
 * an open editor went with it. Teammates saw a blank note until it was
 * done. So while an editor is open, its text goes to the board every
 * DRAFT_EVERY_MS it changed, and at once as the page is hidden or closed:
 * onSaveDraft writes it as part of the one edit (one undo step, one line
 * of activity, both the commit's: use-object-interactions).
 */
export const DRAFT_EVERY_MS = 700;

/** With nothing typed for this long, teammates may write here again, ms. */
export const TYPING_IDLE_MS = 20_000;

/** The open editor's text now, as its commit would hand it over; null while nothing's been typed. */
type ReadDraft = () => string | null;

let source: ReadDraft | null = null;

/** Offers the calling editor's text for drafts while it's mounted. `read` keeps its identity. */
export function useDraftSource(read: ReadDraft): void {
  useEffect(() => {
    source = read;
    return () => {
      if (source === read) source = null;
    };
  }, [read]);
}

export function useEditDraft(params: {
  editingObjectId: string | null;
  onSaveDraft: (id: string, text: string) => void;
  /** The object this person is typing in, for their teammates; null once they aren't. */
  onTyping: (id: string | null) => void;
}): void {
  const { editingObjectId: id } = params;
  const paramsRef = useRef(params);
  paramsRef.current = params;

  useEffect(() => {
    if (id === null) return;
    let last: string | null = null;
    let typedAt = Date.now();
    let told = true;
    paramsRef.current.onTyping(id);
    const tell = (typing: boolean) => {
      if (told === typing) return;
      told = typing;
      paramsRef.current.onTyping(typing ? id : null);
    };
    const save = () => {
      // The editor mounts after this; one that offers no text (a table's
      // cell, a kanban's column) saves as its edit ends.
      if (!source || useCanvasStore.getState().editingObjectId !== id) return;
      const text = source();
      if (text === null || text === last) return tell(Date.now() - typedAt < TYPING_IDLE_MS);
      last = text;
      typedAt = Date.now();
      tell(true);
      paramsRef.current.onSaveDraft(id, text);
    };
    const timer = setInterval(save, DRAFT_EVERY_MS);
    const onHidden = () => {
      if (document.visibilityState === "hidden") save();
    };
    // Before the store's own flush on the same events, which are heard on
    // the window: these are caught on their way there.
    document.addEventListener("visibilitychange", onHidden, true);
    window.addEventListener("pagehide", save, true);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHidden, true);
      window.removeEventListener("pagehide", save, true);
      paramsRef.current.onTyping(null);
    };
  }, [id]);
}
