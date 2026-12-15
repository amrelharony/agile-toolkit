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
 * What another tab saved is not an edit made here. While it is applied,
 * `applying` is true, and the store must neither write it back (a removed
 * key would come back) nor push it to the cloud (the tab that saved it
 * does that, and records it when sync is off).
 *
 * One listener per store, added when the store is created; none on the
 * server.
 */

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
  /** Start following the key. Once per store, right after it is created. */
  follow<S>(store: FollowedStore<S>): void;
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
  return {
    get applying() {
      return applying;
    },
    follow(store) {
      if (typeof window === "undefined") return;
      window.addEventListener("storage", (e) => {
        // A null key: the whole storage was cleared.
        if (e.key !== null && e.key !== key) return;
        if (!fromLocalStorage(e)) return;
        if (!store.persist.hasHydrated()) return;
        const saved = savedValue(key);
        if (saved === undefined) return;
        applying = true;
        try {
          // localStorage is synchronous, so the whole read happens here.
          if (saved === null) store.setState(store.getInitialState());
          else void store.persist.rehydrate();
        } finally {
          applying = false;
        }
      });
    },
  };
}
