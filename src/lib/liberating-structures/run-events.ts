/**
 * "Amr started a run": the browser's start_run verb tells the page, so the
 * page can open the run, or, while a live room is up, say where to find it
 * without taking the screen (P3.8 a2). A run that arrives any other way (a
 * sync, another tab) never opens by itself.
 *
 * A plain module, no React and no store: the verb (which never reaches a
 * "use client" module) and the page share it. Over MCP nothing listens.
 */

type Listener = (runId: string) => void;

const listeners = new Set<Listener>();

/** The page listens while it is open; returns the unsubscribe. */
export function onRunStarted(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The verb started run `runId` in this browser. */
export function runStarted(runId: string): void {
  listeners.forEach((listener) => listener(runId));
}
