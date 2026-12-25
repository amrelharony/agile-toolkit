"use client";

import { useCallback, useEffect, useRef } from "react";

type Ref = (el: HTMLElement | null) => void;

/**
 * Focus that comes back after an in-place edit, for lists where the parent
 * keeps which row is open (`editing: id | null`).
 *
 * Save, Cancel and Escape unmount the editor, and the element that had
 * focus goes with it, so a keyboard user was dropped on the page body. Each
 * row registers the control that opened it (`ref={refFor("edit:" + id)}`);
 * closing the editor calls `returnTo` with that key, and after the next
 * render focus moves to it, now back on screen. `useInlineEdit` does the
 * same for a single item. A key that isn't on screen after that render
 * (the row moved to another meeting, say) is dropped, never kept for later.
 *
 * With `keepPlace`, for a control that can be a screen away from the one
 * pressed, the page scrolls to it for a keyboard only: after a tap or a click
 * it stays by what was pressed, next to the next one to press. A <select> is
 * then not focused at all: the arrow keys someone with a mouse scrolls by
 * would change it, out of sight.
 */
export function useReturnFocus() {
  const targets = useRef(new Map<string, HTMLElement>());
  // One ref callback per key, so React attaches it on mount and detaches it
  // on unmount only, not on every render.
  const refs = useRef(new Map<string, Ref>());
  const pending = useRef<{ key: string; keepPlace: boolean } | null>(null);
  // Read from the events, as Chrome gives a tapped <select> :focus-visible too.
  const byPointer = useRef(false);

  useEffect(() => {
    const onPointer = () => {
      byPointer.current = true;
    };
    const onKey = () => {
      byPointer.current = false;
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);

  // After every render: cheap, and it catches the one where the row came back.
  useEffect(() => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    const el = targets.current.get(next.key);
    if (!next.keepPlace || !byPointer.current) el?.focus();
    else if (!(el instanceof HTMLSelectElement)) el?.focus({ preventScroll: true });
  });

  const refFor = useCallback((key: string): Ref => {
    let ref = refs.current.get(key);
    if (!ref) {
      ref = (el) => {
        if (el) targets.current.set(key, el);
        else targets.current.delete(key);
      };
      refs.current.set(key, ref);
    }
    return ref;
  }, []);

  const returnTo = useCallback((key: string, { keepPlace = false } = {}) => {
    pending.current = { key, keepPlace };
  }, []);

  return { refFor, returnTo };
}

export type RefFor = (key: string) => Ref;
