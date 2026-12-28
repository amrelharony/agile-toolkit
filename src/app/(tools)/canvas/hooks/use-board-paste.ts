"use client";

import { useCallback, useEffect, useRef } from "react";
import { eventOrigin } from "@/lib/utils/deep-active";
import { extractImageFiles } from "@/lib/whiteboard/image-import";

/** What a paste brought, as the browser handed it over. */
export interface PasteGiven {
  text: string;
  images: File[];
}

/** How long Cmd+V waits for the browser's own paste, ms: it comes with the key. */
const PASTE_EVENT_MS = 80;
/** On a busy board it may come later, after the paste by hand: that one key pastes once. */
const LATE_MS = 2000;

const takesText = (el: Element | null | undefined): boolean =>
  !!el &&
  (el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    (el as HTMLElement).isContentEditable === true);

/**
 * Cmd+V on the board, and the browser's own Edit menu: what is pasted comes
 * with the browser's `paste` event, which holds the text and the pictures
 * without asking. Reading the clipboard by hand
 * (`navigator.clipboard`) makes Firefox and Safari ask first, with a button
 * or a bar of their own, for anything copied outside the page.
 *
 * Returns the keymap's Cmd+V: it lets the key through, and pastes by hand
 * (`paste()`) only where no such event follows.
 *
 * A paste into a field, or into an object's text, is left alone.
 */
export function useBoardPaste(params: {
  /** Pastes `given`, or what it reads from the clipboard by hand. */
  paste: (given?: PasteGiven) => void;
  readOnly: boolean;
}): () => false {
  const { readOnly } = params;
  const pasteRef = useRef(params.paste);
  pasteRef.current = params.paste;
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** When a key's paste was done by hand, until the next key. */
  const byHandAt = useRef(-Infinity);
  const stopWaiting = () => {
    if (waiting.current !== null) clearTimeout(waiting.current);
    waiting.current = null;
  };

  useEffect(() => stopWaiting, []);

  useEffect(() => {
    if (readOnly) return;
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || !e.clipboardData) return;
      if (takesText(eventOrigin(e) as Element | null) || takesText(document.activeElement)) return;
      const given: PasteGiven = {
        text: e.clipboardData.getData("text/plain"),
        images: extractImageFiles(e.clipboardData.items, e.clipboardData.files),
      };
      stopWaiting();
      e.preventDefault();
      const late = performance.now() - byHandAt.current < LATE_MS;
      byHandAt.current = -Infinity;
      if (!late) pasteRef.current(given);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [readOnly]);

  return useCallback(() => {
    stopWaiting();
    byHandAt.current = -Infinity;
    waiting.current = setTimeout(() => {
      waiting.current = null;
      byHandAt.current = performance.now();
      pasteRef.current();
    }, PASTE_EVENT_MS);
    return false;
  }, []);
}
