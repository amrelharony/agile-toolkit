/**
 * Amr in your hand (docs/mascot/album-sheets.json A021 to A026, A158): picked up he
 * looks at the gap under his shoes; held still he enjoys the view; carried sideways his
 * legs trail behind; hurried along he runs on air, and swims once he's got used to it.
 * Shaken, he's shaken, and says so. Pushed against the side of the screen, he's squashed.
 *
 * It picks a picture from what the hand is doing. Each mood of it needs its own sheet
 * and gives way to a plainer one until that's in; with none, null, and the live clips'
 * three pictures carry him as before (mascot-sprite.tsx liftedFrame). Pure: the hand and
 * the clock come in.
 */

import type { FrameId, PackId } from "../mascot-packs";
import { beats, beatsMs, slotAt, type Beat } from "./album-script";

/** What the hand is doing now. */
export interface Hand {
  /** Px/s, right and down. */
  vx: number;
  vy: number;
  /** The side of the screen it's pushing him against. */
  against: "left" | "right" | null;
}

export interface CarryFrame {
  f: FrameId;
  /** Sheet px from where the hand has him: a squeeze meets the edge itself. */
  x: number;
}

const PICKUP = beats("1-3:70 4:250 5-7:110");
const VIEW = beats("1:600 2:500 3:700 4:450 5:550 6:120 7:1200 8:160");
const RUN = beats("1:100 4-5:100 8:100");
const SWIM = beats("1:250 2-7:130 8:350");
const SHAKE = beats("1-4:55");
const SHAKEN = beats("5-6:180 7:280 8:1000");

/** Sideways faster than this (px/s) and his legs trail; slower than the second, they don't. */
const SWING_V = { on: 150, off: 80 } as const;
/** Faster than this, any way but straight sideways, and he runs. */
const RUN_V = { on: 950, off: 550 } as const;
/** Carried this long, he swims rather than swings. */
const SWIM_MS = 4000;
/** A shake: this many turns, each faster than this, within this long. */
const SHAKE_TURNS = { n: 4, v: 420, ms: 900, over: 260 } as const;
/** Each mood lasts at least this long, so he doesn't flicker between two. */
const SETTLE_MS = 200;
/** One picture of a swing or a squeeze. */
const LEAN_MS = 85;
/** The squeezed pictures stand a little in from the cell's side. */
const SQUEEZE_X = { left: -16, right: 15 } as const;

type Mood =
  | "pickup"
  | "view"
  | "swingR"
  | "swingL"
  | "run"
  | "swim"
  | "shake"
  | "shaken"
  | "squeeze";

const PACK_OF: Record<Mood, PackId> = {
  pickup: "a021",
  view: "a022",
  swingR: "a023",
  swingL: "a023",
  run: "a024",
  swim: "a025",
  shake: "a026",
  shaken: "a026",
  squeeze: "a158",
};

export interface Carry {
  /** The picture for now; null when no sheet for it is in yet. */
  frame(t: number, hand: Hand, ready: (pack: PackId) => boolean): CarryFrame | null;
}

/** One carry, from picked up to let go: make a new one for each. */
export function createCarry(start: number): Carry {
  let mood: Mood = "pickup";
  let since = start;
  let lastDir = 0;
  let turns: number[] = [];
  let shookAt = -Infinity;
  /** How far into a swing or a squeeze he is, 0 to 3, and when that last changed. */
  let lean = 0;
  let leanAt = start;
  let side: "left" | "right" = "right";

  const become = (next: Mood, t: number) => {
    if (next === mood) return;
    mood = next;
    since = t;
    lean = 0;
    leanAt = t;
  };

  /** Lean one picture further, or back. */
  const leanTo = (to: number, t: number) => {
    if (lean === to) {
      leanAt = t;
      return;
    }
    if (t - leanAt < LEAN_MS) return;
    lean += Math.sign(to - lean);
    leanAt = t;
  };

  const at = (pack: PackId, list: readonly Beat[], t: number, loop: boolean): CarryFrame => ({
    f: `${pack}.${slotAt(list, t - since, loop)}` as FrameId,
    x: 0,
  });

  return {
    frame(t, hand, ready) {
      const speed = Math.hypot(hand.vx, hand.vy);
      const dir = Math.abs(hand.vx) > SHAKE_TURNS.v ? Math.sign(hand.vx) : 0;
      if (dir && lastDir && dir !== lastDir) turns = [...turns, t];
      if (dir) lastDir = dir;
      turns = turns.filter((x) => t - x < SHAKE_TURNS.ms);
      if (turns.length >= SHAKE_TURNS.n && ready("a026")) {
        shookAt = t;
        become("shake", t);
      }

      const settled = t - since >= SETTLE_MS;
      const swinging = mood === "swingR" || mood === "swingL";
      const calm = () => {
        const run = speed > (mood === "run" ? RUN_V.off : RUN_V.on);
        const steep = Math.abs(hand.vy) > Math.abs(hand.vx) * 0.8;
        if (hand.against && ready("a158")) return "squeeze" as const;
        if (run && steep && ready("a024")) return "run" as const;
        if (Math.abs(hand.vx) > (swinging ? SWING_V.off : SWING_V.on)) {
          if (t - start > SWIM_MS && hand.vx > 0 && ready("a025")) return "swim" as const;
          if (ready("a023")) return hand.vx > 0 ? ("swingR" as const) : ("swingL" as const);
        }
        return "view" as const;
      };

      if (mood === "shake") {
        if (t - shookAt > SHAKE_TURNS.over && !turns.length) become("shaken", t);
      } else if (mood === "shaken") {
        if (t - since > beatsMs(SHAKEN)) become(calm(), t);
      } else if (mood === "pickup") {
        const next = calm();
        const early = next !== "view" && t - since > 420;
        if (early || t - since > beatsMs(PICKUP) + 260 || !ready("a021")) become(next, t);
      } else if (mood === "squeeze") {
        if (!hand.against && lean === 0) become(calm(), t);
      } else if (settled) become(calm(), t);

      if (!ready(PACK_OF[mood])) return ready("a022") ? at("a022", VIEW, t, true) : null;

      switch (mood) {
        case "pickup":
          return t - since < beatsMs(PICKUP) ? at("a021", PICKUP, t, false) : { f: "a021.8", x: 0 };
        case "view":
          return at("a022", VIEW, t, true);
        case "run":
          return at("a024", RUN, t, true);
        case "swim":
          return at("a025", SWIM, t, true);
        case "shake":
          return at("a026", SHAKE, t, true);
        case "shaken":
          return at("a026", SHAKEN, t, false);
        case "swingR":
        case "swingL": {
          // Up to the full trail, then a little back and forth while the hand keeps going.
          const fast = Math.abs(hand.vx) > SWING_V.on;
          const far = fast ? (Math.floor((t - since) / 320) % 2 ? 1 : 2) : 0;
          leanTo(t - since < LEAN_MS * 3 ? 2 : far, t);
          return { f: `a023.${(mood === "swingR" ? 1 : 5) + lean}` as FrameId, x: 0 };
        }
        case "squeeze": {
          if (hand.against) side = hand.against;
          leanTo(hand.against ? 3 : 0, t);
          return {
            f: `a158.${(side === "left" ? 1 : 5) + lean}` as FrameId,
            x: lean >= 2 ? SQUEEZE_X[side] : 0,
          };
        }
      }
    },
  };
}
