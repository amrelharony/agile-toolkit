"use client";

/**
 * Gets the chime's sound ready while someone is clicking, for the moment a
 * timer rings by itself.
 *
 * Safari starts sound only within seconds of a click or a key press, so an
 * AudioContext opened as a timer ends stays silent there. One that a gesture
 * has started once may start again at any time. While a chime is switched on,
 * the next click, tap or key press opens the chime's own context, which then
 * rests (suspended) until `playChime` rings on it.
 */

import { useEffect } from "react";

type Ctx = AudioContext;
type CtxClass = new () => AudioContext;

/** The browser's AudioContext class, or null. */
export function audioContextClass(): CtxClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: CtxClass; webkitAudioContext?: CtxClass };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** What browsers count as a gesture that may start sound. */
const GESTURES = ["click", "keydown", "touchend"] as const;

/** The chime's context, once a gesture has opened it. */
let ready: Ctx | null = null;
/** It has run once, so it may run again without a gesture. */
let unlocked = false;
/** How many rings are sounding on it. */
let ringing = 0;
/** How many parts of the page may chime. */
let watchers = 0;

/** Every gesture tries until one has started it: Escape, for one, doesn't count as such. */
function getReady(): void {
  if (ready && ready.state === "closed") ready = null;
  if (ready && unlocked) return;
  const Class = audioContextClass();
  if (!Class) return;
  try {
    if (!ready) {
      ready = new Class();
      unlocked = false;
      ringing = 0;
    }
    const ctx = ready;
    void ctx
      .resume()
      .then(() => {
        if (ready !== ctx || unlocked) return;
        unlocked = true;
        // Rests until a timer rings, unless one began meanwhile.
        if (ringing === 0) return ctx.suspend();
      })
      .catch(() => undefined);
  } catch {
    ready = null;
  }
}

/**
 * The next click, tap or key press gets the chime ready (one that is going
 * on now, such as the one that switched it on, does at once). Returns the
 * call that ends the watch.
 */
export function watchForChime(): () => void {
  if (typeof document === "undefined") return () => undefined;
  if (watchers++ === 0) {
    for (const type of GESTURES) document.addEventListener(type, getReady, true);
  }
  if (navigator.userActivation?.isActive) getReady();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (--watchers > 0) return;
    for (const type of GESTURES) document.removeEventListener(type, getReady, true);
  };
}

/** Keeps the chime ready while `on`: a timer here may ring, and its chime is switched on. */
export function useChimeReady(on: boolean): void {
  useEffect(() => (on ? watchForChime() : undefined), [on]);
}

/**
 * The context to ring on, awake: the one a gesture got ready, or else a fresh
 * one. `done` once the ring is over: the ready one rests until the next, a
 * fresh one closes. Null where the browser has no audio.
 */
export function openChime(): { ctx: Ctx; done: () => void } | null {
  if (ready && ready.state !== "closed") {
    const ctx = ready;
    ringing++;
    // Its clock stands still until it runs, so what is set to play waits for it.
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    return {
      ctx,
      done: () => {
        if (ready !== ctx || --ringing > 0) return;
        if (ctx.state === "running") {
          void ctx.suspend().catch(() => undefined);
          return;
        }
        // It never started: let go, or the next click would play these beeps late.
        ready = null;
        void ctx.close().catch(() => undefined);
      },
    };
  }
  const Class = audioContextClass();
  if (!Class) return null;
  const ctx = new Class();
  return { ctx, done: () => void ctx.close().catch(() => undefined) };
}
