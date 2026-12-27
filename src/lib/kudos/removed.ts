/**
 * Says that a kudos was removed on purpose, to whoever keeps a copy of it.
 *
 * The removal action also runs in a visitor's tab, so it can't import the
 * owner's cloud queue (cloud-sync.ts), which posts to the server. The queue
 * listens here instead while it is installed, and only the owner installs it.
 */

import type { Kudos } from "@/lib/stores/workspace-types";

const listeners = new Set<(kudos: Kudos) => void>();

export function onKudosRemoved(listener: (kudos: Kudos) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function tellKudosRemoved(kudos: Kudos): void {
  listeners.forEach((listener) => listener(kudos));
}
