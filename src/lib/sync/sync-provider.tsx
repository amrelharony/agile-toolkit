"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { getAuthBrowserClient } from "@/lib/auth/supabase-browser";
import { syncEngine } from "./engine";
import { loadToolStores } from "./load-tool-stores";
import { useOwnerSyncGate } from "./owner-sync-gate";
import { resetCloudPersistedRegistry } from "./use-cloud-persisted";

/**
 * Mounts once under <AuthProvider>. Owns the engine lifecycle:
 *
 *   SIGNED_IN  → start engine: pull all registered adapters, subscribe realtime
 *   SIGNED_OUT → stop engine: clear subscriptions, drop dirty queue
 *
 * "Signed in" means the owner sync gate is open: the server-verified owner,
 * with any "work created while signed out: merge or discard?" question
 * answered — the engine's first push would otherwise upload a visitor's
 * local data to the owner's cloud workspace (see owner-sync-gate.ts).
 *
 * No render output — pure side-effect provider. Tools register their
 * stores at module load (well before this component mounts); the engine
 * keeps the registrations and starts/stops them as auth flips. Once the
 * first pull is done it loads the tool stores whose tools aren't open
 * (tool-stores.ts), so they sync too.
 *
 * BUG-S6: when the signed-in user changes (sign out, then a different
 * user signs in on the same browser), we MUST clear the per-key
 * adapter registry (snapshots + adapterDirty + registered)
 * so the new user doesn't inherit the previous user's local cache.
 * Otherwise their first edit would upload the previous user's workspace
 * to the new user's Supabase row.
 */
export function CloudSyncProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const gateOpen = useOwnerSyncGate();
  const supabase = getAuthBrowserClient();
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!gateOpen || !user || !supabase) {
      if (lastUserIdRef.current !== null) {
        // User just transitioned to unauthenticated — clear the
        // per-key cache so a future sign-in starts fresh.
        resetCloudPersistedRegistry();
        lastUserIdRef.current = null;
      }
      syncEngine.stop();
      return;
    }
    if (lastUserIdRef.current && lastUserIdRef.current !== user.id) {
      // Different user signing in on the same tab. Wipe the previous
      // user's adapter cache before starting the new engine.
      resetCloudPersistedRegistry();
    }
    lastUserIdRef.current = user.id;
    let stopped = false;
    // No connection when they were due: they are tried again once it's back,
    // or when the person comes back to the tab. Sign-out tries too.
    const loadStores = () => {
      loadToolStores().catch(() => {
        if (stopped) return;
        window.addEventListener("online", onWake);
        window.addEventListener("focus", onWake);
        document.addEventListener("visibilitychange", onWake);
      });
    };
    const stopListening = () => {
      window.removeEventListener("online", onWake);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
    const onWake = () => {
      if (document.visibilityState === "hidden") return;
      stopListening();
      loadStores();
    };
    void syncEngine.start(supabase, user.id).then(() => {
      if (!stopped) loadStores();
    });
    return () => {
      stopped = true;
      stopListening();
      // Engine.stop is idempotent; safe to call on unmount or status flip.
      syncEngine.stop();
    };
  }, [gateOpen, user, supabase]);

  return <>{children}</>;
}
