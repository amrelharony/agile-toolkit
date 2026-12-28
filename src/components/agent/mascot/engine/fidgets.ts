/**
 * What Amr does with himself while he stands and waits (album-clips.ts FIDGETS): he
 * shifts his weight, folds his arms, looks round the room, checks the time. One every
 * quarter of a minute or so, never the same twice running, and none over anything
 * real: a cursor, a reaction or a hold simply takes over.
 *
 * Pure: the clock and the dice are handed in.
 */

import { pickFresh, remember } from "@/lib/agent/mascot/brain/choose";
import type { FidgetName } from "./album-clips";

/** Between one and the next, in ms. */
export const FIDGET_GAP = { min: 11_000, spread: 15_000 } as const;
/** Someone is typing or scrolling: he keeps still beside them. */
const QUIET_MS = 6000;
/** This much typing, then a rest this long, and he shakes his arms loose for them. */
export const LOOSEN = { keys: 160, windowMs: 3 * 60_000, restMs: 3500 } as const;

const EVERYDAY: readonly FidgetName[] = [
  "shiftLeft",
  "shiftRight",
  "look",
  "arms",
  "watch",
  "rock",
  "collar",
  "badge",
];
/** The ones that are hardly there come round more often. */
const WEIGHT: Partial<Record<FidgetName, number>> = {
  shiftLeft: 2,
  shiftRight: 2,
  look: 1.6,
  rock: 0.7,
};

export interface Fidgets {
  /** The visitor pressed a key. */
  key(t: number): void;
  /** The page moved under them. */
  scroll(t: number): void;
  /** He has something real to do: the wait starts again after it. */
  busy(t: number): void;
  /** The next one, when it's time for one (ms clock). */
  next(t: number): FidgetName | null;
}

export function createFidgets(random: () => number = Math.random, start = 0): Fidgets {
  const gap = () => FIDGET_GAP.min + random() * FIDGET_GAP.spread;
  let at = start + gap();
  let lately: FidgetName[] = [];
  let keys: number[] = [];
  let quietUntil = 0;
  let nosed = false;

  return {
    key(t) {
      keys = [...keys.filter((k) => t - k < LOOSEN.windowMs), t].slice(-LOOSEN.keys);
      quietUntil = t + QUIET_MS;
    },
    scroll(t) {
      quietUntil = Math.max(quietUntil, t + QUIET_MS / 2);
    },
    busy(t) {
      at = Math.max(at, t + 5000);
    },
    next(t) {
      const typed = keys.length >= LOOSEN.keys && t - keys[0] < LOOSEN.windowMs;
      if (typed && t - keys[keys.length - 1] > LOOSEN.restMs) {
        keys = [];
        at = t + gap();
        return "loosen";
      }
      if (t < at || t < quietUntil) return null;
      at = t + gap();
      // Once a visit, a fly lands on his nose.
      const pool = nosed || random() > 0.06 ? EVERYDAY : (["nose"] as const);
      const pick = pickFresh(pool, lately, random, (f) => WEIGHT[f] ?? 1);
      if (!pick) return null;
      if (pick === "nose") nosed = true;
      lately = remember(lately, pick, 4);
      return pick;
    },
  };
}
