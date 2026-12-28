/**
 * The door Amr goes out by, onto the page's own buttons and cards. What sends him (the
 * idle ladder, the Scenes list, something the visitor did) asks here; the outings
 * themselves (mascot-outing.tsx, with their sheets and their geometry) are code of their
 * own that loads the first time somebody goes.
 *
 * The rules for coming uninvited are his friends' (company/gate.ts): not when the visitor
 * asked for calm, not on a line that counts its bytes, and never two things at once.
 */

import { useMascotStore } from "@/lib/agent/mascot/store";
import { effectiveCelebrationLevel } from "@/lib/notify/prefs";
import { getNotificationPrefsSnapshot } from "@/lib/stores/notification-prefs-store";
import { noteOutside } from "../company/gate";
import type { Occasion } from "./acts";
import type { Point } from "./occasions";

export interface OutingCall {
  /** Which scene, by its sheet's code; none lets the outing choose one. */
  scene?: string;
  /** What asks for it. The time that passes, where nothing does. */
  on?: Occasion;
  /** The part of the page that it's about. */
  el?: Element | null;
  /** Where that was as it happened, for when it's gone; and where the mouse is. */
  at?: Point | null;
  mouse?: Point | null;
  /** The visitor asked for it by name: it plays whatever the hour. */
  asked?: boolean;
  /** There was no room for anything after all: what to do instead. */
  otherwise?: () => void;
}

export interface OutingHost {
  /** Send them; true if somebody goes, or may once it has looked round. */
  call(c: OutingCall): boolean;
  /** Somebody's out on the page. */
  out(): boolean;
  /** Everybody back, now. */
  back(): void;
}

/** So long after an outing nothing the visitor does brings on another, by how lively they want him. */
export const ANSWER_GAP_MS = { quiet: Infinity, balanced: 150_000, lively: 60_000 } as const;
/** Nobody could go: the page isn't looked over again for so long, whatever the visitor does on it. */
export const MISSED_MS = 20_000;
/** A call waits this long for the code to load (longer when the visitor made it); then it's gone. */
const STALE_MS = 6_000;
const ASKED_MS = 15_000;

let host: OutingHost | null = null;
let waiting: { call: OutingCall; late: ReturnType<typeof setTimeout> } | null = null;
let needed = false;
/** Their code didn't come (a tab left open over a release, say): what's unasked does without. */
let missing = false;
let lastAt = -Infinity;
let missedAt = -Infinity;
const listeners = new Set<() => void>();

/** For useSyncExternalStore: whether the outings' code is wanted on the page. */
export const outingNeeded = (): boolean => needed;
export function onOutingNeeded(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function need(): void {
  if (needed) return;
  needed = true;
  Array.from(listeners).forEach((fn) => fn());
}

/** The layer, once it's on the page. It answers the call it was sent for. Returns the unmount. */
export function mountOuting(next: OutingHost): () => void {
  host = next;
  missing = false;
  const sent = waiting;
  waiting = null;
  clearTimeout(sent?.late);
  if (sent && !next.call(sent.call)) sent.call.otherwise?.();
  return () => {
    if (host !== next) return;
    host = null;
    noteOutside(null);
  };
}

/** Somebody went out, or is back: the next one nobody asked for keeps its distance. */
export function noteOuting(on: boolean, now: number = Date.now()): void {
  lastAt = now;
  noteOutside(on ? () => host?.back() : null);
}

/** Somebody's out on the page now, or about to be. */
export const outingOn = (): boolean => host?.out() ?? false;

/** How long after somebody was here what the visitor does may bring the next one. */
export const answerGap = (): number =>
  ANSWER_GAP_MS[effectiveCelebrationLevel(getNotificationPrefsSnapshot())];

/** Whether something the visitor just did may bring somebody out. Cheap: it's asked at every press. */
export function mayAnswer(now: number = Date.now()): boolean {
  if (outingOn() || waiting || now - missedAt < MISSED_MS) return false;
  return now - lastAt >= answerGap();
}

/** Send somebody out. True when they're going (or their code is on its way). */
export function callOuting(c: OutingCall = {}): boolean {
  if (host) {
    const going = host.call(c);
    if (!going && c.on) missedAt = Date.now();
    return going;
  }
  if (missing && !c.asked) return false;
  clearTimeout(waiting?.late);
  const late = setTimeout(
    () => {
      waiting = null;
      missing = true;
      if (c.asked) useMascotStore.getState().playNow("shrug");
      else c.otherwise?.();
    },
    c.asked ? ASKED_MS : STALE_MS
  );
  waiting = { call: c, late };
  need();
  return true;
}

/** Somebody was sent for and didn't go after all. */
export function noteMissed(now: number = Date.now()): void {
  missedAt = now;
}

/** Test-only. */
export function __resetOutingForTests(): void {
  host = null;
  clearTimeout(waiting?.late);
  waiting = null;
  needed = false;
  missing = false;
  lastAt = -Infinity;
  missedAt = -Infinity;
  listeners.clear();
}
