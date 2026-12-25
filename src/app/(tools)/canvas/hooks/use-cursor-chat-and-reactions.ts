"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isInsideScope, isShortcutKey, isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import { STAMPS } from "@/lib/whiteboard/stamps";

// Module-scope keymap for quick emoji reactions — hoisted out of the
// render path so the `EMOJI_KEYS` object isn't allocated on every render
// (and so the keydown effect's dependency tree doesn't need to list it).
const EMOJI_KEYS: Record<string, string> = Object.fromEntries(
  STAMPS.map(({ emoji }, i) => [String(i + 1), emoji])
);

/** The digit `key` types: a Mac's Arabic keyboard types "١" for 1. */
const latinDigit = (key: string) =>
  /^[٠-٩]$/.test(key) ? String(key.charCodeAt(0) - "٠".charCodeAt(0)) : key;

type PresencePatch = {
  reaction?: { emoji: string; x: number; y: number; expiresAt: number };
};

/**
 * Cursor chat (/) + emoji reactions (1-6).
 *
 * "/" opens a small composer floating at the current screen cursor;
 * type → Enter publishes a `chatBubble` on presence, Esc cancels.
 * Number keys 1-6 emit emoji reactions at the current world-cursor.
 *
 * Modifier-bearing keys (Cmd/Ctrl/Alt) and edits inside form fields
 * are passed through so this hook never steals shortcuts from
 * undo/copy/paste or in-place text editing. Both are single-character
 * shortcuts, so they only fire while focus is on the board (WCAG 2.1.4).
 */
export function useCursorChatAndReactions(params: {
  chatComposerScreen: { x: number; y: number } | null;
  setChatComposerScreen: (s: { x: number; y: number } | null) => void;
  lastPointerRef: RefObject<{ x: number; y: number } | null>;
  publish: (patch: PresencePatch) => void;
  clientToWorld: (clientX: number, clientY: number) => { x: number; y: number };
  /** The focusable board element (role="application"). */
  viewportRef: RefObject<HTMLElement | null>;
}) {
  const {
    chatComposerScreen,
    setChatComposerScreen,
    lastPointerRef,
    publish,
    clientToWorld,
    viewportRef,
  } = params;

  // BUG-T1-canvas-2: keep the latest `clientToWorld` in a ref so the
  // keydown handler always reads against the CURRENT camera. The
  // previous closure captured `clientToWorld` from the render the
  // effect last re-ran, so after panning, an emoji reaction (1-6)
  // landed at the world coords corresponding to the prior camera
  // position. The dep list still excludes `clientToWorld` so we don't
  // rebind at 60 Hz during a drag.
  const clientToWorldRef = useRef(clientToWorld);
  clientToWorldRef.current = clientToWorld;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntryTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!isInsideScope(e.target, viewportRef.current)) return;
      // "/" opens cursor chat at the last known screen-pointer location.
      if (isShortcutKey(e, "/") && !chatComposerScreen) {
        const last = lastPointerRef.current;
        if (!last) return;
        e.preventDefault();
        setChatComposerScreen({ x: last.x, y: last.y });
        return;
      }
      // 1-6 spawn an emoji reaction at the cursor world position.
      const emoji = EMOJI_KEYS[latinDigit(e.key)];
      if (emoji && lastPointerRef.current) {
        const world = clientToWorldRef.current(lastPointerRef.current.x, lastPointerRef.current.y);
        publish({
          reaction: { emoji, x: world.x, y: world.y, expiresAt: Date.now() + 6_000 },
        });
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatComposerScreen, publish, setChatComposerScreen]);
}
