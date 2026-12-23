/**
 * What holds a visitor's work outside the browser's storage keys, by name:
 * IndexedDB databases, and the cache a share waits in. They're named here so
 * that clearing the browser's data takes them without loading the tools
 * that fill them.
 */

/** Earlier versions of the Canvas boards (lib/whiteboard/board-versions). */
export const BOARD_VERSIONS_DB = "agile-toolkit:board-versions";

/** What another app shared to Canvas, until the board takes it (lib/whiteboard/shared-in). public/sw.js names it too. */
export const SHARED_CACHE = "canvas-shared";

/** Deletes them all. An open tab lets go of its own first (onversionchange). */
export function deleteLocalDatabases(): void {
  if (typeof caches !== "undefined") void caches.delete(SHARED_CACHE).catch(() => undefined);
  if (typeof indexedDB !== "undefined") indexedDB.deleteDatabase(BOARD_VERSIONS_DB);
}
