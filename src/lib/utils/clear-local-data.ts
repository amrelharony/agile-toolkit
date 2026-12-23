import { forgetHistoryLoggedBefore, useHistoryStore } from "@/lib/history/history-store";
import { useLlmStore } from "@/lib/stores/llm-store";
import { resetCloudPersistedRegistry } from "@/lib/sync/use-cloud-persisted";
import { clearVipHint } from "@/lib/vip/hint";

/**
 * "Clear data on this browser".
 *
 * The site is public, so a visitor and the owner may share one browser.
 * This wipes everything the toolkit keeps on the device: every key under
 * the `agile-toolkit:` prefix in localStorage AND sessionStorage (tool
 * stores, workspace, history, BYOK API keys, markers), plus the few
 * app-owned keys outside the prefix (the ones that predate it, and what Amr
 * notes about the visitor). The theme (`ae-theme`) survives: it is a display
 * preference, not data. Supabase's own session storage is left to
 * `auth.signOut()`.
 *
 * In-memory state is NOT fully reset here. Most stores are registered with
 * the cloud sync engine, and resetting e.g. the workspace store while the
 * engine still runs would push tombstones that wipe the owner's cloud copy.
 * Removing storage keys doesn't notify any store in THIS tab, so it is safe
 * whatever this tab's engine is doing. Every caller therefore reloads right
 * afterwards, which drops the in-memory copies; only the stores that hold
 * sensitive data or would otherwise write themselves straight back are
 * reset first. Other open tabs do the same for themselves when told (see
 * installLocalDataChannelListener).
 *
 * Other tabs DO see the removals, before that message: the tool stores
 * (createPersistedStore) and the history store follow another tab's
 * changes to their keys (stores/follow-other-tabs.ts), so a removed key
 * puts them back to their starting state in memory at once. That reset is
 * not an edit and never marks a blob for a cloud push. A blob adapter that
 * was already dirty in such a tab (an edit still inside its push debounce)
 * would have sent that starting state over the account's row on the flush
 * that follows; it sends nothing once its key is gone (blob-adapter.ts,
 * `thisBrowser.stored`), so that last unsent edit is dropped with the rest
 * of this browser's data and the account keeps what it had.
 */

export const LOCAL_DATA_CHANNEL = "agile-toolkit:local-data";

const APP_KEY_PREFIX = "agile-toolkit:";

/**
 * App-owned keys outside the `agile-toolkit:` prefix (most were written before
 * it was the convention). They are cleared, and they also travel in a backup
 * (lib/data/backup.ts reads this list), so only a key that should do both
 * belongs here.
 */
export const LEGACY_APP_KEYS: readonly string[] = [
  "mascot_appearance", // lib/agent/mascot/store.ts
  "mascot_memory", // what Amr remembers of the visitor (lib/agent/mascot/memory.ts)
  "icebreaker-favorites", // the Icebreaker's old favourites (icebreaker/migrate.ts moves them)
  "canvas:touchGestureHintSeen:v1", // canvas/components/whiteboard-canvas.tsx
];

/**
 * Amr's notes about this browser and this visit, also outside the prefix.
 * They are cleared with the rest. They are kept apart from LEGACY_APP_KEYS
 * because that list also decides what travels in a backup, and these don't:
 * another browser has its own last day, greetings and weather. What he
 * remembers of the visitor does travel, so it is on the list above.
 */
const MASCOT_NOTE_KEYS: readonly string[] = [
  "mascot_last_day", // the last day he saw anyone (mascot/engine/idle.ts)
  "mascot_greeted", // the greetings he has made today (mascot/engine/interactions/context.ts)
  "mascot_helped", // sessionStorage: where he has offered a hand (mascot/engine/interactions/intent.ts)
  "mascot_weather", // sessionStorage: the visitor's weather, kept half an hour (lib/agent/mascot/context/weather.ts)
];

/**
 * Resets for in-memory state that a lazily loaded module holds and would
 * write straight back over this browser's stored data once that is replaced.
 * The module registers its own, so this file doesn't have to import it into
 * every page's first load. Today that is Amr's mind (lib/agent/mascot/mind.ts),
 * which saves what he remembers a moment after anything happens to him.
 */
const registeredResets = new Set<(why: LocalDataReplaced) => void>();

/**
 * What replaces this browser's stored data. A clear sweeps every app key,
 * the sync bookkeeping under `agile-toolkit:sync:` included. A restored
 * backup writes the backup's keys and leaves that bookkeeping as it is
 * (lib/data/backup.ts).
 */
export type LocalDataReplaced = "cleared" | "restored";

/**
 * Have `reset` run whenever this browser's stored data is replaced, told
 * why: on every clear, before the storage is swept, and on a restored backup,
 * before it is written (lib/data/backup.ts) or before another tab reloads to
 * read it.
 */
export function resetOnLocalDataReplaced(reset: (why: LocalDataReplaced) => void): void {
  registeredResets.add(reset);
}

/**
 * Run the registered resets. For whatever replaces the stored data while the
 * page is still open: the reload that follows takes a moment, and a save in
 * that moment would land over the new data.
 */
export function forgetLocalDataInMemory(why: LocalDataReplaced): void {
  registeredResets.forEach((reset) => attempt(() => reset(why)));
}

type ClearedMessage = { type: "cleared"; at?: number };

/** A late message (not `fresh`) says when the clear happened. */
type ClearedInfo = { fresh: boolean; clearedAt?: number };

/**
 * The localStorage keys a "tab"-scoped clear removes: what the BYOK store,
 * reset in memory here, may have written. The history store, reset here
 * too, is handled by forgetHistoryLoggedBefore: the other tabs read its
 * key, so removing it would erase what they logged after the clear.
 */
const RESET_STORE_KEYS: readonly string[] = ["agile-toolkit:llm"];

/**
 * A "cleared" message older than this reached a tab that was frozen in the
 * background. That tab still clears ITSELF, but leaves the rest of
 * localStorage alone: by now it may hold someone else's newer work.
 */
const FRESH_CLEAR_MS = 30_000;

// One channel object per tab, used both to post and to listen: a
// BroadcastChannel never delivers to the object that posted, so the tab
// that clears doesn't also get told to reload by its own message.
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    channel = new BroadcastChannel(LOCAL_DATA_CHANNEL);
  } catch {
    return null;
  }
  return channel;
}

/** Old keys whose backups (`<key>:migrated`, `<key>:migrated:<time>`) are the app's too. */
const LEGACY_BACKUP_PREFIXES: readonly string[] = ["icebreaker-favorites:migrated"];

function isAppKey(key: string): boolean {
  return (
    key.startsWith(APP_KEY_PREFIX) ||
    LEGACY_APP_KEYS.includes(key) ||
    MASCOT_NOTE_KEYS.includes(key) ||
    LEGACY_BACKUP_PREFIXES.some((p) => key.startsWith(p))
  );
}

function clearStorage(getStorage: () => Storage): void {
  let storage: Storage;
  try {
    // The getter itself throws SecurityError when site data is blocked.
    storage = getStorage();
  } catch {
    return;
  }
  // Collect first: removing while indexing shifts `key(i)`.
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null && isAppKey(key)) keys.push(key);
    }
  } catch {
    return;
  }
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      /* keep going — clear as much as the browser allows */
    }
  }
}

function attempt(fn: () => void): void {
  try {
    fn();
  } catch {
    /* a store that failed to load must not block clearing the rest */
  }
}

function removeKeys(getStorage: () => Storage, keys: readonly string[]): void {
  let storage: Storage;
  try {
    storage = getStorage();
  } catch {
    return;
  }
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      /* keep going */
    }
  }
}

/**
 * `scope`:
 *  - "browser" (default): sweep every app key from localStorage and this
 *    tab's sessionStorage.
 *  - "tab": a late "cleared" message (see FRESH_CLEAR_MS). Reset this tab's
 *    in-memory stores and sweep its own sessionStorage, but remove from
 *    localStorage only what those stores may have written back. `clearedAt`
 *    is when the clear happened: history logged since then is kept.
 */
export function clearLocalWorkspaceData(
  opts: { broadcast?: boolean; scope?: "browser" | "tab"; clearedAt?: number } = {}
): void {
  if (typeof window === "undefined") return;

  // Store resets first: their persist middleware writes the emptied state
  // straight back to storage, and the sweep below then removes it.
  // - history: owner-stamped events and anything a visitor logged
  // - llm: BYOK API keys ("device" mode keeps them in localStorage)
  // - cloud-persisted registry: in-memory snapshots of per-key blobs
  // - registered resets: Amr's mind, when he is on the page
  attempt(() =>
    opts.scope === "tab"
      ? forgetHistoryLoggedBefore(opts.clearedAt ?? Date.now())
      : useHistoryStore.getState().clearAll()
  );
  attempt(() => useLlmStore.getState().clearAll());
  attempt(() => resetCloudPersistedRegistry());
  forgetLocalDataInMemory("cleared");
  // The menus forget the VIP tools. The access cookie is httpOnly, so it stays:
  // opening /vip on this device puts the hint back.
  attempt(() => clearVipHint());

  if (opts.scope === "tab") removeKeys(() => window.localStorage, RESET_STORE_KEYS);
  else clearStorage(() => window.localStorage);
  // sessionStorage belongs to this tab alone, so it is always swept.
  clearStorage(() => window.sessionStorage);

  if (opts.broadcast !== false) {
    // Other open tabs still hold the data in memory (and in their own
    // sessionStorage, which this tab can't reach — "session" mode BYOK
    // keys live there) and would write it back on their next store
    // update; tell them to clear themselves and reload.
    const message: ClearedMessage = { type: "cleared", at: Date.now() };
    attempt(() => getChannel()?.postMessage(message));
  }
}

/**
 * Default reaction to another tab's clear. Reloading alone is not enough:
 *  - a reload keeps THIS tab's sessionStorage, where "session"-mode BYOK
 *    keys, comment drafts and the kudos latch live;
 *  - this tab may already have written its in-memory data back after the
 *    other tab's sweep (e.g. the history store persisting the owner's
 *    events when its sync status flips on SIGNED_OUT).
 * So reset this tab's sensitive stores and sweep, then reload.
 */
function clearThisTabAndReload({ fresh, clearedAt }: ClearedInfo): void {
  clearLocalWorkspaceData({ broadcast: false, scope: fresh ? "browser" : "tab", clearedAt });
  window.location.reload();
}

/**
 * Clear this tab and reload when another tab clears the local data.
 * Returns the uninstaller. Mounted once from the app header.
 */
export function installLocalDataChannelListener(
  onCleared: (info: ClearedInfo) => void = clearThisTabAndReload
): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const onMessage = (event: MessageEvent<unknown>) => {
    const data = event.data as { type?: string; at?: number } | null;
    if (!data || typeof data !== "object") return;
    // Another tab restored a backup (lib/data/backup-meta): reload so this
    // tab picks the restored data up instead of writing its old state back.
    // The reload takes a moment, so what Amr holds in mind is forgotten first:
    // a save of his in that moment would land over the restored memory.
    if (data.type === "restored") {
      forgetLocalDataInMemory("restored");
      window.location.reload();
      return;
    }
    if (data.type !== "cleared") return;
    // Same machine, same clock. A message without a timestamp (an older
    // build in another tab) counts as fresh.
    const fresh = typeof data.at !== "number" || Math.abs(Date.now() - data.at) < FRESH_CLEAR_MS;
    onCleared(fresh ? { fresh } : { fresh, clearedAt: data.at });
  };
  ch.addEventListener("message", onMessage);
  return () => ch.removeEventListener("message", onMessage);
}
