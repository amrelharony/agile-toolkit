"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { controlOwnsKey, isInsideScope, isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { isInlineEditable } from "./use-contextual-shortcuts";

/**
 * Whether `e` types something: a character, or the start of one (a dead
 * key, an input method's). Not Space, which holds the board to pan, nor
 * a chord. AltGr is Ctrl+Alt on Windows and types "@" and "€", so it
 * counts, and so does an Arabic keyboard's "لا", two letters on one key.
 */
export function isTypingKey(e: KeyboardEvent): boolean {
  if (e.metaKey) return false;
  if ((e.ctrlKey || e.altKey) && !e.getModifierState?.("AltGraph")) return false;
  if (e.key === " ") return false;
  // A key that types nothing has an English name ("Enter").
  if (e.key.charCodeAt(0) > 0x7f) return true;
  return e.key.length === 1 || e.key === "Dead" || e.key === "Process";
}

/**
 * Typing straight after placing a shape, a vote or another object with
 * text goes into it, as it does into a sticky or a text box, which open
 * for typing by themselves. A shape is as often only drawn, so it is left
 * selected with its handles: Delete, the arrows and Enter act on it. But
 * its first typed letters used to be read as single-key shortcuts, so
 * "Review" armed the Rectangle, then the Triangle, and wrote nothing.
 *
 * Only for what was just placed: once the selection moves, anything is
 * pressed, or it's been edited (Enter), letters are shortcuts again, on a
 * selected shape too.
 *
 * Returns the call that says `id` was just placed.
 */
export function useTypeAfterPlacing(params: {
  selection: readonly string[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  editingObjectId: string | null;
  setEditingObjectId: (id: string | null) => void;
  readOnly: boolean;
  /** The focusable board element (role="application"). */
  viewportRef: RefObject<HTMLElement | null>;
}): (id: string) => void {
  const latest = useRef(params);
  latest.current = params;
  const placedRef = useRef<string | null>(null);

  // Opened by Enter, its words are written: a letter after Esc would open
  // it again with them all selected, and type over them.
  const { editingObjectId } = params;
  useEffect(() => {
    if (editingObjectId !== null) placedRef.current = null;
  }, [editingObjectId]);

  useEffect(() => {
    const onPress = () => {
      placedRef.current = null;
    };
    const onKey = (e: KeyboardEvent) => {
      const id = placedRef.current;
      if (id === null || !isTypingKey(e)) return;
      const now = latest.current;
      if (isTextEntryTarget(e.target) || !isInsideScope(e.target, now.viewportRef.current)) return;
      if (controlOwnsKey(e.target, e.key)) return;
      placedRef.current = null;
      if (now.readOnly || now.editingObjectId !== null) return;
      if (now.selection.length !== 1 || now.selection[0] !== id) return;
      const obj = now.objectsById.get(id);
      if (!obj || obj.locked || !isInlineEditable(obj)) return;
      // The editor is in the page and focused before this returns, so the
      // key's own default types its character there: accents, input methods
      // and every keyboard layout come out as they should.
      flushSync(() => now.setEditingObjectId(id));
      // The character is text now, not a tool's shortcut.
      e.stopPropagation();
    };
    // Capture on window: ahead of the board's shortcuts, and of the press
    // that places the next object.
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  return useCallback((id: string) => {
    placedRef.current = id;
  }, []);
}
