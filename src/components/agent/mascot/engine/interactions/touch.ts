/**
 * Touching Amr without tapping (docs/mascot/AMR-ART-BRIEF.md, S04 and S09):
 *
 *   • a long-press answers the part touched, with a high five for hands or torso;
 *   • a mouse resting on him invites the matching gesture (fine pointers only);
 *   • a mouse stroking sideways across his head pats it, toward the stroke.
 *
 * Taps are clicks.ts, dragging is the host's. Pure apart from timers; the host
 * feeds it pointer positions within his figure's box.
 */

import type { MascotHold, MascotReaction } from "@/lib/agent/mascot/store";
import { gestureAt, type Zone } from "./clicks";

export interface TouchHooks {
  playNow(r: MascotReaction): void;
  hold(h: MascotHold, on: boolean): void;
  sound(): void;
  /** Whether an answer that's only drawn is in (engine/drawn-ready.ts). Asking fetches it. */
  ready?(r: MascotReaction): boolean;
  now?: () => number;
}

export interface TouchPoint {
  x: number;
  y: number;
  /** His figure's box on screen. */
  box: { left: number; top: number; width: number; height: number };
  pointerType: string;
}

export const LONG_PRESS_MS = 500;
const PRESS_SLOP = 8;
const FOLLOW_UP_MS = 8000;
export const DWELL_MS = 650;
const DWELL_SLOP = 6;
const BASHFUL_COOLDOWN_MS = 20_000;
const STROKE_MS = 500;
/** A stroke covers this much of his head's width. */
const STROKE_SPAN = 0.55;
const PAT_COOLDOWN_MS = 1500;
/** The head is the top third of his figure's box. */
const HEAD_SHARE = 0.34;

/** Relative to the visible hit strip, 84 × 177 in the source sheet.
 * Broader bands for a fingertip. The entire figure still opens Ask Amr. */
export function zoneAt(p: Pick<TouchPoint, "x" | "y" | "box">): Zone {
  const { width, height, top, left } = p.box;
  if (!width || !height) return "body";
  const y = (p.y - top) / height;
  const lateral = Math.abs((p.x - left) / width - 0.5);
  if (y < HEAD_SHARE) {
    if (y >= 0.1 && y <= 0.26) return lateral > 0.2 ? "ear" : "eyes";
    return "head";
  }
  if (y >= 0.68) return "legs";
  if (lateral > 0.18) return "hand";
  return "body";
}

export interface TouchInteraction {
  down(p: TouchPoint): void;
  /** The pointer moved over him, pressed or not. */
  move(p: TouchPoint, pressed: boolean): void;
  leave(): void;
  /** Released. True when that was a long-press: swallow the click that follows. */
  up(): boolean;
  /** The press became a drag. */
  dragStart(): void;
  dispose(): void;
}

export function createTouchInteraction(hooks: TouchHooks): TouchInteraction {
  const now = hooks.now ?? (() => Date.now());

  let pressAt: { x: number; y: number } | null = null;
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  let held: Zone | null = null;
  let lastRelease = -Infinity;
  let lastGesture: MascotReaction | null = null;
  let gesture: MascotReaction | null = null;
  /** The hand he's holding out until you let go. */
  let offering: "highFive" | "fistBump" | null = null;

  let dwellAt: { x: number; y: number } | null = null;
  let dwellTimer: ReturnType<typeof setTimeout> | undefined;
  let dwelled = false;
  let lastBashful = -Infinity;

  let stroke: { x: number; t: number }[] = [];
  let lastPat = -Infinity;

  const stopPress = () => {
    clearTimeout(pressTimer);
    pressTimer = undefined;
    pressAt = null;
  };
  const stopHold = () => {
    const offered = offering;
    offering = null;
    held = null;
    if (offered) hooks.hold(offered, false);
    return offered;
  };
  const stopDwell = () => {
    clearTimeout(dwellTimer);
    dwellTimer = undefined;
    dwellAt = null;
  };

  function down(p: TouchPoint): void {
    stopDwell();
    stopPress();
    stopHold();
    pressAt = { x: p.x, y: p.y };
    pressTimer = setTimeout(() => {
      pressTimer = undefined;
      if (!pressAt) return;
      // Only a palm waits for the matching release. Other gestures play
      // once as the hold registers, even if the finger stays much longer.
      held = zoneAt(p);
      const left = p.x < p.box.left + p.box.width / 2;
      gesture = gestureAt(held, left ? "left" : "right");
      // A second hand held on his, right after the first: a fist this time.
      const fist =
        gesture === lastGesture && held === "hand" && now() - lastRelease <= FOLLOW_UP_MS;
      if (fist && hooks.ready?.("fistBump")) {
        offering = "fistBump";
        hooks.hold("fistBump", true);
        gesture = null;
      } else if (gesture === lastGesture && now() - lastRelease <= FOLLOW_UP_MS) {
        const followUp: Record<Zone, MascotReaction> = {
          eyes: "wink",
          head: "hairTidy",
          ear: left ? "listenCloserLeft" : "listenCloserRight",
          legs: left ? "heelTapLeft" : "heelTapRight",
          hand: "fingersWave",
          body: "bashful",
        };
        hooks.playNow(followUp[held]);
        gesture = null; // The third hold starts a fresh pair.
      } else if (held === "hand" || held === "body") {
        offering = "highFive";
        hooks.hold("highFive", true);
      } else hooks.playNow(gesture);
      hooks.sound();
    }, LONG_PRESS_MS);
  }

  function hover(p: TouchPoint): void {
    if (p.pointerType !== "mouse") return;
    // Resting on him.
    if (!dwellAt || Math.hypot(p.x - dwellAt.x, p.y - dwellAt.y) > DWELL_SLOP) {
      clearTimeout(dwellTimer);
      dwellAt = { x: p.x, y: p.y };
      if (!dwelled) {
        dwellTimer = setTimeout(() => {
          dwellTimer = undefined;
          if (now() - lastBashful < BASHFUL_COOLDOWN_MS) return;
          dwelled = true;
          lastBashful = now();
          hooks.playNow(
            gestureAt(zoneAt(p), p.x < p.box.left + p.box.width / 2 ? "left" : "right")
          );
        }, DWELL_MS);
      }
    }
    // Stroking across his head.
    if (p.y - p.box.top >= p.box.height * HEAD_SHARE) {
      stroke = [];
      return;
    }
    const t = now();
    stroke.push({ x: p.x, t });
    stroke = stroke.filter((s) => t - s.t <= STROKE_MS);
    const dx = stroke[stroke.length - 1].x - stroke[0].x;
    const monotone = stroke.every(
      (s, i) => i === 0 || Math.sign(s.x - stroke[i - 1].x) !== -Math.sign(dx)
    );
    if (monotone && Math.abs(dx) > p.box.width * STROKE_SPAN && t - lastPat > PAT_COOLDOWN_MS) {
      lastPat = t;
      stopDwell();
      dwelled = true;
      stroke = [];
      hooks.playNow(dx < 0 ? "patLeft" : "patRight");
    }
  }

  function move(p: TouchPoint, pressed: boolean): void {
    if (pressed) {
      if (pressAt && Math.hypot(p.x - pressAt.x, p.y - pressAt.y) > PRESS_SLOP) stopPress();
      return;
    }
    hover(p);
  }

  function leave(): void {
    stopDwell();
    dwelled = false;
    stroke = [];
  }

  function up(): boolean {
    stopPress();
    if (!held) {
      lastGesture = null;
      return false;
    }
    lastGesture = gesture;
    lastRelease = now();
    const offered = stopHold();
    if (offered) hooks.playNow(offered);
    return true;
  }

  function dragStart(): void {
    lastGesture = null;
    stopPress();
    stopHold();
    stopDwell();
  }

  function dispose(): void {
    stopPress();
    stopHold();
    stopDwell();
  }

  return { down, move, leave, up, dragStart, dispose };
}
