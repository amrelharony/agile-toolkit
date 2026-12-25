import { create, type StateCreator } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { otherTabsFollower, type OtherTabsFollower } from "./follow-other-tabs";
import {
  latestStoredValue,
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
} from "./storage-health";

export interface PersistedStoreActions {
  exportJSON: () => string;
  importJSON: (json: string) => void;
  reset: () => void;
}

/**
 * Optional cross-device cloud sync: every store created via this factory
 * registers itself as a blob sync target so the user's preferences /
 * tool-local state mirror to Supabase. The registration is dynamic-
 * imported to avoid pulling the sync engine into server-rendered code.
 *
 * `allowedKeys` is the same whitelist `importJSON` uses — a poisoned
 * cloud row that injects unknown keys gets filtered out instead of
 * silently corrupting the in-memory store.
 *
 * `otherTabs` keeps the store in step with this browser's other tabs
 * (follow-other-tabs.ts). Another tab's save applied here is not a local
 * edit, so it doesn't mark the blob dirty: the tab that saved it pushes it,
 * or records it when sync is off. And a row this browser pushed is read
 * back from localStorage, not applied (blob-adapter.ts, `thisBrowser`).
 *
 * `isHydrating` is true while the persist middleware loads this browser's
 * saved copy into the store. Its set() fires subscribers, but loading what
 * is already stored is not an edit (as for usePersisted, BUG-S24, and the
 * workspace store, BUG-W23). Counted as one, a tool that rehydrates on
 * mount while sync is running marked its blob adapter dirty during the
 * adapter's first pull: the pull's guard for edits made while it is in
 * flight (DATA-06) then kept the old saved copy, and it was pushed over
 * another device's newer cloud row. Before sign-in it recorded the store
 * as edited while sync was off, so the first sync merged the old saved
 * copy over the cloud row, local winning.
 */
function registerForCloudSync(
  storeKey: string,
  allowedKeys: Set<string>,
  store: {
    getState: () => unknown;
    setState: (next: unknown) => void;
    subscribe: (cb: () => void) => () => void;
  },
  otherTabs: OtherTabsFollower,
  isHydrating: () => boolean
): void {
  if (typeof window === "undefined") return;
  void import("@/lib/sync/register").then(({ registerBlobStore }) => {
    registerBlobStore({
      storeKey,
      getSnapshot: () => {
        // Strip functions before pushing — the registry side relies on
        // pure JSON. The existing stripFunctions() below filters them
        // for export; here we apply the same logic.
        const raw = stateOnceLoaded(store, storeKey, allowedKeys, otherTabs);
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw)) {
          if (typeof v === "function") continue;
          if (k.startsWith("_tt")) continue;
          out[k] = v;
        }
        return out;
      },
      setSnapshot: (next) => {
        // Whitelist-apply: only keys in `allowedKeys` (the initialState
        // shape) are accepted. Mirrors the importJSON sanitisation.
        const v = next as Record<string, unknown> | null;
        if (!v || typeof v !== "object") return;
        const cleaned: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(v)) {
          if (typeof val === "function") continue;
          if (k.startsWith("_tt")) continue;
          if (!allowedKeys.has(k)) continue;
          cleaned[k] = val;
        }
        store.setState(cleaned);
      },
      subscribe: (onChange) =>
        store.subscribe(() => {
          if (isHydrating() || otherTabs.applying) return;
          onChange();
        }),
      thisBrowser: {
        inStep: () => otherTabs.inStep,
        readStored: () => otherTabs.readAgain(),
        stored: () => otherTabs.stored(),
      },
    });
  });
  // Silently swallow import failures so the store still works when the
  // sync layer isn't shipped (e.g., during early bundling tests).
}

/**
 * The store's state as it is once it has read this browser's saved copy.
 *
 * A store skips hydration: its tool reads the saved copy when it opens. But
 * it registers for sync as soon as its module loads, and for the owner the
 * sync provider loads the tool stores (sync/tool-stores.ts) before those
 * tools are opened. Until then the store holds its starting state, and a push or
 * a reconcile sent that, not what this browser holds: a tool an owner's
 * restore wrote here without sending (restored-blobs.ts) went to the
 * account empty, and a tool edited while signed out was merged from empty,
 * its saved copy written over with the result.
 *
 * So until the store has read its copy, the copy is read here as the
 * persist middleware will read it: its state over the starting state, when
 * saved at the store's version, keeping only the keys a cloud row may set.
 * `persist` is there because createPersistedStore passes its own store.
 *
 * Unless the store's own last save in this page didn't reach localStorage
 * (`otherTabs` out of step: quota, site data blocked). Each set saves the
 * whole store, so after one that saved, the copy holds what memory holds
 * (or what another tab saved since, which the store reads when it loads);
 * after one that failed, memory holds the newer state and the copy an
 * older one. A merge with the account's row that didn't fit in a full
 * storage went to the account as the copy from before it, and the rows
 * only the account had (another device's hosts or notes) were gone from
 * every device. The store's own state goes out then, as once it has loaded.
 */
function stateOnceLoaded(
  store: {
    getState: () => unknown;
    persist?: { hasHydrated: () => boolean; getOptions: () => { version?: number } };
  },
  storeKey: string,
  allowedKeys: Set<string>,
  otherTabs: Pick<OtherTabsFollower, "inStep">
): Record<string, unknown> {
  const state = store.getState() as Record<string, unknown>;
  const persist = store.persist;
  if (!persist || persist.hasHydrated() || !otherTabs.inStep) return state;
  let saved: unknown;
  try {
    const raw = localStorage.getItem(storeKey);
    if (raw === null) return state;
    saved = JSON.parse(raw);
  } catch {
    return state; // blocked or not JSON: the store keeps its starting state too
  }
  const isObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObject(saved) || !isObject(saved.state)) return state;
  // Saved at another version with no migration: persist doesn't read it.
  const version = persist.getOptions().version ?? 0;
  if (typeof saved.version === "number" && saved.version !== version) return state;
  const out = { ...state };
  for (const [k, v] of Object.entries(saved.state)) {
    if (allowedKeys.has(k)) out[k] = v;
  }
  return out;
}

/** Cap to avoid OOM on hostile/oversized imports. 5MB covers every realistic
 *  tool export — a workspace with thousands of stories is well under 1MB. */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

/** JSON.parse reviver that strips dangerous keys, defending against
 *  prototype pollution from a crafted nested payload like
 *  `{"stories": [{"__proto__": {"polluted": true}}]}`. */
function safeJsonReviver(key: string, value: unknown): unknown {
  if (key === "__proto__" || key === "constructor" || key === "prototype") {
    return undefined;
  }
  return value;
}

/**
 * Strip fields we never want to serialize:
 *   - functions (action methods — re-attached by the slice creator)
 *   - `_tt*` internal keys from the time-travel middleware (in-memory only)
 *
 * Used both ways:
 *   - exportJSON: never serialize action methods or transient stacks
 *     (forward-compatible if new actions get added in subclassed stores).
 *   - importJSON: never let a foreign payload overwrite live action methods
 *     with arbitrary values, or rehydrate a fake snapshot stack.
 */
function stripFunctions<T extends object>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "function") continue;
    if (k.startsWith("_tt")) continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

/** Loose type-check: does `actual` match the shape of `expected`? Only the
 *  top-level kind matters (array vs object vs primitive). */
function shapeMatches(expected: unknown, actual: unknown): boolean {
  if (expected === null || expected === undefined) return true; // permissive
  if (Array.isArray(expected)) return Array.isArray(actual);
  const eType = typeof expected;
  if (eType === "object")
    return typeof actual === "object" && actual !== null && !Array.isArray(actual);
  return typeof actual === eType;
}

export function createPersistedStore<T extends object>(
  name: string,
  initialState: T,
  stateCreator?: StateCreator<T & PersistedStoreActions, [], [], T & PersistedStoreActions>
) {
  const storeKey = `agile-toolkit:${name}`;
  const allowedKeys = new Set(Object.keys(initialState));
  // Another tab's saves of this key, read into this store as they land.
  const otherTabs = otherTabsFollower(storeKey);
  // True from the start of a rehydrate until it finishes or fails (see
  // registerForCloudSync). localStorage reads are synchronous, so this
  // covers the rehydrate's own set() and never an edit.
  let hydrating = false;

  const store = create<T & PersistedStoreActions>()(
    persist(
      stateCreator ??
        ((set, get) => ({
          ...initialState,
          exportJSON: () => {
            const data = stripFunctions(get());
            return JSON.stringify(data, null, 2);
          },
          importJSON: (json: string) => {
            // Reject obvious DoS payloads before invoking the parser; a 200MB
            // string in JSON.parse will freeze the UI thread for seconds.
            if (typeof json !== "string" || json.length > MAX_IMPORT_BYTES) {
              throw new Error(`Import payload too large (max ${MAX_IMPORT_BYTES} bytes)`);
            }
            // Parse first; on failure, throw so callers can surface a toast.
            // The reviver drops __proto__/constructor/prototype keys to
            // defend against prototype-pollution via nested payloads.
            const parsed: unknown = JSON.parse(json, safeJsonReviver);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("Import payload must be a JSON object, not an array or primitive");
            }
            // Whitelist: only keys present in initialState are accepted, the
            // value's top-level shape must match initialState's, and
            // functions are dropped. `_tt*` keys are also rejected — those
            // are runtime-only stacks that should never travel through
            // import/export.
            const sanitized: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
              if (k.startsWith("_tt")) continue;
              if (!allowedKeys.has(k)) continue;
              if (typeof v === "function") continue;
              const expected = (initialState as Record<string, unknown>)[k];
              if (!shapeMatches(expected, v)) continue;
              sanitized[k] = v;
            }
            // Replace, not merge: an "Import JSON" UX implies the importer
            // expects the file to be the new authoritative state. Untouched
            // keys revert to their default rather than keeping prior session
            // data the user thought they'd overwritten.
            set({ ...initialState, ...sanitized } as Partial<T & PersistedStoreActions>);
          },
          reset: () => set({ ...initialState } as Partial<T & PersistedStoreActions>),
        })),
      {
        name: storeKey,
        storage: createJSONStorage(() => {
          // The persist middleware does not catch DOMException from
          // localStorage. Without these wrappers, Safari Private
          // Browsing (SecurityError on every access) and any origin
          // pushed over the 5 MB quota would throw a synchronous
          // exception during rehydrate / write, crashing the page.
          // Mirrors the wrapper in `lib/stores/workspace-store.ts`.
          if (typeof window === "undefined") {
            return { getItem: () => null, setItem: () => {}, removeItem: () => {} };
          }
          return {
            getItem: (k: string) => {
              try {
                // Many tools read their store each time they open: a save
                // that failed is still the one to read (storage-health.ts).
                return latestStoredValue(k);
              } catch (err) {
                // eslint-disable-next-line no-console
                console.warn(
                  `[${name}] localStorage.getItem blocked — starting with defaults.`,
                  err
                );
                return null;
              }
            },
            setItem: (k: string, v: string) => {
              // Another tab's save (or removal) being applied: storage
              // already holds it, and writing would undo a removal.
              if (otherTabs.applying) return;
              try {
                localStorage.setItem(k, v);
                reportStorageWriteSuccess(k);
              } catch (err) {
                // eslint-disable-next-line no-console
                console.warn(
                  `[${name}] localStorage write failed (quota / private mode) — state held in memory only.`,
                  err
                );
                reportStorageWriteFailure(k, v);
              }
              otherTabs.wrote(v);
            },
            removeItem: (k: string) => {
              try {
                localStorage.removeItem(k);
                reportStorageWriteSuccess(k);
              } catch (err) {
                // eslint-disable-next-line no-console
                console.warn(`[${name}] localStorage.removeItem blocked.`, err);
                reportStorageWriteFailure(k, null);
              }
            },
          };
        }),
        skipHydration: true,
        // Runs as a rehydrate starts; the function it returns runs when the
        // rehydrate finishes, and also when it fails.
        onRehydrateStorage: () => {
          hydrating = true;
          return () => {
            hydrating = false;
          };
        },
      }
    )
  );

  registerForCloudSync(
    storeKey,
    allowedKeys,
    store as unknown as {
      getState: () => unknown;
      setState: (next: unknown) => void;
      subscribe: (cb: () => void) => () => void;
    },
    otherTabs,
    () => hydrating
  );
  otherTabs.follow(store);

  return store;
}
