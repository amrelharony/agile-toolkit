"use client";

import { useEffect, useRef } from "react";
import { closeWatcherCtor, watchClose } from "./close-watcher";

/**
 * Back closes a surface while `active`: a CloseWatcher is made as it opens
 * and destroyed as it closes, and its close (the phone's Back, or an Escape
 * nothing else took) calls `onClose`. Where the browser has no CloseWatcher
 * this does nothing, and Back is left to the page (the plan defers a history
 * marker for those browsers; Amr's sheet keeps its own, use-back-closes).
 *
 * `onClose` is read when the watcher fires, so a new function each render
 * doesn't remake the watcher (which would put it on top of newer ones).
 */
export function useCloseWatcher(active: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!active) return;
    const ctor = closeWatcherCtor();
    if (!ctor) return;
    const watcher = watchClose(ctor, () => onCloseRef.current());
    return () => watcher?.destroy();
  }, [active]);
}
