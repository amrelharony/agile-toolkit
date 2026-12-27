"use client";

import { useEffect } from "react";
import { syncEngine } from "@/lib/sync/engine";
import { useOwnerSyncGate } from "@/lib/sync/owner-sync-gate";
import { installKudosCloudSync, uninstallKudosCloudSync } from "./cloud-sync";
import { resetKudosBackfillLatch, runKudosBackfillIfNeeded } from "./backfill";
import { useGuestCards } from "./guest-cards";

/**
 * Owner-only half of the kudos cloud mirror. Mounted under <AuthProvider>
 * in the app shell.
 *
 * Cloud-sync and the backfill POST to `/api/kudos`, which only the owner
 * may call — visitors on the public site keep their kudos in the browser.
 * They start once the verified owner is signed in AND any pending "merge
 * or discard visitor data?" decision is settled (so the backfill never
 * uploads kudos the owner chose to discard), and stop again on sign-out.
 * The cards squad guests sent come the other way at the same time.
 *
 * The local-only receive bridge stays in the app shell for everyone.
 */
export function KudosOwnerBridge() {
  const enabled = useOwnerSyncGate();
  useGuestCards(enabled);

  useEffect(() => {
    if (!enabled) return;
    let open = true;
    installKudosCloudSync();
    // Once the account's own copy has been read: before that, this browser's
    // copy can still hold a kudos removed on another device or over MCP, and
    // the backfill would put its row back.
    void syncEngine.whenReady().then(() => {
      if (open) void runKudosBackfillIfNeeded();
    });
    return () => {
      open = false;
      uninstallKudosCloudSync();
      // Kudos sent while the gate is closed aren't queued for cloud sync;
      // the next gate opening (sign-in, merge) must backfill them, even in
      // this same tab session.
      resetKudosBackfillLatch();
    };
  }, [enabled]);

  return null;
}
