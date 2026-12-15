/**
 * The board's session timer (Canvas round 2, PR 14): one clock for
 * everyone in the board's live room, guests included, in the session
 * record's `timer` slot (lib/whiteboard/session). The owner and the
 * co-facilitators start, pause, nudge and stop it (session's authorise);
 * everyone else sees it run.
 *
 * - The record carries the time LEFT, never a moment on the sender's
 *   clock: a phone's clock can be minutes out from a laptop's. Each
 *   client anchors the end on its own clock as a record arrives
 *   (anchorTimer: endsAt = now + remainingMs), so what it shows is off
 *   by the message's trip, never by the gap between the two clocks.
 * - Every change (a start, a pause, Resume, +1m, -1m) has its own
 *   `change` id. A copy of the same change (a heartbeat's, a join's
 *   answer) never restarts the clock: it can only bring the anchored end
 *   nearer, since a copy's trip, or the time it sat on a peer, only ever
 *   makes the end it implies later.
 * - A running timer goes on the wire with the time left as it is sent
 *   (sessionForWire), so a late joiner anchors where the room is.
 * - A reload: the live slots are never saved (session's savedSession),
 *   so the page opens with no session timer and asks the room for the
 *   record (PR 13's join or session request); a peer's answer brings the
 *   timer back with the time left as that peer has it. Alone in the room
 *   the board shows none: a clock never comes back as if it had run on
 *   unseen, or as if it had stopped where the page left it.
 *
 * Pure: no React, no store.
 */

/** The longest run: a day, as the timer object's (timer-clock's TIMER_MAX_SEC). */
export const SESSION_TIMER_MAX_MS = 86_400_000;
/** What +1m and -1m add or take. */
export const SESSION_TIMER_STEP_MS = 60_000;
/** A label's longest, in characters ("Silent writing", "Dot voting"). */
export const SESSION_TIMER_LABEL_MAX = 60;
/** The start sheet's presets, in minutes. */
export const SESSION_TIMER_PRESETS_MIN = [1, 3, 5, 10, 15] as const;
/** The longest id a timer carries. */
const MAX_TOKEN_LEN = 64;

export interface SessionTimer {
  /** One per run: a new start is a new id. */
  id: string;
  /** One per change to the run: a copy of the same change keeps the anchor. */
  change: string;
  running: boolean;
  /** How long the run was set for, nudges included (ms). */
  durationMs: number;
  /** The time left (ms): a paused timer's, or a running one's as the record was sent. */
  remainingMs: number;
  /** What it times ("Silent writing"), or none. */
  label?: string;
}

/**
 * Where this client has the run: its end on this client's own clock
 * while it runs, or the time left while it's paused.
 */
export interface TimerAnchor {
  id: string;
  change: string;
  running: boolean;
  /** When it reaches zero here (running), else null. */
  endsAt: number | null;
  /** The time left as it was anchored (ms): a paused timer's for good. */
  leftMs: number;
}

// ─── Reading one ─────────────────────────────────────────────────────────

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function readToken(raw: unknown): string | null {
  return typeof raw === "string" && raw.length > 0 && raw.length <= MAX_TOKEN_LEN ? raw : null;
}

function readMs(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (raw < 0 || raw > SESSION_TIMER_MAX_MS) return null;
  return Math.round(raw);
}

/**
 * Control characters, the zero-width ones and the bidirectional
 * overrides, from `\u` escapes so the source stays ASCII: a label is
 * shown to everyone in the room, so none of them reorders or hides text.
 */
const HIDDEN_CHARS = new RegExp(
  "[\\u0000-\\u001F\\u007F-\\u009F\\u061C\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]",
  "g"
);

/** A label as one short line, hidden characters out; undefined when blank. */
export function cleanTimerLabel(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const flat = raw.replace(HIDDEN_CHARS, " ").replace(/\s+/g, " ").trim();
  if (flat.length === 0) return undefined;
  if (flat.length <= SESSION_TIMER_LABEL_MAX) return flat;
  // Never through a surrogate pair.
  let end = SESSION_TIMER_LABEL_MAX;
  const last = flat.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return flat.slice(0, end).trimEnd();
}

/**
 * `raw` as the record's timer, or undefined for anything that isn't one
 * (the slot is dropped). A bad label is dropped on its own: the clock
 * still runs. Session's SLOT_READERS reads the slot with it.
 */
export function readSessionTimer(raw: unknown): SessionTimer | undefined {
  if (!isPlainObject(raw)) return undefined;
  const id = readToken(raw.id);
  const change = readToken(raw.change);
  if (!id || !change || typeof raw.running !== "boolean") return undefined;
  const durationMs = readMs(raw.durationMs);
  const remainingMs = readMs(raw.remainingMs);
  if (durationMs === null || remainingMs === null) return undefined;
  const label = cleanTimerLabel(raw.label);
  return {
    id,
    change,
    running: raw.running,
    durationMs,
    remainingMs,
    ...(label ? { label } : {}),
  };
}

// ─── Where it is here ────────────────────────────────────────────────────

function sameChange(a: { id: string; change: string }, b: { id: string; change: string }) {
  return a.id === b.id && a.change === b.change;
}

/**
 * The anchor for `timer` as it arrives (or is made) at `now`: `prev` kept
 * for a copy of the change it anchors, its end brought nearer if the copy
 * says so; a new one for a new change; null for no timer.
 */
export function anchorTimer(
  timer: SessionTimer | undefined,
  prev: TimerAnchor | null,
  now: number
): TimerAnchor | null {
  if (!timer) return null;
  if (prev && sameChange(prev, timer) && prev.running === timer.running) {
    return refineAnchor(prev, timer, now);
  }
  return {
    id: timer.id,
    change: timer.change,
    running: timer.running,
    endsAt: timer.running ? now + timer.remainingMs : null,
    leftMs: timer.remainingMs,
  };
}

/**
 * `anchor` with a copy of its own change (`timer`) taken in at `now`:
 * the nearer end of the two. Anything else leaves it as it is.
 */
export function refineAnchor(
  anchor: TimerAnchor,
  timer: SessionTimer | undefined,
  now: number
): TimerAnchor {
  if (!timer || !sameChange(anchor, timer) || !timer.running || anchor.endsAt === null) {
    return anchor;
  }
  const endsAt = Math.min(anchor.endsAt, now + timer.remainingMs);
  return endsAt === anchor.endsAt ? anchor : { ...anchor, endsAt };
}

/** The time left at `now` (ms), never below 0. */
export function timerLeftMs(anchor: TimerAnchor, now: number): number {
  if (!anchor.running || anchor.endsAt === null) return Math.max(0, anchor.leftMs);
  return Math.max(0, anchor.endsAt - now);
}

/** Time's up: nothing left, running or paused there. It stays until Stop or +1m. */
export function timerTimesUp(anchor: TimerAnchor, now: number): boolean {
  return timerLeftMs(anchor, now) <= 0;
}

/**
 * The record as it goes on the wire at `now`: a running timer's time
 * left as it is now (its anchor's), so whoever takes it anchors where
 * this client is. Anything else goes as it is.
 */
export function sessionForWire<S extends { timer?: SessionTimer }>(
  session: S,
  anchor: TimerAnchor | null,
  now: number
): S {
  const timer = session.timer;
  if (!timer?.running || !anchor || !sameChange(anchor, timer) || anchor.endsAt === null) {
    return session;
  }
  const remainingMs = Math.round(timerLeftMs(anchor, now));
  if (remainingMs === timer.remainingMs) return session;
  return { ...session, timer: { ...timer, remainingMs } };
}

// ─── Changing it ─────────────────────────────────────────────────────────

/** A fresh id for a run or a change. */
export function timerToken(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function clampMs(ms: number): number {
  return Math.min(SESSION_TIMER_MAX_MS, Math.max(0, Math.round(ms)));
}

/** A new run of `durationMs`, running, labelled `label` (if any). */
export function startSessionTimer(
  durationMs: number,
  label?: string,
  id: string = timerToken(),
  change: string = timerToken()
): SessionTimer {
  const ms = Math.max(1000, clampMs(durationMs));
  const clean = cleanTimerLabel(label);
  return {
    id,
    change,
    running: true,
    durationMs: ms,
    remainingMs: ms,
    ...(clean ? { label: clean } : {}),
  };
}

/** `timer` paused with `leftMs` left (what this client shows). */
export function pauseSessionTimer(
  timer: SessionTimer,
  leftMs: number,
  change: string = timerToken()
): SessionTimer {
  return { ...timer, change, running: false, remainingMs: clampMs(leftMs) };
}

/** `timer` running again from `leftMs`. */
export function resumeSessionTimer(
  timer: SessionTimer,
  leftMs: number,
  change: string = timerToken()
): SessionTimer {
  return { ...timer, change, running: true, remainingMs: clampMs(leftMs) };
}

/**
 * `timer` with `deltaMs` more (+1m) or less (-1m) than the `leftMs` this
 * client shows, running or paused as it was: never under 0, never past a
 * day. +1m on a run whose time is up starts it again from a minute.
 */
export function nudgeSessionTimer(
  timer: SessionTimer,
  leftMs: number,
  deltaMs: number,
  change: string = timerToken()
): SessionTimer {
  const remainingMs = clampMs(leftMs + deltaMs);
  return {
    ...timer,
    change,
    remainingMs,
    durationMs: Math.max(remainingMs, clampMs(timer.durationMs + deltaMs)),
  };
}

/**
 * "4:32" for `ms` left, in minutes as the timer object's clock is
 * ("90:00"), its seconds rounded up: 0:00 is only ever time's up.
 */
export function formatTimerLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
