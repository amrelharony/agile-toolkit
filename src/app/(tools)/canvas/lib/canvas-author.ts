"use client";

import { useEffect, useSyncExternalStore } from "react";
import { authorName, type ObjectAuthor } from "@/lib/whiteboard/object-author";

/**
 * Who is working the open board: its room identity (WhiteboardCanvas's
 * room user id, the `by` its patches carry, and the name it goes by), for
 * the board's new objects (lib/create-object stamps them) and its
 * comments. It follows the identity as it changes (an owner's sign-in
 * resolving after the board has mounted).
 *
 * One board is open at a time, so this is one module-level value, as the
 * open board's actions are (use-canvas-shortcuts' `openActions`): code
 * that creates objects outside a React render (the pointer machine, the
 * voice input, paste) reads it when it creates, with no prop threading.
 * The newest board to mount wins, and only it clears it.
 */

let current: ObjectAuthor | null = null;
const listeners = new Set<() => void>();

function publish(next: ObjectAuthor | null) {
  if (current?.id === next?.id && current?.name === next?.name) return;
  current = next;
  listeners.forEach((listener) => listener());
}

/** The open board's author, or null with no board open (a test's fixture). */
export function canvasAuthor(): ObjectAuthor | null {
  return current;
}

/**
 * Sets the open board's author from its room identity, for as long as the
 * calling board is mounted, and again whenever the id or name changes.
 * The name is kept as an object carries it (lib/whiteboard/object-author):
 * cleaned, cut to 40 characters, and none for a blank one or presence's
 * "Anonymous".
 */
export function useCanvasAuthorSource(self: { id: string; name: string } | null): void {
  const id = self?.id ?? "";
  const name = self?.name ?? "";
  useEffect(() => {
    if (!id) return;
    const mine: ObjectAuthor = { id, name: authorName(name) };
    publish(mine);
    return () => {
      if (current?.id === mine.id && current?.name === mine.name) publish(null);
    };
  }, [id, name]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The open board's author, kept current (a component that shows or uses it). */
export function useCanvasAuthor(): ObjectAuthor | null {
  return useSyncExternalStore(subscribe, canvasAuthor, () => null);
}

/** For tests: set (or clear) the author directly. */
export function setCanvasAuthorForTest(author: ObjectAuthor | null): void {
  publish(author);
}
