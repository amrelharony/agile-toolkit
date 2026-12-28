/**
 * The door Amr's friends come in by. What asks for one (the idle ladder, the Scenes list,
 * a big moment) asks here; the company itself (mascot-company.tsx, with its sheets and its
 * timing) is code of its own that loads the first time somebody is let in.
 *
 * Nobody comes uninvited when the visitor has asked for calm (Quiet, Focus, the quiet
 * hours, reduced motion), on a connection that counts its bytes, while Amr has been moved
 * out of a control's way, or right after the last visit.
 */

import {
  effectiveCelebrationLevel,
  isFocusActive,
  isWithinQuietHours,
  type NotificationPrefs,
} from "@/lib/notify/prefs";
import { getNotificationPrefsSnapshot } from "@/lib/stores/notification-prefs-store";
import { friendsMet } from "@/lib/agent/mascot/mind";
import { useMascotStore } from "@/lib/agent/mascot/store";

export interface CompanyCall {
  /** Which scene (a sheet's code), or a crowd by its name; none lets the company choose. */
  scene?: string;
  /** The visitor asked for it: it comes whatever the hour. */
  asked?: boolean;
  /** Its code had to load first, and then nobody could come: what to do instead. */
  otherwise?: () => void;
}

export interface CompanyHost {
  /** Let them in; true if somebody is coming. */
  call(c: CompanyCall): boolean;
  /** Somebody's on stage: asleep with him, or up and about. */
  onStage(): "nap" | "visit" | null;
  /** Fetch a scene's sheets, so it can start at once when it's called. */
  ready(scene: string): boolean;
}

/** Friends leave each other room: this long between two visits nobody asked for. */
export const GAP_MS = 2.5 * 60_000;
/** The visitor has met this many: a crowd of them is worth asking about. */
const CROWD_KNOWN = 3;
/** A call waits this long for the code to load (longer when the visitor made it); then it's gone. */
const STALE_MS = 15_000;
const ASKED_MS = 30_000;

let host: CompanyHost | null = null;
let waiting: { call: CompanyCall; at: number } | null = null;
/** Scenes somebody wanted ready before the code was here to fetch them. */
let ahead: string[] = [];
let needed = false;
let lastAt = -Infinity;
/** He's out on the page (engine/outing/gate.ts): how to have him back at once. */
let outside: (() => void) | null = null;
const listeners = new Set<() => void>();

/** For useSyncExternalStore: whether the company's code is wanted on the page. */
export const companyNeeded = (): boolean => needed;
export function onCompanyNeeded(fn: () => void): () => void {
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

/** The company, once it's on the page. It answers the call it was sent for. Returns the unmount. */
export function mountCompany(next: CompanyHost, now: () => number = Date.now): () => void {
  host = next;
  const sent = waiting;
  waiting = null;
  if (sent && now() - sent.at < (sent.call.asked ? ASKED_MS : STALE_MS) && !next.call(sent.call))
    sent.call.otherwise?.();
  ahead.forEach((scene) => next.ready(scene));
  ahead = [];
  return () => {
    if (host === next) host = null;
  };
}

/** A visit began or ended: the next one nobody asked for keeps its distance. */
export function noteVisit(now: number = Date.now()): void {
  lastAt = now;
}

/** He has gone out onto the page, or somebody has: nobody drops in meanwhile. Null once they're back. */
export function noteOutside(back: (() => void) | null): void {
  outside = back;
}

/** Somebody's with him now. */
export const companyOnStage = (): "nap" | "visit" | null => host?.onStage() ?? null;

/** Whether the visitor knows enough of his friends for a crowd (which wants all of its own met). */
export const crowdKnown = (): boolean => friendsMet().length >= CROWD_KNOWN;

type Prefs = Pick<NotificationPrefs, "celebrationLevel" | "focusUntil" | "quietHours">;
type Connection = { effectiveType?: string; saveData?: boolean };

/** Nobody counts this line's bytes, and it's quick: more of him may come over it unasked. */
export function lineIsOpen(): boolean {
  const line = (navigator as Navigator & { connection?: Connection }).connection;
  return !line?.saveData && (!line?.effectiveType || line.effectiveType === "4g");
}

/**
 * Whether unasked company is welcome at all: no calm asked for, no bytes counted, and nobody
 * else looking on (the page presented to a room, a comic's cover opening). Nothing of theirs
 * is fetched ahead of time where it isn't, since nobody would come to show it.
 */
export function companyWelcome(
  reducedMotion: boolean,
  now: Date = new Date(),
  prefs: Prefs = getNotificationPrefsSnapshot()
): boolean {
  if (reducedMotion || effectiveCelebrationLevel(prefs) === "quiet") return false;
  const { presenting, intro } = document.documentElement.dataset;
  if (presenting !== undefined || intro !== undefined) return false;
  if (isFocusActive(prefs, now.getTime()) || isWithinQuietHours(prefs.quietHours, now))
    return false;
  return lineIsOpen();
}

/** Whether anybody may drop in unasked, now. */
export function mayDropIn(
  opts: { reducedMotion: boolean; gap?: number },
  now: Date = new Date(),
  prefs: Prefs = getNotificationPrefsSnapshot()
): boolean {
  if (document.hidden || companyOnStage() || outside) return false;
  if (now.getTime() - lastAt < (opts.gap ?? GAP_MS)) return false;
  if (!companyWelcome(opts.reducedMotion, now, prefs)) return false;
  const m = useMascotStore.getState();
  return (
    m.ready &&
    m.panel === null &&
    m.placed.edge === "bottom" &&
    m.lift === 0 &&
    !m.drag &&
    !m.talking &&
    !m.awaiting &&
    !m.holds.some((h) => h.startsWith("scene:"))
  );
}

/** Ask somebody in. True when they're coming (or their code is on its way). */
export function callCompany(c: CompanyCall = {}): boolean {
  if (outside) {
    if (!c.asked) return false;
    outside();
  }
  if (host) return host.call(c);
  waiting = { call: c, at: Date.now() };
  need();
  return true;
}

/** Have a scene's sheets in before its moment. True when it could start at once. */
export function companyReady(scene: string): boolean {
  if (host) return host.ready(scene);
  if (!ahead.includes(scene)) ahead.push(scene);
  need();
  return false;
}

/** Test-only. */
export function __resetCompanyForTests(): void {
  host = null;
  waiting = null;
  ahead = [];
  needed = false;
  lastAt = -Infinity;
  outside = null;
  listeners.clear();
}
