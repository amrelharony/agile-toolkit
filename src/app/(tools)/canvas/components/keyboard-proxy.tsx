"use client";

import { useEffect, useState } from "react";
import { useCanvasStore } from "../use-canvas-store";
import {
  KEYBOARD_PROXY_ATTR,
  proxyLetGo,
  registerKeyboardProxy,
  releaseKeyboardProxy,
  typeInto,
} from "../hooks/use-edit-on-touch";
import { BoardSurface } from "./board-portal-host";

/**
 * The hidden field beginTouchEdit focuses in a finger's tap, so a touch
 * screen's keyboard comes up as an object's editor opens (see
 * hooks/use-edit-on-touch). One per board, in its portal host.
 *
 * It is a real, focusable field (not display:none, which can't take
 * focus), 16 px so iOS doesn't zoom in, and out of sight: 1 px, clear,
 * pinned at the top of the screen, where iOS has no reason to scroll to
 * it. It is out of the tab order and hidden from screen readers; the
 * editor that takes focus from it is what they read.
 */
export function KeyboardProxy() {
  // A state, not a ref: the field mounts once the portal host is in.
  const [el, setEl] = useState<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!el) return;
    const unregister = registerKeyboardProxy(el);
    // The editor took focus (or something else did): what was typed into
    // the proxy goes on into it, once it has put its selection where it
    // wants it (each editor selects its text as it opens, so the first
    // keys typed replace it, as with a mouse).
    const onBlur = (e: FocusEvent) => {
      proxyLetGo();
      const text = el.value;
      el.value = "";
      if (!text) return;
      const next = e.relatedTarget;
      setTimeout(() => {
        const field = document.activeElement;
        if (field && field !== el && (next === null || field === next)) typeInto(field, text);
      }, 0);
    };
    el.addEventListener("blur", onBlur);
    // An edit that ends before its editor takes focus (a locked table, a
    // commit as the next edit opens) lets the keyboard go. Checked after
    // the update that ended it, so an edit handed straight on to another
    // object (null, then its id) keeps it.
    const unsubscribe = useCanvasStore.subscribe((s, prev) => {
      if (s.editingObjectId !== null || prev.editingObjectId === null) return;
      queueMicrotask(() => {
        if (useCanvasStore.getState().editingObjectId === null) releaseKeyboardProxy();
      });
    });
    return () => {
      el.removeEventListener("blur", onBlur);
      unsubscribe();
      unregister();
    };
  }, [el]);

  return (
    <BoardSurface>
      <textarea
        ref={setEl}
        {...{ [KEYBOARD_PROXY_ATTR]: "" }}
        aria-hidden="true"
        tabIndex={-1}
        autoComplete="off"
        data-own-font=""
        // Return before the editor is up does nothing: the editor decides
        // what Return does (a new line, or done).
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
          else if (e.key === "Escape") releaseKeyboardProxy();
        }}
        data-canvas-export-ignore="true"
        className="pointer-events-none fixed left-0 top-0 h-px w-px resize-none overflow-hidden border-0 bg-transparent p-0 opacity-0"
        style={{ fontSize: 16, caretColor: "transparent" }}
      />
    </BoardSurface>
  );
}
