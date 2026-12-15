/**
 * The board session (Canvas round 2, PR 13): who runs a board and how it
 * is set, one small record shared by everyone in its live room.
 *
 * - The owner (the board's, an invite's `ownerId`) changes all of it: the
 *   co-facilitators, and the board's settings (whether stickies show who
 *   wrote them).
 * - A co-facilitator changes only the live run of a session: the timer,
 *   the vote and private writing (PRs 14-16 fill those slots).
 * - Anyone else's record is ignored.
 *
 * Records merge by `epoch` (one more on every change), then the newer
 * `updatedAt`, then a fixed tiebreak, so every client settles on the same
 * one whatever order they arrive in. Who sent a record is the sender's
 * claim, unauthenticated like every patch's `by`: the rules keep honest
 * clients consistent, and the owner wins back any record it rejects by
 * sending its own with a higher epoch (the room's re-send).
 *
 * Pure: no React, no store, nothing from the canvas app.
 */

import { readDotVote, type DotVote } from "./dot-vote";
import { MAX_ID_LEN, MAX_VERSION } from "./object-validator";
import { readSessionTimer, type SessionTimer } from "./session-timer";

/** The record's format. A newer one is read for the fields this one knows. */
export const SESSION_VERSION = 1;
/** Co-facilitators a board can have. */
export const MAX_FACILITATORS = 20;
/** The longest person id a record holds (room ids are uuids). */
export const MAX_SESSION_ID_LEN = 64;

/** A live slot's limits: a flat record of short values. */
const MAX_SLOT_KEYS = 32;
const MAX_SLOT_KEY_LEN = 64;
const MAX_SLOT_STRING_LEN = 500;
const MAX_SLOT_LIST = 100;
/** More raw entries than this is no record of ours: dropped unread. */
const MAX_RAW_ENTRIES = 200;

/** The board's settings: the owner's alone. */
export interface SessionSettings {
  /**
   * Whether stickies show who wrote them (hover with a mouse, the
   * selection's status on a phone). Unset: on, unless the board was made
   * from a template that says otherwise (a retro's are anonymous).
   */
  showAuthors?: boolean;
}

/** One value in a live slot. */
export type SlotValue = string | number | boolean | null | readonly string[];
/** A live slot (timer, vote, private writing): a flat record of short values. */
export type SessionSlot = Readonly<Record<string, SlotValue>>;

export interface WhiteboardSession {
  v: number;
  boardId: string;
  /** One more on every change: the higher wins. */
  epoch: number;
  /** The board's owner, by room id. */
  ownerId: string;
  /** The co-facilitators, by room id: never the owner, at most MAX_FACILITATORS. */
  facilitators: string[];
  settings: SessionSettings;
  /** The live run (PR 14's timer, PR 15's vote, PR 16's private writing): never saved. */
  timer?: SessionTimer;
  vote?: DotVote;
  privateWriting?: SessionSlot;
  /** Who made the last change, by room id. */
  updatedBy: string;
  /** When, in ms since the epoch (0 for a record restored from the board). */
  updatedAt: number;
}

/** The live slots: what a co-facilitator may change, and what is never saved. */
export const LIVE_SLOTS = ["timer", "vote", "privateWriting"] as const;
export type LiveSlot = (typeof LIVE_SLOTS)[number];

/** The record as the board saves it: no live slots. */
export type SavedBoardSession = Omit<WhiteboardSession, LiveSlot>;

/** What the owner may change, and the co-facilitators may not. */
export type OwnerChange = Partial<Pick<WhiteboardSession, "facilitators" | "settings">>;
/** What a change may set: the owner's fields and the live slots (undefined clears one). */
export type SessionChange = OwnerChange & Partial<Pick<WhiteboardSession, LiveSlot>>;

// ─── Reading a record ────────────────────────────────────────────────────

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function isCount(n: unknown, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max;
}

/** A non-empty id of at most `max` characters, else null. */
function readId(raw: unknown, max: number): string | null {
  return typeof raw === "string" && raw.length > 0 && raw.length <= max ? raw : null;
}

function readSlotValue(raw: unknown): SlotValue | undefined {
  if (raw === null || typeof raw === "boolean") return raw;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw === "string") return raw.length <= MAX_SLOT_STRING_LEN ? raw : undefined;
  if (Array.isArray(raw)) {
    if (raw.length > MAX_SLOT_LIST) return undefined;
    const ids = raw.filter((x): x is string => readId(x, MAX_SESSION_ID_LEN) !== null);
    return ids.length === raw.length ? ids : undefined;
  }
  return undefined;
}

/**
 * A live slot as a record carries it: a flat record of strings, finite
 * numbers, booleans, nulls and short id lists, at most MAX_SLOT_KEYS of
 * them. Anything else in it is dropped; anything but a record drops the
 * slot. Loose on purpose: the PR that owns a slot narrows its reader here
 * (SLOT_READERS), and an older client hands a newer slot on unread.
 */
export function readLooseSlot(raw: unknown): SessionSlot | undefined {
  if (!isPlainObject(raw)) return undefined;
  const keys = Object.keys(raw);
  if (keys.length > MAX_RAW_ENTRIES) return undefined;
  const out: Record<string, SlotValue> = {};
  let n = 0;
  for (const k of keys) {
    if (n >= MAX_SLOT_KEYS) break;
    if (k.length === 0 || k.length > MAX_SLOT_KEY_LEN || k === "__proto__") continue;
    const v = readSlotValue(raw[k]);
    if (v === undefined) continue;
    out[k] = v;
    n += 1;
  }
  return out;
}

/** A live slot's reader: the slot as a record carries it, or undefined to drop it. */
type SlotReaders = {
  [K in LiveSlot]: (raw: unknown) => NonNullable<WhiteboardSession[K]> | undefined;
};

/**
 * Each live slot's reader: the timer's is PR 14's (session-timer), the
 * vote's PR 15's (dot-vote); private writing stays loose until PR 16
 * narrows it.
 */
export const SLOT_READERS: SlotReaders = {
  timer: readSessionTimer,
  vote: readDotVote,
  privateWriting: readLooseSlot,
};

/** Sets `s`'s live slot `k` to what its reader makes of `raw`, or drops it. */
function putSlot<K extends LiveSlot>(s: WhiteboardSession, k: K, raw: unknown): void {
  const value = SLOT_READERS[k](raw) as WhiteboardSession[K] | undefined;
  if (value === undefined) delete s[k];
  else s[k] = value;
}

/** `into`, with `from`'s live run (its live slots) as they are. */
export function withLiveSlots(
  into: WhiteboardSession,
  from: WhiteboardSession | null
): WhiteboardSession {
  const next: WhiteboardSession = { ...into };
  const copy = <K extends LiveSlot>(k: K) => {
    const live = from?.[k];
    if (live !== undefined) next[k] = live;
  };
  for (const slot of LIVE_SLOTS) copy(slot);
  return next;
}

function readSettings(raw: unknown): SessionSettings {
  if (!isPlainObject(raw)) return {};
  return typeof raw.showAuthors === "boolean" ? { showAuthors: raw.showAuthors } : {};
}

function readFacilitators(raw: unknown, ownerId: string): string[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_RAW_ENTRIES) return null;
  const out: string[] = [];
  for (const x of raw) {
    const id = readId(x, MAX_SESSION_ID_LEN);
    if (!id || id === ownerId || out.includes(id)) continue;
    out.push(id);
    if (out.length === MAX_FACILITATORS) break;
  }
  return out;
}

function readSession(raw: unknown, boardId?: string): WhiteboardSession | null {
  if (!isPlainObject(raw)) return null;
  if (!isCount(raw.v, 1000) || raw.v < 1) return null;
  const board = readId(raw.boardId, MAX_ID_LEN);
  if (!board || (boardId !== undefined && board !== boardId)) return null;
  if (!isCount(raw.epoch, MAX_VERSION)) return null;
  const ownerId = readId(raw.ownerId, MAX_SESSION_ID_LEN);
  const updatedBy = readId(raw.updatedBy, MAX_SESSION_ID_LEN);
  if (!ownerId || !updatedBy) return null;
  const updatedAt = raw.updatedAt;
  if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt) || updatedAt < 0) return null;
  const facilitators = readFacilitators(raw.facilitators, ownerId);
  if (!facilitators) return null;
  // Only the fields this version knows: anything else is dropped.
  const session: WhiteboardSession = {
    v: raw.v,
    boardId: board,
    epoch: raw.epoch,
    ownerId,
    facilitators,
    settings: readSettings(raw.settings),
    updatedBy,
    updatedAt,
  };
  for (const slot of LIVE_SLOTS) {
    if (raw[slot] !== undefined) putSlot(session, slot, raw[slot]);
  }
  return session;
}

/**
 * `raw` as a session record for `boardId` (any board when left out), or
 * null for anything that isn't one. Never throws: whatever a peer sends,
 * the worst it does is be dropped.
 */
export function validateSession(raw: unknown, boardId?: string): WhiteboardSession | null {
  try {
    return readSession(raw, boardId);
  } catch {
    return null;
  }
}

// ─── Merging ─────────────────────────────────────────────────────────────

/** A record (or part of one) as one string, its keys in order: for the merge's last tiebreak. */
export function sessionKey(s: object): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (isPlainObject(v)) {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .filter((k) => v[k] !== undefined)
          .map((k) => [k, sort(v[k])])
      );
    }
    return v;
  };
  return JSON.stringify(sort(s));
}

/**
 * Which record wins: above 0 for `a`, below for `b`, 0 for the same one.
 * The higher epoch, then the newer change, then who made it, then the
 * records themselves, so every client picks the same whatever the order.
 */
export function compareSessions(a: WhiteboardSession, b: WhiteboardSession): number {
  if (a.epoch !== b.epoch) return a.epoch - b.epoch;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? -1 : 1;
  if (a.updatedBy !== b.updatedBy) return a.updatedBy < b.updatedBy ? -1 : 1;
  const ka = sessionKey(a);
  const kb = sessionKey(b);
  return ka === kb ? 0 : ka < kb ? -1 : 1;
}

/** The record that wins of the two (`local` on a tie). */
export function mergeSession(
  local: WhiteboardSession | null,
  incoming: WhiteboardSession | null
): WhiteboardSession | null {
  if (!local) return incoming;
  if (!incoming) return local;
  return compareSessions(incoming, local) > 0 ? incoming : local;
}

// ─── Who may change what ─────────────────────────────────────────────────

/** The owner's part of a record, as one string: what a co-facilitator may not change. */
function ownerScope(s: WhiteboardSession): string {
  return JSON.stringify([
    s.boardId,
    s.ownerId,
    [...s.facilitators].sort(),
    s.settings.showAuthors ?? null,
  ]);
}

/**
 * Whether `next`, sent by `by`, may replace `prev` (null: none seen yet).
 *
 * The owner is `anchorOwnerId` where this client knows it (its own id on
 * the owner's board, an invite's owner on a guest's), else the owner the
 * first record named (trust on first use). A record naming another owner
 * is ignored; with no anchor, its own owner may correct the first one by
 * sending it with a higher epoch.
 *
 * Then the owner changes everything; a co-facilitator (one in `prev`)
 * changes only the live slots; a first record is taken from anyone (a
 * join's answer is any peer's copy), and the owner's next send corrects a
 * false one; everyone else is ignored.
 */
export function authorise(
  next: WhiteboardSession,
  prev: WhiteboardSession | null,
  by: string,
  anchorOwnerId?: string | null
): boolean {
  const anchor = anchorOwnerId ?? null;
  const known = anchor ?? prev?.ownerId ?? null;
  if (known !== null && next.ownerId !== known) {
    return anchor === null && prev !== null && by === next.ownerId && next.epoch > prev.epoch;
  }
  if (by === next.ownerId) return true;
  if (!prev) return true;
  if (!prev.facilitators.includes(by)) return false;
  return ownerScope(next) === ownerScope(prev);
}

/**
 * Whether a record that came over the wire from `by` may replace `prev`:
 * `by` may make it (authorise), or `by` only hands it on (a join's or a
 * session request's answer, a co-facilitator's heartbeat) and the one who
 * made it, its `updatedBy`, may. A relay is as good as the change it
 * carries: otherwise the owner back in a room that ran on without it
 * rejects the room's record whenever a plain guest answers, and its
 * re-send puts its own older copy over the room's. Both ids are the
 * sender's claim, as `by` always was.
 */
export function authoriseReceived(
  next: WhiteboardSession,
  prev: WhiteboardSession | null,
  by: string,
  anchorOwnerId?: string | null
): boolean {
  if (authorise(next, prev, by, anchorOwnerId)) return true;
  return next.updatedBy !== by && authorise(next, prev, next.updatedBy, anchorOwnerId);
}

/** The board's owner as this client takes it: the anchor, else the record's. */
export function sessionOwner(
  session: WhiteboardSession | null,
  anchorOwnerId: string | null
): string | null {
  return anchorOwnerId ?? session?.ownerId ?? null;
}

/** Whether `id` runs the board: its owner, or a co-facilitator. */
export function isFacilitator(
  session: WhiteboardSession | null,
  id: string,
  anchorOwnerId: string | null
): boolean {
  const owner = sessionOwner(session, anchorOwnerId);
  if (owner !== null && owner === id) return true;
  return session?.facilitators.includes(id) ?? false;
}

// ─── Making records ──────────────────────────────────────────────────────

/** A board's record before anyone has changed it: epoch 0, which any change beats. */
export function defaultSession(boardId: string, ownerId: string): WhiteboardSession {
  return {
    v: SESSION_VERSION,
    boardId,
    epoch: 0,
    ownerId,
    facilitators: [],
    settings: {},
    updatedBy: ownerId,
    updatedAt: 0,
  };
}

/** `prev` with `change` made by `by` at `now`: one epoch on. */
export function changeSession(
  prev: WhiteboardSession,
  change: SessionChange,
  by: string,
  now: number
): WhiteboardSession {
  const next: WhiteboardSession = {
    ...prev,
    ...(change.facilitators
      ? { facilitators: readFacilitators(change.facilitators, prev.ownerId) ?? [] }
      : {}),
    ...(change.settings ? { settings: readSettings(change.settings) } : {}),
    epoch: Math.min(MAX_VERSION, prev.epoch + 1),
    updatedBy: by,
    updatedAt: Math.max(now, prev.updatedAt),
  };
  for (const slot of LIVE_SLOTS) {
    if (slot in change) putSlot(next, slot, change[slot]);
  }
  return next;
}

/** The record as the board saves it: the live slots are never kept. */
export function savedSession(s: WhiteboardSession): SavedBoardSession {
  return {
    v: s.v,
    boardId: s.boardId,
    epoch: s.epoch,
    ownerId: s.ownerId,
    facilitators: s.facilitators,
    settings: s.settings,
    updatedBy: s.updatedBy,
    updatedAt: s.updatedAt,
  };
}

/**
 * Whether `b` keeps what `a` (the board's saved record) holds: the same
 * owner, co-facilitators and settings. A new epoch alone (a timer's run)
 * is nothing to save.
 */
export function sameSaved(a: SavedBoardSession | undefined, b: SavedBoardSession): boolean {
  if (!a) return false;
  return a.ownerId === b.ownerId && sessionKey(ownerOnly(a)) === sessionKey(ownerOnly(b));
}

function ownerOnly(s: SavedBoardSession) {
  return { facilitators: [...s.facilitators].sort(), settings: s.settings };
}

/**
 * A saved record as the board opens with it: the live slots never come
 * back, and its time is 0, so a live record of the same epoch wins.
 */
export function restoreSession(raw: unknown, boardId: string): WhiteboardSession | null {
  const s = validateSession(raw, boardId);
  return s ? { ...savedSession(s), updatedAt: 0 } : null;
}

// ─── What the board shows ────────────────────────────────────────────────

/**
 * Whether private writing is on: PR 16 owns its slot and narrows this.
 * While it is, no sticky says who wrote it (authorsShown).
 */
export function privateWritingOn(session: WhiteboardSession | null): boolean {
  return session?.privateWriting !== undefined;
}

/** Whether stickies show who wrote them: the owner's setting (on unless set), never in private writing. */
export function authorsShown(session: WhiteboardSession | null): boolean {
  return (session?.settings.showAuthors ?? true) && !privateWritingOn(session);
}

// ─── On the wire ─────────────────────────────────────────────────────────

/** `whiteboard:session`: a record, who sent it, and the joiner it answers, if any. */
export interface SessionMessage {
  session: WhiteboardSession;
  by: string;
  /** The requester this answers (a join), so the other peers hold theirs. */
  for?: string;
}

/** `raw` as a `whiteboard:session` message for `boardId`, or null. Never throws. */
export function readSessionMessage(raw: unknown, boardId: string): SessionMessage | null {
  if (!isPlainObject(raw)) return null;
  const by = readId(raw.by, MAX_ID_LEN);
  if (!by) return null;
  const answering = raw.for === undefined ? undefined : readId(raw.for, MAX_ID_LEN);
  if (answering === null) return null;
  const session = validateSession(raw.session, boardId);
  if (!session) return null;
  return answering === undefined ? { session, by } : { session, by, for: answering };
}

/** Objects in one join answer's patch. */
export const JOIN_CHUNK = 500;

/** `list` in runs of at most `size`. */
export function chunked<T>(list: readonly T[], size: number = JOIN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * How long `me` waits before answering `requester`'s join, ms: the same
 * every time for the pair (no randomness to steer in a test), the board's
 * facilitators first (0-99), everyone else after (100-300). The first to
 * answer is the only one: the others see its answer and hold theirs.
 */
export function answerDelayMs(me: string, requester: string, facilitator: boolean): number {
  // FNV-1a, 32 bit.
  let h = 0x811c9dc5;
  const s = `${me}\u0000${requester}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return facilitator ? h % 100 : 100 + (h % 201);
}
