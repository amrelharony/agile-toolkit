/**
 * A friend on its feet beside Amr: it walks in and out, stands there breathing and now
 * and then does something of its own, and answers the visitor's hand (a cursor close by,
 * a tap, being picked up, being let go of). It knows its sheets and their timing
 * (scripts.ts), nothing of the page: visit.ts tells it where to go, the layer
 * (mascot-company.tsx) draws the picture it hands back.
 *
 * Distances are in units (a px of the live sheet's cell; Amr stands 177), across from
 * where Amr's feet are at home (right is positive) and up from the floor.
 *
 * Pure: the clock and the dice are passed in.
 */

import { beats, beatsMs, slotAt, type Beat } from "../album-script";
import { friendOf, type FriendId } from "./scripts";
import { STAGE_SHEETS, type StageId } from "./stage-sheets";

/** One picture on the stage. */
export interface StagePicture {
  /** Who or what it's of: one picture each at a time. */
  key: string;
  sheet: StageId;
  /** 1 to 8. */
  slot: number;
  /** Where the sheet's `at` goes: across from Amr's own spot, and up from the floor. */
  x: number;
  y: number;
  /** A point of the sheet's cell, in units from its top left. */
  at: readonly [x: number, y: number];
  /** Turned round: a walk sheet going left. */
  flip: boolean;
  opacity: number;
  /** How big, against the sheet's own size. */
  k: number;
  /** In front of Amr: it's in the visitor's hand. */
  front: boolean;
}

export type ActorMode =
  | "away"
  | "walking"
  | "standing"
  | "near"
  | "tapped"
  | "carried"
  | "falling"
  | "landed";

export interface Actor {
  readonly id: FriendId;
  /** How big it is drawn, against its own sheets. */
  readonly size: number;
  mode(): ActorMode;
  /** Just standing there, and not in the middle of something of its own. */
  resting(): boolean;
  /** Where its feet are. */
  x(): number;
  /** Somewhere, at once: off the stage before it walks on. */
  put(x: number): void;
  /** Off on foot to `to`; `pace` above 1 hurries. */
  walk(to: number, now: number, pace?: number): void;
  /** Just stand there (after a scene, or as it stops). */
  stand(now: number): void;
  /** Its own thing, now, instead of in a while. */
  quirk(now: number): void;
  /** The cursor is close, or no longer. */
  near(on: boolean, now: number): void;
  tap(now: number): boolean;
  /** Picked up: it hangs from the visitor's hand, wherever that is. */
  lift(now: number): boolean;
  carry(x: number, y: number): void;
  /** Let go: it drops to the floor. */
  drop(now: number): void;
  /** So high above its place, and nothing under it any more: down it comes. */
  fall(from: number, now: number): void;
  /** Off the stage. */
  leave(): void;
  frame(now: number): StagePicture | null;
}

/** Breathing (every friend's sheet, row 1): in, out, and a blink every second or third. */
const BREATH_MS = 420;
const BLINK_MS = 120;
/** It does something of its own this often, and the first time soon after it stops. */
const QUIRK_MS = { min: 8000, more: 12_000, first: 2600 } as const;
/** A whole stride (two steps), in its own heights, at a walk and at a run. */
const STRIDE = { walk: 0.95, run: 1.35 } as const;
/** Pictures this quick are a run. */
const RUN_MS = 80;
/** And this slow stand still: a shoe that waits. */
const PAUSE_MS = 300;
/** How tall Amr is, in units: a friend's `tall` is a share of it. */
const AMR_TALL = 177;
/** How fast it drops, units/s². */
const GRAVITY = 2600;
/** A frame that came late doesn't throw it further than this. */
const LONGEST_MS = 100;

const parsed = new Map<string, readonly Beat[]>();
/** A line of beats, read once. */
export function timing(line: string): readonly Beat[] {
  let list = parsed.get(line);
  if (!list) parsed.set(line, (list = beats(line)));
  return list;
}

/** Where a friend's own feet are on one of its sheets. */
function feet(id: FriendId, sheet: StageId): readonly [number, number] {
  const { x, floor } = STAGE_SHEETS[sheet] as {
    x: Readonly<Record<string, number>>;
    floor: number;
  };
  return [x[id] ?? 0, floor];
}

/** How far it goes in each picture of its walk, in units a ms (0 while a foot waits). */
export function strideOf(id: FriendId, slotMs: number): number {
  const { tall, walk } = friendOf(id);
  if (slotMs >= PAUSE_MS) return 0;
  const line = timing(walk[1]);
  const moving = line.filter(([, ms]) => ms < PAUSE_MS);
  const quickest = Math.min(...moving.map(([, ms]) => ms));
  const stride = (quickest <= RUN_MS ? STRIDE.run : STRIDE.walk) * tall * AMR_TALL;
  return stride / moving.length / slotMs;
}

/** How long it takes to walk a distance, in ms: for staggering who sets off when. */
export function walkMs(id: FriendId, distance: number, size = 1): number {
  const line = timing(friendOf(id).walk[1]);
  const cycle = line.reduce((sum, [, ms]) => sum + strideOf(id, ms) * ms, 0);
  return cycle > 0 ? (Math.abs(distance) / (cycle * size)) * beatsMs(line) : 0;
}

/** `size`: how big it is drawn this time, against its own sheets. */
export function createActor(id: FriendId, random: () => number = Math.random, size = 1): Actor {
  const friend = friendOf(id);
  const [walkSheet, walkLine] = friend.walk;
  const [aliveSheet, quirkLine] = friend.alive;
  const [youSheet, nearLine, tapLine, carriedLine, dropLine] = friend.you;
  const grab = (STAGE_SHEETS[youSheet] as { grab?: readonly [number, number] }).grab ?? [0, 0];

  let mode: ActorMode = "away";
  let since = 0;
  let last = 0;
  let x = 0;
  let y = 0;
  let target = 0;
  let pace = 1;
  let walked = 0;
  let close = false;
  let doing: { since: number; line: readonly Beat[] } | null = null;
  let quirkAt = Infinity;
  let blinkIn = 2;
  let breathAt = 0;
  let falling = 0;

  const become = (next: ActorMode, now: number) => {
    mode = next;
    since = now;
    last = now;
  };
  const rest = (now: number, soon = false) => {
    become(close ? "near" : "standing", now);
    breathAt = now;
    doing = null;
    quirkAt = now + (soon ? QUIRK_MS.first : QUIRK_MS.min + random() * QUIRK_MS.more);
  };
  const picture = (
    sheet: StageId,
    slot: number,
    over: Partial<StagePicture> = {}
  ): StagePicture => ({
    key: id,
    sheet,
    slot,
    x,
    y,
    at: feet(id, sheet),
    flip: false,
    opacity: 1,
    k: size,
    front: false,
    ...over,
  });

  /** Row 1 of its own sheet: 1-2-3-2, and 4 in place of the second 2 now and then. */
  const breath = (now: number): number => {
    let t = now - breathAt;
    while (t >= BREATH_MS * 4) {
      t -= BREATH_MS * 4;
      breathAt += BREATH_MS * 4;
      blinkIn = blinkIn <= 1 ? 2 + Math.floor(random() * 2) : blinkIn - 1;
    }
    const i = Math.floor(t / BREATH_MS);
    if (i === 3 && blinkIn === 1 && t - BREATH_MS * 3 < BLINK_MS) return 4;
    return [1, 2, 3, 2][i] ?? 1;
  };

  const step = (now: number) => {
    const dt = Math.min(LONGEST_MS, Math.max(0, now - last)) * pace;
    last = now;
    const slotMs = (() => {
      const line = timing(walkLine);
      let t = walked % beatsMs(line);
      for (const [, ms] of line) {
        if (t < ms) return ms;
        t -= ms;
      }
      return line[0][1];
    })();
    walked += dt;
    const way = Math.sign(target - x);
    x += way * strideOf(id, slotMs) * size * dt;
    if (way === 0 || (target - x) * way <= 0) {
      x = target;
      rest(now, true);
    }
  };

  return {
    id,
    size,
    mode: () => mode,
    resting: () => mode === "standing" && !doing,
    x: () => x,
    put(to) {
      x = to;
      y = 0;
      mode = "away";
    },
    walk(to, now, faster = 1) {
      target = to;
      pace = faster;
      y = 0;
      if (mode !== "walking") {
        walked = 0;
        become("walking", now);
      }
    },
    stand(now) {
      y = 0;
      rest(now, true);
    },
    quirk(now) {
      if (mode === "standing") quirkAt = now;
    },
    near(on, now) {
      if (close === on) return;
      close = on;
      if (mode === "standing" && on) become("near", now);
      else if (mode === "near" && !on) rest(now);
    },
    tap(now) {
      if (mode !== "standing" && mode !== "near" && mode !== "tapped") return false;
      doing = null;
      become("tapped", now);
      return true;
    },
    lift(now) {
      if (mode === "away" || mode === "carried") return false;
      doing = null;
      become("carried", now);
      return true;
    },
    carry(toX, toY) {
      if (mode !== "carried") return;
      x = toX;
      y = toY;
    },
    drop(now) {
      if (mode !== "carried") return;
      // From the hand to its feet: where it hung from is above them.
      const [fx, fy] = feet(id, youSheet);
      x += (fx - grab[0]) * size;
      y = Math.max(0, y - (fy - grab[1]) * size);
      falling = 0;
      become("falling", now);
    },
    fall(from, now) {
      doing = null;
      y = Math.max(0, from);
      falling = 0;
      become("falling", now);
    },
    leave() {
      mode = "away";
    },
    frame(now) {
      if (mode === "away") return null;
      if (mode === "walking") {
        step(now);
        if (mode === "walking")
          return picture(walkSheet, slotAt(timing(walkLine), walked, true), { flip: target < x });
      }
      if (mode === "falling") {
        const dt = Math.min(LONGEST_MS, Math.max(0, now - last)) / 1000;
        last = now;
        falling += GRAVITY * dt;
        y = Math.max(0, y - falling * dt);
        if (y > 0) return picture(youSheet, slotAt(timing(carriedLine), now - since, true));
        become("landed", now);
      }
      if (mode === "carried")
        return picture(youSheet, slotAt(timing(carriedLine), now - since, true), {
          at: grab,
          front: true,
        });
      if (mode === "landed") {
        const line = timing(dropLine);
        if (now - since < beatsMs(line)) return picture(youSheet, slotAt(line, now - since));
        rest(now);
      }
      if (mode === "tapped") {
        const line = timing(tapLine);
        if (now - since < beatsMs(line)) return picture(youSheet, slotAt(line, now - since));
        rest(now);
      }
      if (mode === "near") return picture(youSheet, slotAt(timing(nearLine), now - since));
      if (!doing && now >= quirkAt) doing = { since: now, line: timing(quirkLine) };
      if (doing) {
        if (now - doing.since < beatsMs(doing.line))
          return picture(aliveSheet, slotAt(doing.line, now - doing.since));
        rest(now);
      }
      return picture(aliveSheet, breath(now));
    },
  };
}
