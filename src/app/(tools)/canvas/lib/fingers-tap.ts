/**
 * A tap with two or three fingers at once: Undo and Redo on a board with
 * no keyboard (use-canvas-touch-gestures). Every finger has to stay about
 * where it landed and the last has to lift within FINGERS_TAP_MS of the
 * first landing, so a pinch, a two-finger pan and a hand resting on the
 * screen are none.
 */

/** From the first finger landing to the last lifting, ms, at most. */
export const FINGERS_TAP_MS = 350;
/** How far each finger may wander, px. */
export const FINGERS_TAP_PX = 12;

export interface FingersTap {
  down: (id: number, x: number, y: number, at: number) => void;
  move: (id: number, x: number, y: number) => void;
  /** A finger lifted: how many tapped together (2 or more) as the last does, else 0. */
  up: (id: number, at: number) => number;
  /** The fingers down now are no tap (a palm, a control, a lost touch). */
  spoil: () => void;
}

export function createFingersTap(): FingersTap {
  const down = new Map<number, { x: number; y: number }>();
  let most = 0;
  let since = 0;
  let spoilt = false;

  return {
    down(id, x, y, at) {
      if (down.size === 0) {
        most = 0;
        since = at;
        spoilt = false;
      }
      down.set(id, { x, y });
      most = Math.max(most, down.size);
    },
    move(id, x, y) {
      const from = down.get(id);
      if (from && Math.hypot(x - from.x, y - from.y) > FINGERS_TAP_PX) spoilt = true;
    },
    up(id, at) {
      if (!down.delete(id) || down.size > 0) return 0;
      return !spoilt && most >= 2 && at - since <= FINGERS_TAP_MS ? most : 0;
    },
    spoil() {
      spoilt = true;
    },
  };
}
