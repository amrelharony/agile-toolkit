/**
 * Persist storage that doesn't write a big store on every change.
 *
 * Zustand's persist turns the whole store into JSON and writes it after
 * each `set`. A small store takes no time. A workspace with a big board
 * takes a phone 20 ms and more, sixty times a second as a note is dragged.
 * So once a write has proved slow, the next waits for a pause of PAUSE_MS,
 * or MAX_WAIT_MS at most. Nothing waits past the page: what is due is
 * written as the page hides or closes, and from then on each change at
 * once. A store that writes quickly never waits.
 */
import type { PersistStorage, StateStorage, StorageValue } from "zustand/middleware";
import { resetOnLocalDataReplaced } from "@/lib/utils/local-data-resets";

/** A write this long is a slow one, ms. */
export const SLOW_WRITE_MS = 4;
export const PAUSE_MS = 250;
export const MAX_WAIT_MS = 1_500;

interface Waiting {
  flush: () => void;
  drop: () => void;
}
const waiting = new Set<Waiting>();

/** Writes what is waiting now: before reading a store's entry in localStorage itself. */
export function flushPacedWrites(): void {
  Array.from(waiting).forEach((w) => w.flush());
}

// This browser's data was cleared or a backup put in its place: what
// waited is the old data, and goes unwritten.
resetOnLocalDataReplaced(() => Array.from(waiting).forEach((w) => w.drop()));

let leaving = false;
let watching = false;
function watchLeaving(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const leave = () => {
    leaving = true;
    flushPacedWrites();
  };
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", () => {
    leaving = document.visibilityState === "hidden";
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leave();
    else leaving = false;
  });
}

export function pacedJSONStorage<S>(
  getStorage: () => StateStorage,
  now: () => number = () => performance.now()
): PersistStorage<S> {
  const storage = getStorage();
  watchLeaving();
  let due: { name: string; value: StorageValue<S> } | null = null;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let slow = false;
  // What this page last wrote: any other text there is someone else's.
  let written: string | null = null;

  const write = (name: string, value: StorageValue<S>) => {
    const from = now();
    const text = JSON.stringify(value);
    storage.setItem(name, text);
    slow = now() - from >= SLOW_WRITE_MS;
    written = slow ? text : null;
  };
  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    due = null;
    waiting.delete(entry);
  };
  const entry: Waiting = {
    flush: () => {
      const last = due;
      clear();
      if (last) write(last.name, last.value);
    },
    drop: clear,
  };

  return {
    getItem: (name) => {
      let text = storage.getItem(name) as string | null;
      if (due) {
        // Another tab wrote since: its copy is the newer one, as it would
        // have been had this one's gone at once. Otherwise mine goes first.
        if (text !== written) entry.drop();
        else {
          entry.flush();
          text = storage.getItem(name) as string | null;
        }
      }
      return text === null ? null : (JSON.parse(text) as StorageValue<S>);
    },
    setItem: (name, value) => {
      if (!slow || leaving) {
        clear();
        write(name, value);
        return;
      }
      if (!due) since = now();
      due = { name, value };
      waiting.add(entry);
      if (timer !== null) clearTimeout(timer);
      const wait = Math.max(0, Math.min(PAUSE_MS, since + MAX_WAIT_MS - now()));
      timer = setTimeout(entry.flush, wait);
    },
    removeItem: (name) => {
      clear();
      written = null;
      storage.removeItem(name);
    },
  };
}
