/**
 * Private writing (Canvas round 2, PR 16): everyone writes their own
 * stickies before anyone reads the others', the brainstorm that keeps
 * the first voice from steering the room.
 *
 * The board has no server to keep a note from a peer: every client gets
 * every patch. So a private note's words never leave its writer's
 * client until the reveal.
 *
 * - A facilitator starts it: the session record's `privateWriting` slot
 *   (lib/whiteboard/session). While it is on, each sticky a person makes
 *   carries `privateBy`, their room id (lib/whiteboard/object-author,
 *   stamped where every new object is made).
 * - forWire is the one way out: every send of board objects (a change's
 *   patch and its removal copies, the heartbeat, a join's answer, a
 *   request's answer) goes through it, and it blanks the words (`content`,
 *   `tags`) of this client's own private stickies. Their place, size and
 *   colour go as they are, so everyone sees a note is being written.
 * - guardInbound is the way in: a copy of one of MY private notes (a
 *   teammate moved it, a heartbeat's answer, an old client's edit) keeps
 *   my words and takes the rest; a copy of a teammate's keeps none, so
 *   nothing here (find, export, AI, the announcer) can read it even when
 *   an old client typed into the blank it was shown.
 * - The reveal is a facilitator's change to the slot (`revealed`), and
 *   each writer's client does the rest: it sends its private stickies
 *   again with `privateBy` gone, one version on, in one change (use-
 *   private-writing). The record says revealed for as long as it lasts,
 *   so a note an old client hid again after it is revealed again, and a
 *   writer who comes back reveals theirs.
 * - With no slot (a reload alone, a room that emptied), nothing is
 *   revealed: a hidden note never shows by accident. A facilitator sees
 *   the notes still hidden in the status slot, with Reveal while their
 *   writers are here, and Delete once they have all gone (their words
 *   went with them).
 *
 * Pure: no React, no store.
 */

import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import { MAX_VERSION } from "./object-validator";

/** The longest id the slot holds (room ids are uuids). */
const MAX_TOKEN_LEN = 64;

/** The session's private writing (its `privateWriting` slot). */
export interface PrivateWriting {
  /** One per run: a new start is a new id. */
  id: string;
  /** Who started it, by room id. */
  startedBy: string;
  /** When, on the starter's clock (ms): for show only. */
  startedAt?: number;
  /**
   * The session timer started with it (its start sheet's), by the timer's
   * id: the reveal stops that run, never one started on its own after.
   */
  timerId?: string;
  /** Revealed: each writer's client sends its notes' words. */
  revealed?: true;
}

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function readToken(raw: unknown): string | null {
  return typeof raw === "string" && raw.length > 0 && raw.length <= MAX_TOKEN_LEN ? raw : null;
}

/** The slot as a record carries it, or undefined to drop it. */
export function readPrivateWriting(raw: unknown): PrivateWriting | undefined {
  if (!isPlainObject(raw)) return undefined;
  const id = readToken(raw.id);
  const startedBy = readToken(raw.startedBy);
  if (!id || !startedBy) return undefined;
  const out: PrivateWriting = { id, startedBy };
  const at = raw.startedAt;
  if (typeof at === "number" && Number.isFinite(at) && at >= 0) out.startedAt = at;
  const timerId = readToken(raw.timerId);
  if (timerId) out.timerId = timerId;
  if (raw.revealed === true) out.revealed = true;
  return out;
}

/** A new run's id. */
export function privateWritingToken(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `pw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Private writing started by `by` at `now`, with the session timer `timerId` if one was. */
export function newPrivateWriting(by: string, now: number, timerId?: string): PrivateWriting {
  return {
    id: privateWritingToken(),
    startedBy: by,
    startedAt: now,
    ...(timerId ? { timerId } : {}),
  };
}

/**
 * The reveal: `slot` revealed, or with none (notes left hidden by a run
 * the board no longer has) a revealed one of `by`'s own.
 */
export function revealedPrivateWriting(
  slot: PrivateWriting | undefined,
  by: string,
  now: number
): PrivateWriting {
  return slot
    ? { ...slot, revealed: true }
    : { id: privateWritingToken(), startedBy: by, startedAt: now, revealed: true };
}

// ─── Whose a note is ─────────────────────────────────────────────────────

/** Who wrote `o` privately (their room id), for a sticky still hidden; else undefined. */
export function privateAuthor(o: WhiteboardObject): string | undefined {
  if (o.type !== "sticky") return undefined;
  const by = o.privateBy;
  return typeof by === "string" && by.length > 0 ? by : undefined;
}

/** Whether `o` is a teammate's private note, which `me` sees only the colour of. */
export function isHiddenFrom(o: WhiteboardObject, me: string | null | undefined): boolean {
  const by = privateAuthor(o);
  return by !== undefined && by !== me;
}

/** Whether `o` is one of `me`'s own private notes (theirs alone to read). */
export function isMyPrivate(o: WhiteboardObject, me: string | null | undefined): boolean {
  return !!me && privateAuthor(o) === me;
}

/** A sticky's words: what a private note keeps from everyone else. */
export interface StickyWords {
  content: string;
  tags?: string[];
}

function hasWords(o: WhiteboardSticky): boolean {
  return o.content !== "" || o.tags !== undefined;
}

/** `o` with `words` for its own. */
function withWords<T extends WhiteboardSticky>(o: T, words: StickyWords): T {
  const next: T = { ...o, content: words.content };
  if (words.tags && words.tags.length > 0) next.tags = [...words.tags];
  else delete next.tags;
  return next;
}

/** `o` with no words: its place, size and colour only. */
export function withoutWords<T extends WhiteboardObject>(o: T): T {
  if (o.type !== "sticky" || !hasWords(o)) return o;
  return withWords(o as T & WhiteboardSticky, { content: "" });
}

/** `o`'s words (a sticky's). */
export function wordsOf(o: WhiteboardSticky): StickyWords {
  return o.tags && o.tags.length > 0
    ? { content: o.content, tags: [...o.tags] }
    : { content: o.content };
}

// ─── The wire ────────────────────────────────────────────────────────────

/**
 * `objects` as `me` sends them: `me`'s private notes with no words (their
 * place, size and colour as they are). The same array when there are none.
 * The one way board objects go out (use-canvas-room): every send passes
 * through here.
 */
export function forWire(objects: WhiteboardObject[], me: string): WhiteboardObject[];
export function forWire(
  objects: readonly WhiteboardObject[],
  me: string
): readonly WhiteboardObject[];
export function forWire(
  objects: readonly WhiteboardObject[],
  me: string
): readonly WhiteboardObject[] {
  let out: WhiteboardObject[] | null = null;
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    if (!isMyPrivate(o, me)) continue;
    const blank = withoutWords(o);
    if (blank === o) continue;
    out ??= objects.slice();
    out[i] = blank;
  }
  return out ?? objects;
}

/**
 * What a peer's patches wrote (`written`), as this client keeps it: a copy
 * of one of `me`'s private notes keeps the words this client has for it
 * (`before`, the board before the patches, else what `stashed` kept: a
 * guest's own after a reload) and takes everything else; a copy of a
 * teammate's private note keeps no words at all. The same array when
 * nothing changes.
 */
export function guardInbound(
  written: WhiteboardObject[],
  before: ReadonlyMap<string, WhiteboardObject>,
  me: string,
  stashed?: (id: string) => StickyWords | undefined
): WhiteboardObject[] {
  let out: WhiteboardObject[] | null = null;
  const put = (i: number, o: WhiteboardObject) => {
    out ??= written.slice();
    out[i] = o;
  };
  for (let i = 0; i < written.length; i++) {
    const o = written[i];
    if (o.type !== "sticky") continue;
    const by = privateAuthor(o);
    if (by === undefined) continue;
    if (by !== me) {
      const blank = withoutWords(o);
      if (blank !== o) put(i, blank);
      continue;
    }
    const was = before.get(o.id);
    const words = was?.type === "sticky" ? wordsOf(was) : stashed?.(o.id);
    if (words) put(i, withWords(o, words));
  }
  return out ?? written;
}

/** What an activity line says of an edit to a private note: no words. */
export const PRIVATE_EDIT_SUMMARY = "Edited sticky";

/**
 * An activity line as `me` sends it: one that quotes the words of one of
 * `me`'s private notes says PRIVATE_EDIT_SUMMARY in their place. The
 * lines are written without them (use-object-interactions); this is the
 * wire's own check, as forWire is for the notes.
 */
export function activityForWire<E extends { summary: string }>(
  ev: E,
  objects: readonly WhiteboardObject[],
  me: string
): E {
  for (const o of objects) {
    if (o.type !== "sticky" || !isMyPrivate(o, me)) continue;
    const quoted = o.content.trim().slice(0, 40);
    if (quoted && ev.summary.includes(`"${quoted}`))
      return { ...ev, summary: PRIVATE_EDIT_SUMMARY };
  }
  return ev;
}

// ─── The reveal ──────────────────────────────────────────────────────────

/** `o` revealed by its writer (`by`): no longer private, one version on, written now. */
export function revealedCopy(o: WhiteboardSticky, by: string, now: string): WhiteboardSticky {
  const next: WhiteboardSticky = {
    ...o,
    version: Math.min(o.version + 1, MAX_VERSION),
    updatedAt: now,
    updatedBy: by,
  };
  delete next.privateBy;
  return next;
}

/**
 * `restored` (an undo or redo step's copy) private as `live` is now, when
 * both are the same sticky: an undo never hides a revealed note again,
 * nor shows a hidden one. One that is gone comes back as the step had it
 * (still private, if it was), so it never shows by accident.
 */
export function withLivePrivacy(
  restored: WhiteboardObject,
  live: WhiteboardObject | undefined
): WhiteboardObject {
  if (restored.type !== "sticky" || live?.type !== "sticky") return restored;
  if (restored.privateBy === live.privateBy) return restored;
  const next: WhiteboardSticky = { ...restored };
  if (live.privateBy === undefined) delete next.privateBy;
  else next.privateBy = live.privateBy;
  return next;
}

/** The private notes on `objects`, split by whether their writer is here (`present`). */
export function hiddenNotes(
  objects: readonly WhiteboardObject[],
  present: ReadonlySet<string>
): { here: WhiteboardSticky[]; gone: WhiteboardSticky[] } {
  const here: WhiteboardSticky[] = [];
  const gone: WhiteboardSticky[] = [];
  for (const o of objects) {
    const by = privateAuthor(o);
    if (by === undefined || o.type !== "sticky") continue;
    (present.has(by) ? here : gone).push(o);
  }
  return { here, gone };
}
