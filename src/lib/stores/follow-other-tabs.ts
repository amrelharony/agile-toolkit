/**
 * Keep a persisted zustand store in step with what other tabs save to it.
 *
 * A persisted store reads its key once, then saves the whole store from
 * memory on every change. A tab left open with an older copy therefore put
 * that copy back over whatever another tab had saved since, at its next
 * save, however much later: a Feedback Studio note saved in one tab was
 * gone after a save in an older one (audit D01, DATA-08).
 *
 * The browser fires `storage` in every other tab of the site when a key
 * changes. The follower answers it by reading the key again: the store
 * takes the saved copy (persist.rehydrate), or goes back to its starting
 * state when the key was removed or the storage cleared (another tab's
 * "Clear data"). A store this page hasn't read yet is left alone: its own
 * first read gets the latest copy.
 *
 * A tab whose own last save failed (storage full) keeps what it holds, as
 * the workspace store does: that work is nowhere else, and the banner says it
 * lasts until the page closes. It follows again once a save goes through. A
 * removal is taken all the same: the browser's data was cleared.
 *
 * What another tab saved is not an edit made here. While it is applied,
 * `applying` is true, and the store must neither write it back (a removed
 * key would come back) nor push it to the cloud (the tab that saved it
 * does that, and records it when sync is off).
 *
 * Cloud sync reads the key again too (`readAgain`) when a row this browser
 * pushed comes back: localStorage holds that row or something newer, and a
 * tab that missed a `storage` event (frozen in the background) catches up.
 * See blob-adapter.ts, `thisBrowser`.
 *
 * One listener per store, added when the store is created; none on the
 * server.
 */

import { reportStorageWriteSuccess, unsavedStorageValues } from "./storage-health";

/** The parts of a persisted store the follower uses. */
export interface FollowedStore<S> {
  getInitialState: () => S;
  setState: (partial: S) => void;
  persist: {
    hasHydrated: () => boolean;
    rehydrate: () => Promise<void> | void;
  };
}

export interface OtherTabsFollower {
  /** True while a save from another tab is being applied to the store. */
  readonly applying: boolean;
  /**
   * False when the store's last save didn't reach localStorage (quota, site
   * data blocked): this tab then holds a change no other tab can read, and
   * reading the key again would lose it.
   */
  readonly inStep: boolean;
  /**
   * The store's storage calls this after each save it tries: the text it
   * wrote, null when it removed the key, undefined when there was no text to
   * write.
   */
  wrote(value: string | null | undefined): void;
  /** Start following the key. Once per store, right after it is created. */
  follow<S>(store: FollowedStore<S>): void;
  /**
   * Read the key again now, as a `storage` event would. False when nothing
   * is stored under it (or storage is blocked); true when something is,
   * and the store now holds it, or will when it first reads the key.
   */
  readAgain(): boolean;
  /** Whether anything is stored under the key (true when storage is blocked). */
  stored(): boolean;
}

/** The key's saved value; undefined when storage is blocked. */
function savedValue(key: string): string | null | undefined {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

/** localStorage's event, not sessionStorage's (another frame of this tab). */
function fromLocalStorage(e: StorageEvent): boolean {
  if (e.storageArea === null) return true;
  try {
    return e.storageArea === window.localStorage;
  } catch {
    return false;
  }
}

export function otherTabsFollower(key: string): OtherTabsFollower {
  let applying = false;
  let inStep = true;
  // What this store last saved or read under the key, when known: the
  // store holds exactly that.
  let known: string | null | undefined;
  let followed: { hydrated: () => boolean; take: (saved: string | null) => void } | null = null;

  return {
    get applying() {
      return applying;
    },
    get inStep() {
      return inStep;
    },
    wrote(value) {
      // Read back rather than trust the write: it may have thrown (quota).
      inStep = value !== undefined && savedValue(key) === value;
      known = inStep ? value : undefined;
    },
    follow(store) {
      if (typeof window === "undefined") return;
      const target = {
        hydrated: () => store.persist.hasHydrated(),
        /** Take the stored value (a removal: the starting state). */
        take: (saved: string | null) => {
          applying = true;
          try {
            // localStorage is synchronous, so the whole read happens here.
            if (saved === null) store.setState(store.getInitialState());
            else void store.persist.rehydrate();
          } finally {
            applying = false;
          }
          known = saved;
          inStep = true;
        },
      };
      followed = target;
      window.addEventListener("storage", (e) => {
        // A null key: the whole storage was cleared.
        if (e.key !== null && e.key !== key) return;
        if (!fromLocalStorage(e)) return;
        if (!target.hydrated()) return;
        const saved = savedValue(key);
        if (saved === undefined) return;
        if (saved === null) reportStorageWriteSuccess(key);
        else if (unsavedStorageValues().has(key)) return;
        target.take(saved);
      });
    },
    stored() {
      return savedValue(key) !== null;
    },
    readAgain() {
      const saved = savedValue(key);
      if (saved === undefined || saved === null) return false;
      // Not read yet: its own first read gets this copy.
      if (!followed || !followed.hydrated()) return true;
      if (saved !== known) followed.take(saved);
      return true;
    },
  };
}
