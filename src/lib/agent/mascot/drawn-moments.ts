"use client";

/**
 * His panel closed on him: a wink and a small salute, now that it is drawn
 * (docs/mascot/reaction-sheets.json; the clip is in components/agent/mascot/
 * engine/reaction-clips.ts). It checks reactionPlays() first, so until its
 * sheet has shipped nothing is queued.
 */

import { reactionPlays } from "@/components/agent/mascot/engine/sprite-poses";
import { troubleRecent } from "./companion";
import { useMascotStore, type MascotReaction } from "./store";
import type { PanelCloseReason } from "./use-panel-focus";

/** One goodbye in this long, however often the panel is opened and shut. */
export const GOODBYE_EVERY_MS = 60_000;

/** Queue it if he's on screen, free, and it has something to play. It is now or not at all. */
function offer(r: MascotReaction): boolean {
  const m = useMascotStore.getState();
  if (!m.ready || m.acting || m.reactionQueue.length || !reactionPlays(r)) return false;
  m.queueReaction(r);
  return true;
}

/** The visitor shut the panel themselves. A tap on him has its own answer, and a link leaves. */
const SHUT_BY_HAND: ReadonlySet<PanelCloseReason> = new Set<PanelCloseReason>([
  "escape",
  "close-button",
  "shortcut",
  "back",
]);

let lastGoodbye = -Infinity;

/** His panel just closed: a small goodbye, unless something went wrong lately. */
export function sayGoodbye(reason: PanelCloseReason, now: number = Date.now()): boolean {
  if (!SHUT_BY_HAND.has(reason) || troubleRecent(now)) return false;
  if (now - lastGoodbye < GOODBYE_EVERY_MS || !offer("goodbye")) return false;
  lastGoodbye = now;
  return true;
}

/** Test-only. */
export function __resetGoodbyeForTests(): void {
  lastGoodbye = -Infinity;
}
