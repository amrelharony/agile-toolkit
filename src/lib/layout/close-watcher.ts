/**
 * The browser's CloseWatcher, for any surface that Back should close.
 *
 * Where the browser has one (Chrome, Edge, Android's Back), a watcher
 * created while a sheet is open hears the phone's Back, and an Escape
 * nothing else took: a prevented Escape never reaches a watcher. The
 * newest live watcher closes first, so watchers stack the way sheets do.
 * Elsewhere `closeWatcherCtor()` is null and Back is left to the page (Amr's
 * sheet pushes a history marker there instead, see use-back-closes).
 *
 * Moved here from lib/agent/mascot/use-back-closes so the board's sheets
 * can use the same helpers as Amr's.
 */

/** The part of CloseWatcher used here (TypeScript's DOM types don't have it yet). */
export interface CloseWatcherLike {
  onclose: ((event: Event) => void) | null;
  destroy(): void;
}
export type CloseWatcherCtor = new () => CloseWatcherLike;

/** The browser's CloseWatcher, or null where there is none. */
export function closeWatcherCtor(): CloseWatcherCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as Window & { CloseWatcher?: unknown }).CloseWatcher;
  return typeof ctor === "function" ? (ctor as CloseWatcherCtor) : null;
}

/** A watcher whose close (Back, or an Escape nothing took) calls `onClose`; null if it can't be made. */
export function watchClose(ctor: CloseWatcherCtor, onClose: () => void): CloseWatcherLike | null {
  try {
    const watcher = new ctor();
    watcher.onclose = () => onClose();
    return watcher;
  } catch {
    return null;
  }
}
