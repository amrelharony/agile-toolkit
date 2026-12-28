/**
 * Some answers exist only as drawn sheets (engine/reaction-clips.ts STAND_INS with
 * no stand-in: a knock back, the taps past a tickle, a fist bump). Nobody waits for
 * a download after a tap, so whoever would play one asks here first. When its sheet
 * isn't in, the answer is no, today's plays, and the sheet is on its way for the
 * next time.
 *
 * The mounted sprite holds the loader, so it answers; with none, nothing is ready.
 */

import type { MascotReaction } from "@/lib/agent/mascot/store";

type Gate = (reaction: MascotReaction) => boolean;
let gate: Gate | null = null;

/** The sprite's answer, while it's mounted. Returns the unmount. */
export function mountDrawnReady(next: Gate): () => void {
  gate = next;
  return () => {
    if (gate === next) gate = null;
  };
}

/** Whether this reaction's own drawing could play right now. Asking fetches it. */
export const drawnReady: Gate = (reaction) => gate?.(reaction) ?? false;
