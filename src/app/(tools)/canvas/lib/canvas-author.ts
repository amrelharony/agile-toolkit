"use client";

import { useEffect, useSyncExternalStore } from "react";
import { authorName, type ObjectAuthor } from "@/lib/whiteboard/object-author";
import { privateWritingOn } from "@/lib/whiteboard/session";
import { useBoardSessionStore } from "@/lib/whiteboard/session-store";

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
 *
 * While the open board's private writing is on (lib/whiteboard/private-
 * writing), the author it hands out writes privately (`privately`): read
 * as each object is made, so a sticky made the moment it starts is
 * private, and one made the moment it is revealed is not. What a board
 * brings in rather than writes (a template's starter notes, an import)
 * is made in public (canvasAuthorInPublic): nobody else's to hide.
 */

let current: ObjectAuthor | null = null;
const listeners = new Set<() => void>();

function publish(next: ObjectAuthor | null) {
  if (current?.id === next?.id && current?.name === next?.name) return;
  current = next;
  listeners.forEach((listener) => listener());
}

/**
 * The open board's author, or null with no board open (a test's fixture):
 * writing privately while the board's private writing is on.
 */
export function canvasAuthor(): ObjectAuthor | null {
  if (!current) return null;
  const st = useBoardSessionStore.getState();
  const privately = st.selfId === current.id && privateWritingOn(st.session);
  return privately ? { ...current, privately: true } : current;
}

/**
 * The open board's author never writing privately: for what it brings in
 * rather than writes (a template, an import), which private writing
 * never hides from the room. Whoever writes in one of its blank notes
 * makes that one theirs (use-object-interactions' commit).
 */
export function canvasAuthorInPublic(): ObjectAuthor | null {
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

/** The open board's author, kept current (a component that shows or uses it: who, not how they write). */
export function useCanvasAuthor(): ObjectAuthor | null {
  return useSyncExternalStore(subscribe, canvasAuthorInPublic, () => null);
}

/** For tests: set (or clear) the author directly. */
export function setCanvasAuthorForTest(author: ObjectAuthor | null): void {
  publish(author);
}
