/**
 * When a cursor comes up to Amr he meets it (docs/mascot/album-sheets.json A085, A086,
 * A094): on his left he leans over and reaches out a fingertip; on his right he bends
 * an ear to it; above him he stretches up after it, and he ducks down as it drops to
 * his shoes. Leave, or leave it lying there, and he straightens up again.
 *
 * It only picks pictures; he never moves off his spot, so what's under the cursor stays
 * put. A cursor on its way past, or already on him (interactions/touch.ts has that), gets
 * nothing here. Pure: the pointer and the clock come in, a frame or nothing comes out.
 */

import type { FrameId } from "../mascot-packs";

type Way = "left" | "right" | "up" | "down";

/** Each way he turns, picture by picture; the last one is held. */
const WAYS: Record<Way, readonly FrameId[]> = {
  left: ["a086.1", "a086.2", "a086.3", "a086.4"],
  right: ["a085.5", "a085.6", "a085.7", "a085.8"],
  up: ["a094.2", "a094.3", "a094.4"],
  down: ["a094.5", "a094.6", "a094.7", "a094.8"],
};
/** The sheets it draws from. */
export const NEAR_PACKS = ["a085", "a086", "a094"] as const;

/** This close to his figure (px from its edge) is up to him; and this far is gone. */
export const NEAR_PX = 110;
const GONE_PX = 150;
/** Faster than this (px/s) is a cursor on its way somewhere else. */
const PASSING = 900;
/** One picture on the way in, and on the way back. */
const IN_MS = 100;
const OUT_MS = 70;
/** A cursor left lying there: he loses interest until it moves again. */
const BORED_MS = 4500;
/** It has to move this far (px) to interest him again. */
const STIR_PX = 14;

/** His figure on the screen. */
export interface NearBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Near {
  /** The cursor is here now. */
  move(x: number, y: number, t: number, box: NearBox): void;
  /** It left the window, or something else has his attention. */
  leave(): void;
  /** The picture for now, or null when he's back to himself. Call it every tick. */
  frame(t: number): FrameId | null;
}

/** How far a point is from the edge of the box (0 inside). */
export function distanceTo(box: NearBox, x: number, y: number): number {
  const dx = Math.max(box.left - x, 0, x - box.left - box.width);
  const dy = Math.max(box.top - y, 0, y - box.top - box.height);
  return Math.hypot(dx, dy);
}

/** Where the cursor is beside him. `was` keeps him from dithering on a border. */
export function wayTo(box: NearBox, x: number, y: number, was: Way | null = null): Way {
  const up = (y - box.top) / box.height;
  const across = (x - box.left - box.width / 2) / box.width;
  const slack = 0.06;
  if (up < (was === "up" ? slack : -slack)) return "up";
  if (up > 0.8 + (was === "down" ? -slack : slack)) return "down";
  if (was === "left" && across < slack) return "left";
  if (was === "right" && across > -slack) return "right";
  return across < 0 ? "left" : "right";
}

export function createNear(): Near {
  let last: { x: number; y: number; t: number } | null = null;
  /** Where it was when he lost interest. */
  let dull: { x: number; y: number } | null = null;
  let want: Way | null = null;
  let way: Way | null = null;
  let step = -1;
  let steppedAt = 0;

  return {
    move(x, y, t, box) {
      const from = last;
      const speed =
        from && t > from.t ? (Math.hypot(x - from.x, y - from.y) / (t - from.t)) * 1000 : 0;
      last = { x, y, t };
      const d = distanceTo(box, x, y);
      if (d === 0 || d > (want ? GONE_PX : NEAR_PX)) {
        want = null;
        dull = null;
        return;
      }
      if (dull) {
        if (Math.hypot(x - dull.x, y - dull.y) < STIR_PX) return;
        dull = null;
      }
      if (!want && speed > PASSING) return;
      want = wayTo(box, x, y, want);
    },
    leave() {
      want = null;
      last = null;
    },
    frame(t) {
      if (want && last && t - last.t > BORED_MS) {
        dull = { x: last.x, y: last.y };
        want = null;
      }
      if (way !== want && step < 0) {
        way = want;
        steppedAt = t - IN_MS;
      }
      if (!way) return null;
      if (way === want) {
        while (step < WAYS[way].length - 1 && t - steppedAt >= IN_MS) {
          step += 1;
          steppedAt = Math.max(steppedAt + IN_MS, t - IN_MS + 1);
        }
      } else {
        // Straighten up first, then turn to where it is now.
        while (step >= 0 && t - steppedAt >= OUT_MS) {
          step -= 1;
          steppedAt = Math.max(steppedAt + OUT_MS, t - OUT_MS + 1);
        }
        if (step < 0) {
          way = null;
          return null;
        }
      }
      return WAYS[way][Math.max(0, step)];
    },
  };
}

/** A cursor turning back on itself this many times, close by, in this long, is teasing him. */
const FLUTTER = { turns: 5, ms: 1600, px: 220, cooldownMs: 45_000 } as const;

/** Tells a cursor fluttering round him, for the dive he makes at it (A087). */
export function createFlutter() {
  let turns: number[] = [];
  let last: { x: number; dir: number } | null = null;
  let lastAt = -Infinity;
  return {
    sample(x: number, y: number, t: number, box: NearBox): boolean {
      if (distanceTo(box, x, y) > FLUTTER.px) {
        turns = [];
        last = null;
        return false;
      }
      if (!last) {
        last = { x, dir: 0 };
        return false;
      }
      const dx = x - last.x;
      if (Math.abs(dx) < 24) return false;
      const dir = Math.sign(dx);
      if (last.dir && dir !== last.dir) turns = [...turns.filter((at) => t - at < FLUTTER.ms), t];
      last = { x, dir };
      if (turns.length < FLUTTER.turns || t - lastAt < FLUTTER.cooldownMs) return false;
      lastAt = t;
      turns = [];
      return true;
    },
  };
}
