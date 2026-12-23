/**
 * The IndexedDB databases that hold a visitor's work, by name: here so that
 * clearing the browser's data takes them without loading the tools that
 * fill them.
 */

/** Earlier versions of the Canvas boards (lib/whiteboard/board-versions). */
export const BOARD_VERSIONS_DB = "agile-toolkit:board-versions";

/** Deletes them all. An open tab lets go of its own first (onversionchange). */
export function deleteLocalDatabases(): void {
  if (typeof indexedDB === "undefined") return;
  indexedDB.deleteDatabase(BOARD_VERSIONS_DB);
}
