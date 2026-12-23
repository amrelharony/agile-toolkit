import type { SimplePresence } from "@/lib/realtime/use-presence";
import { sayBoardNote } from "./board-note";

/**
 * Who is typing in what, on the open board: each teammate's `editing`
 * (presence), by object. One note takes one writer at a time: two editors
 * open on it would save over each other's words. Opening one a teammate
 * is typing in says whose it is instead (holdsForTypist, in the canvas
 * store's setEditingObjectId, the one way into every editor). Someone who
 * stops typing without closing lets go after a while (hooks/use-edit-draft).
 *
 * WhiteboardCanvas publishes them, as it does the room's people
 * (lib/board-people).
 */

let typists: ReadonlyMap<string, string> = new Map();

export function publishTypists(members: readonly SimplePresence[], selfId: string): void {
  const next = new Map<string, string>();
  for (const m of members) {
    if (m.id !== selfId && m.editing && !next.has(m.editing)) next.set(m.editing, m.name);
  }
  typists = next;
}

/** The name of the teammate typing in `id`, or null. */
export function typistOf(id: string): string | null {
  return typists.get(id) ?? null;
}

/** Whether `id` stays closed because a teammate is typing in it: said on the board. */
export function holdsForTypist(id: string): boolean {
  const name = typistOf(id);
  if (name === null) return false;
  sayBoardNote(`${shortName(name)} is typing in this one`);
  return true;
}

/** A name as a note or a tag has room for it. */
export function shortName(name: string): string {
  const letters = Array.from(name.trim() || "A teammate");
  return letters.length > 20 ? `${letters.slice(0, 19).join("")}…` : letters.join("");
}
