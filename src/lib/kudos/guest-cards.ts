"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { withoutSignals } from "@/lib/signals/signal-bridge";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Kudos } from "@/lib/stores/workspace-types";
import { syncEngine } from "@/lib/sync/engine";
import { isKudosRemovalPending } from "./cloud-sync";
import { parseKudos } from "./parse";

/** The wall's own cap (upsertKudos), and the most the route answers at once. */
const WALL_CAP = 500;
const LOAD_LIMIT = 200;

/**
 * Put the cards squad guests sent on the owner's wall. The live room only
 * brings the ones sent while /kudos is open; the rest wait in the kudos
 * table, where the guest's page saved them. Takes the newest 200.
 *
 * Loaded quietly: a card from last week shouldn't play a sound, light the
 * beacon or pay XP today. It isn't posted back either: it came from there.
 */
async function loadGuestCards(signal: AbortSignal): Promise<void> {
  const wallIds = () => new Set((useWorkspaceStore.getState().kudos ?? []).map((k) => k.id));
  const before = wallIds();
  let rows: unknown;
  try {
    const res = await fetch(`/api/kudos?guests=1&limit=${LOAD_LIMIT}`, {
      cache: "no-store",
      signal,
    });
    if (!res.ok) return;
    rows = ((await res.json()) as { kudos?: unknown } | null)?.kudos;
  } catch {
    return; // Offline: the next visit asks again.
  }
  if (signal.aborted || !Array.isArray(rows)) return;

  const wall = useWorkspaceStore.getState().kudos ?? [];
  const onWall = wallIds();
  const missing: Kudos[] = [];
  for (const row of rows) {
    const parsed = parseKudos(row);
    if (!parsed.ok) continue;
    const { id, sentAt } = parsed.kudos;
    // `before`: on the wall when this was asked and removed since.
    if (onWall.has(id) || before.has(id) || isKudosRemovalPending(id)) continue;
    // The database writes "+00:00"; the wall's own cards end in "Z".
    missing.push({ ...parsed.kudos, sentAt: new Date(sentAt).toISOString() });
  }
  // By date, not at the end: the last cards are the ones guests are sent.
  const next = [...wall, ...missing]
    .sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt))
    .slice(-WALL_CAP);
  if (!next.some((k) => !onWall.has(k.id))) return;
  withoutSignals(() => useWorkspaceStore.setState({ kudos: next }));
}

/**
 * Load them when the owner's sync starts, on coming to /kudos (a tab can stay
 * open for days), and on coming back to the tab (a phone that slept missed
 * the live ones). Only once the account's own copy has been read: a card
 * that is already there must not go out again as a new one.
 */
export function useGuestCards(enabled: boolean): void {
  const onKudos = usePathname() === "/kudos";
  useEffect(() => {
    if (!enabled) return;
    const stop = new AbortController();
    const load = () => {
      if (document.visibilityState === "hidden") return;
      void syncEngine.whenReady().then(() => {
        if (!stop.signal.aborted) return loadGuestCards(stop.signal);
      });
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      stop.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [enabled, onKudos]);
}
