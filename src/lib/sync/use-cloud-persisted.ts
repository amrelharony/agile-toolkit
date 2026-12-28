"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { syncEngine } from "./engine";
import { registerBlobStore } from "./register";
import { recordUnsyncedBlob } from "./unsynced-blobs";
import { otherTabsFollower, type OtherTabsFollower } from "@/lib/stores/follow-other-tabs";
import {
  latestStoredValue,
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
  unsavedStorageValues,
} from "@/lib/stores/storage-health";

/**
 * Drop-in replacement for `usePersisted` that ALSO opts the key into
 * cloud sync. localStorage is still the primary store (offline-first);
 * the sync engine mirrors deltas to Supabase per-user.
 *
 * Behaviour is identical to `usePersisted` when the user is signed out
 * (the sync engine simply doesn't run). When signed in, edits flow:
 *
 *   setState(...) → localStorage write → adapter.markDirty()
 *                                     → debounced push to Supabase
 *
 * Remote pulls call `setSnapshot` via the adapter, which fans out to
 * every mounted hook for the key. The receiving hooks call `setState`,
 * which re-runs the write effect — that effect compares against
 * `remoteAppliedRef` (the value just applied) and SKIPS the push back
 * to Supabase. This prevents the echo loop where every remote arrival
 * round-trips back as a local edit.
 *
 * What another tab of this browser saves under the key reaches every
 * mounted hook the same way (follow-other-tabs.ts). Each hook read the key
 * once and then saved its whole value, so a tab left open put its older
 * copy back over whatever another tab had saved since, at its next edit.
 *
 * The key MUST be stable across renders. The sync registration happens
 * once per key; subsequent mounts with the same key reuse the existing
 * adapter (the registry is idempotent).
 */

// ──────── module-scoped state ────────

// Per-key set of subscribers used to fan remote-applied snapshots back
// to every mounted hook instance with the same key.
const subscribers = new Map<string, Set<(next: unknown) => void>>();

// Per-key cached current snapshot — the adapter's getSnapshot reads this
// when no hook is mounted, and the adapter's setSnapshot writes through it.
const snapshots = new Map<string, unknown>();

// Per-key adapter markDirty callback. The hook's write effect looks up
// this single function rather than maintaining per-instance listener Sets
// — that pattern previously captured a dead ref on first-hook unmount.
const adapterDirty = new Map<string, (before?: () => unknown) => void>();

// Per-key registration flag so the registerBlobStore side-effect runs
// exactly once even when many components mount the same key.
const registered = new Set<string>();

// Per-key follower of this browser's other tabs, from the first time a hook
// reads the key and for as long as the page lives: a sign-out doesn't end it
// (resetCloudPersistedRegistry), as the hooks on the page go on saving.
const followers = new Map<string, OtherTabsFollower>();

/** A saved copy longer than this isn't read. */
const MAX_STORED_CHARS = 5 * 1024 * 1024;

/**
 * Another tab's save (undefined: the key is gone) becomes this page's value,
 * in the snapshot the adapter sends from as well as in every mounted hook.
 * It isn't an edit here, so nothing is written back or marked dirty: the tab
 * that saved it pushes it, or records it when sync is off.
 */
function takeFromAnotherTab(key: string, next: unknown): void {
  snapshots.set(key, next);
  notifySubs(key, next);
}

function followerFor(key: string): OtherTabsFollower {
  const existing = followers.get(key);
  if (existing) return existing;
  const follower = otherTabsFollower(key);
  followers.set(key, follower);
  follower.follow<unknown>({
    getInitialState: () => undefined,
    setState: (next) => takeFromAnotherTab(key, next),
    persist: {
      hasHydrated: () => true,
      rehydrate: () => {
        try {
          const raw = localStorage.getItem(key);
          if (raw === null || raw.length > MAX_STORED_CHARS) return;
          takeFromAnotherTab(key, JSON.parse(raw) ?? undefined);
        } catch {
          /* not JSON: what this page holds is the better copy */
        }
      },
    },
  });
  return follower;
}

/**
 * An edit here. The adapter sends it, or records it durably while sync is off
 * (signed out, a visitor, …): its dirty flag won't survive a reload, and the
 * next sync session merges the edit with the cloud row instead of pulling the
 * older row over it. Recorded here while no adapter is wired, as after a
 * sign-out. `before` is what the key held until the edit.
 */
function edited(key: string, before: unknown): void {
  const dirty = adapterDirty.get(key);
  if (dirty) dirty(() => before);
  else if (!syncEngine.isRunning()) recordUnsyncedBlob(key);
}

function notifySubs(key: string, next: unknown): void {
  const subs = subscribers.get(key);
  if (!subs) return;
  subs.forEach((sub) => sub(next));
}

// Sentinel used by the write effect to detect "this state value was just
// applied from a remote pull" — we then skip both the redundant
// localStorage write (setSnapshot already wrote it) AND the markDirty
// push-back (would create an echo loop).
const NO_REMOTE = Symbol("no-remote-apply");

/**
 * Clear ALL per-key adapter state when a user signs out, so a subsequent
 * sign-in (potentially a different user on the same browser) doesn't see
 * the previous user's snapshots and accidentally upload them to the new
 * user's row. (BUG-S6)
 *
 * Called from the sync provider on auth state change. The hooks
 * themselves re-hydrate from localStorage on their next mount cycle.
 * Those still mounted stay subscribed (each leaves when it unmounts): cut
 * off, one on the page saw no value but its own any more, and its next edit
 * saved that over another tab's.
 */
export function resetCloudPersistedRegistry(): void {
  snapshots.clear();
  adapterDirty.clear();
  registered.clear();
}

/**
 * Write-through helper for callers that aren't mounting `useCloudPersisted`
 * but still want a key updated everywhere: localStorage + same-tab
 * subscribers + cloud sync. Used by cross-tool "push to X tool" flows
 * (e.g. RFC tracker → decision log) that previously called
 * `localStorage.setItem` directly and silently bypassed the sync layer.
 *
 * Safe to call before any consumer has mounted the hook for the key —
 * the value lands in localStorage; the next hook mount will pick it up
 * during hydration, and cloud sync will be wired then.
 *
 * BUG-T7-rfc-tracker-2.
 */
export function setCloudPersistedValue(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  let stored: string | undefined;
  try {
    stored = JSON.stringify(value);
    localStorage.setItem(key, stored);
    reportStorageWriteSuccess(key);
  } catch (e) {
    if (process.env.NODE_ENV !== "production") {
      // eslint-disable-next-line no-console
      console.warn(`[setCloudPersistedValue] failed to persist key=${key}`, e);
    }
    reportStorageWriteFailure(key, stored);
  }
  followers.get(key)?.wrote(stored);
  const before = snapshots.get(key);
  snapshots.set(key, value);
  notifySubs(key, value);
  edited(key, before);
}

export function useCloudPersisted<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(initial);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const initialRef = useRef(initial);
  const remoteAppliedRef = useRef<unknown>(NO_REMOTE);
  // The value just read from localStorage, until the first write effect after
  // it. Apart from remoteAppliedRef, because a peer hook's write can land
  // before that effect: RecentToolTracker records the tool as the page mounts,
  // the other hooks on its key had their sentinel moved on to the new list,
  // and saved the old one they had just read back over it.
  const hydratedValueRef = useRef<unknown>(NO_REMOTE);

  // Hydrate from localStorage and subscribe to remote-apply fan-out.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const follower = followerFor(key);

    const sub = (next: unknown) => {
      if (cancelled) return;
      // The key is gone (deleted in the cloud, or by another tab): back to
      // where the caller starts, which is what a reload would show.
      const value = next === undefined ? initialRef.current : next;
      // Mark this value as remote-sourced so the write effect skips
      // the push-back. Reference identity is the contract.
      remoteAppliedRef.current = value;
      setState(value as T);
      setHydratedKey(key);
    };
    let subs = subscribers.get(key);
    if (!subs) {
      subs = new Set();
      subscribers.set(key, subs);
    }
    subs.add(sub);

    // Hydrate from localStorage.
    //
    // BUG-S24: every hydration branch MUST arm `hydratedValueRef` before
    // `setState`. Hydration is not a user edit, but the write effect below
    // can't tell the difference — it saw `state !== NO_REMOTE`, fell through,
    // and called `markDirty()`. Merely MOUNTING a component therefore set
    // `dirty` on its blob adapter, and `BlobAdapter.pull()` early-returns
    // when dirty. So on every cold page load the initial pull was skipped and
    // `start()`'s tail flush pushed the LOCAL value over the cloud row:
    // device B's edit was destroyed by device A simply reloading, and a
    // fresh device with no localStorage pushed `initial` (e.g. `[]`) over the
    // real data. `lastPushedUpdatedAt` then matched our own push, so later
    // pulls short-circuited and the value never came back. This is the same
    // hazard BUG-S18 documents for the remote-apply path — that fix armed
    // the sentinel there but left the hydration path exposed.
    const hydrate = (value: T) => {
      if (cancelled) return;
      hydratedValueRef.current = value;
      remoteAppliedRef.current = NO_REMOTE;
      setState(value);
      snapshots.set(key, value);
      setHydratedKey(key);
    };
    try {
      const raw = latestStoredValue(key);
      if (raw !== null) {
        // Not a value held because it was too big to save: that one is the
        // work itself, and removing the key would lose the saved copy too.
        if (raw.length > MAX_STORED_CHARS && !unsavedStorageValues().has(key)) {
          localStorage.removeItem(key);
          hydrate(initialRef.current);
        } else {
          const parsed = JSON.parse(raw) as T | null;
          if (parsed === null && initialRef.current !== null) {
            hydrate(initialRef.current);
          } else {
            hydrate(parsed as T);
          }
        }
      } else {
        hydrate(initialRef.current);
      }
    } catch {
      hydrate(initialRef.current);
    }

    // Register the sync adapter once per key. The setSnapshot path stores
    // the new value into the module snapshot map, persists it to
    // localStorage, and fans it to every mounted hook.
    if (!registered.has(key)) {
      registered.add(key);
      registerBlobStore({
        storeKey: key,
        getSnapshot: () => snapshots.get(key) ?? null,
        setSnapshot: (next) => {
          snapshots.set(key, next);
          // BUG-S18: persist the remote value HERE. notifySubs reaches
          // EVERY mounted hook, and each one arms its own remoteAppliedRef
          // sentinel — so every hook's write effect skipped the
          // localStorage write and nobody stored the pulled value. A
          // reload before the next successful pull then resurrected the
          // stale local value, and the post-hydration write effect marked
          // it dirty, pushing the stale value back to Supabase with a
          // fresh LWW timestamp (undoing the remote edit).
          // What this key now holds: null once removed.
          let stored: string | null | undefined;
          try {
            if (next === undefined) {
              // Blob DELETE clears the snapshot — remove the key instead
              // of writing the literal string "undefined"
              // (JSON.stringify(undefined)), which would poison the next
              // hydration parse.
              stored = null;
              localStorage.removeItem(key);
            } else {
              stored = JSON.stringify(next);
              localStorage.setItem(key, stored);
            }
            reportStorageWriteSuccess(key);
          } catch (e) {
            if (process.env.NODE_ENV !== "production") {
              // eslint-disable-next-line no-console
              console.warn(`[useCloudPersisted] failed to persist remote key=${key}`, e);
            }
            reportStorageWriteFailure(key, stored);
          }
          follower.wrote(stored);
          notifySubs(key, next);
        },
        subscribe: (onChange) => {
          // Store the adapter's markDirty in a module map so every mounted
          // hook for this key can fire it from its write effect (the prior
          // per-hook Set captured a stale ref on first-hook unmount).
          adapterDirty.set(key, onChange);
          return () => adapterDirty.delete(key);
        },
        // The hooks follow this browser's other tabs, so a row it pushed is
        // read back from localStorage, not applied (blob-adapter.ts).
        thisBrowser: {
          inStep: () => follower.inStep,
          readStored: () => follower.readAgain(),
          stored: () => follower.stored(),
        },
      });
    }

    return () => {
      cancelled = true;
      subs?.delete(sub);
    };
  }, [key]);

  // Write to localStorage + notify peers + ping the adapter. The
  // remoteAppliedRef sentinel short-circuits both writes and the
  // markDirty when the state change was sourced from a remote pull.
  useEffect(() => {
    if (hydratedKey !== key) return;
    if (typeof window === "undefined") return;
    // One shot, and only once this key is hydrated: the run before that
    // mustn't use it up. A later return to the same value (an Undo) saves.
    const hydrated = hydratedValueRef.current;
    hydratedValueRef.current = NO_REMOTE;
    if (state === hydrated) return;
    if (state === remoteAppliedRef.current) {
      // This state arrived via the remote-apply sub. setSnapshot already
      // stored it in the module snapshot map AND localStorage (BUG-S18);
      // skipping here only suppresses the markDirty echo. Reset the
      // sentinel so a SUBSEQUENT local edit isn't mistakenly skipped.
      remoteAppliedRef.current = NO_REMOTE;
      return;
    }
    let stored: string | undefined;
    try {
      stored = JSON.stringify(state);
      localStorage.setItem(key, stored);
      reportStorageWriteSuccess(key);
    } catch (e) {
      if (process.env.NODE_ENV !== "production") {
        // eslint-disable-next-line no-console
        console.warn(`[useCloudPersisted] failed to persist key=${key}`, e);
      }
      reportStorageWriteFailure(key, stored);
    }
    followers.get(key)?.wrote(stored);
    const before = snapshots.get(key);
    snapshots.set(key, state);
    // Notify other mounted hooks for this key (within the same tab) so
    // they re-render with the new value. They re-enter via `sub` which
    // sets their own remoteAppliedRef sentinel, suppressing echo.
    notifySubs(key, state);
    // Trigger the adapter's debounced push, or record the edit.
    edited(key, before);
  }, [key, state, hydratedKey]);

  return [state, setState];
}
