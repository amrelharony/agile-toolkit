"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useCloudPersisted } from "@/lib/sync/use-cloud-persisted";
import {
  latestStoredValue,
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
  unsavedStorageValues,
} from "@/lib/stores/storage-health";

/**
 * Persists state to localStorage under `key` AND mirrors to Supabase
 * per-user when signed in. Drop-in replacement that opts every existing
 * call site into cloud sync at zero migration cost.
 *
 * When signed out, the cloud-persisted implementation no-ops the sync
 * layer (no engine running) and behaves identically to the original
 * localStorage-only hook.
 */
export const usePersisted = useCloudPersisted;

/**
 * Original localStorage-only implementation, exported as
 * `usePersistedLocal` for callers that explicitly want to skip the
 * cloud sync (e.g. ephemeral per-device prefs that should never travel).
 *
 * Most code should keep using `usePersisted` — the cloud-aware shim
 * above. This export is the escape hatch.
 *
 * `followTabs` takes what another tab saves under the key, for a value both
 * tabs add to (who is out today). How a page is shown is left alone: two
 * tabs may show two things.
 */
export function usePersistedLocal<T>(
  key: string,
  initial: T,
  { followTabs = false }: { followTabs?: boolean } = {}
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(initial);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  // Track the initial value once so callers that pass a new object literal on
  // each render don't trigger a reset (useState already captures it on mount,
  // but we also need a stable reference for key-change reset below).
  const initialRef = useRef(initial);
  // What was just taken from another tab: saved already, not written back.
  const takenRef = useRef<{ value: T } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    try {
      const raw = latestStoredValue(key);
      if (raw !== null) {
        // Cap read size so a malicious or corrupted slot can't freeze parse
        // (a value this page couldn't save is neither).
        if (raw.length > 5 * 1024 * 1024 && !unsavedStorageValues().has(key)) {
          localStorage.removeItem(key);
          if (!cancelled) {
            setState(initialRef.current);
            setHydratedKey(key);
          }
          return;
        }
        const parsed = JSON.parse(raw) as T | null;
        // `JSON.parse("null")` returns null — only adopt as state if T is
        // nullable (we can't tell at runtime, so the caller's `initial` is
        // our safest default when null is parsed).
        if (parsed === null && initialRef.current !== null) {
          if (!cancelled) {
            setState(initialRef.current);
            setHydratedKey(key);
          }
          return;
        }
        if (!cancelled) {
          setState(parsed as T);
          setHydratedKey(key);
        }
      } else {
        // No persisted value: reset to current `initial` for this key so a
        // mid-session key change doesn't bleed prior data through.
        if (!cancelled) {
          setState(initialRef.current);
          setHydratedKey(key);
        }
      }
    } catch {
      // Corrupted JSON — fall back to initial state.
      if (!cancelled) {
        setState(initialRef.current);
        setHydratedKey(key);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [key]);

  useEffect(() => {
    if (!followTabs || hydratedKey !== key) return;
    const take = (e: StorageEvent) => {
      if (e.key !== null && e.key !== key) return;
      let value = initialRef.current;
      try {
        if (e.storageArea !== null && e.storageArea !== localStorage) return;
        const raw = localStorage.getItem(key);
        if (raw === null) reportStorageWriteSuccess(key);
        // This tab's own last save didn't fit: it holds the only copy.
        else if (unsavedStorageValues().has(key)) return;
        else value = (JSON.parse(raw) as T | null) ?? value;
      } catch {
        return;
      }
      takenRef.current = { value };
      setState(value);
    };
    window.addEventListener("storage", take);
    return () => window.removeEventListener("storage", take);
  }, [followTabs, hydratedKey, key]);

  useEffect(() => {
    // Only write when the state we hold actually belongs to the current key.
    // Without this check, a key change of "a"→"b" would race: state still
    // holds "a"'s value until the read effect runs, and this write effect
    // would write that value into "b"'s slot, corrupting "b".
    if (hydratedKey !== key) return;
    if (typeof window === "undefined") return;
    const taken = takenRef.current;
    takenRef.current = null;
    if (taken && Object.is(taken.value, state)) return;
    let value: string | undefined;
    try {
      value = JSON.stringify(state);
      localStorage.setItem(key, value);
      reportStorageWriteSuccess(key);
    } catch (e) {
      // Quota / serialization errors. The state lives on in memory; the
      // shell's storage banner tells the user and offers a backup.
      if (process.env.NODE_ENV !== "production") {
        // eslint-disable-next-line no-console
        console.warn(`[usePersisted] failed to persist key=${key}`, e);
      }
      reportStorageWriteFailure(key, value);
    }
  }, [key, state, hydratedKey]);

  return [state, setState];
}
