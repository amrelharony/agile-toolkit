/**
 * A guest's private notes, kept on its own device (PR 16's private
 * writing, lib/whiteboard/private-writing). A guest's board is never
 * saved here (guest-canvas-client swaps the workspace's storage for
 * none) and its private words never leave it, so a reload would bring
 * its notes back from the room with no words. The stash keeps their
 * words, by board and by the guest's room id, until the reveal sends
 * them; the room (use-canvas-room's guardInbound) puts them back as the
 * blank copies come.
 *
 * Only ever this client's own notes (nextPrivateStash takes them by
 * `privateBy`): nobody else's words are here to keep.
 */

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { MAX_ID_LEN, MAX_TAG_LEN, MAX_TAGS_PER_OBJ, MAX_TEXT_LEN } from "./object-validator";
import { isMyPrivate, wordsOf, type StickyWords } from "./private-writing";

const PREFIX = "agile-toolkit:canvas-private:";
/** The most notes a stash keeps: more is no stash of ours. */
const MAX_NOTES = 1_000;

/** Where `me`'s stash for `boardId` lives. */
export function privateStashKey(boardId: string, me: string): string {
  return `${PREFIX}${boardId}:${me}`;
}

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readWords(raw: unknown): StickyWords | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.content !== "string" || r.content.length > MAX_TEXT_LEN) return null;
  if (r.tags === undefined) return { content: r.content };
  if (!Array.isArray(r.tags) || r.tags.length > MAX_TAGS_PER_OBJ) return null;
  const tags = r.tags.filter(
    (t): t is string => typeof t === "string" && t.length > 0 && t.length <= MAX_TAG_LEN
  );
  if (tags.length !== r.tags.length) return null;
  return tags.length > 0 ? { content: r.content, tags } : { content: r.content };
}

/** `me`'s stashed words on `boardId`, by note id (none when there are none, or can't be read). */
export function readPrivateStash(boardId: string, me: string): Record<string, StickyWords> {
  const out: Record<string, StickyWords> = Object.create(null);
  const raw = storage()?.getItem(privateStashKey(boardId, me));
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return out;
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length > MAX_NOTES) return out;
  for (const [id, value] of entries) {
    if (id.length === 0 || id.length > MAX_ID_LEN) continue;
    const words = readWords(value);
    if (words) out[id] = words;
  }
  return out;
}

/**
 * The stash after a change to the board (`objects`): the words of each of
 * `me`'s private notes on `boardId`, and what `prior` kept of notes not on
 * the board (yet: a reload's board comes in runs). A note no longer
 * private is no longer kept.
 */
export function nextPrivateStash(
  prior: Readonly<Record<string, StickyWords>>,
  objects: readonly WhiteboardObject[],
  boardId: string,
  me: string
): Record<string, StickyWords> {
  const out: Record<string, StickyWords> = {};
  const onBoard = new Set<string>();
  let n = 0;
  for (const o of objects) {
    if (o.boardId !== boardId) continue;
    onBoard.add(o.id);
    if (o.type !== "sticky" || !isMyPrivate(o, me) || n >= MAX_NOTES) continue;
    out[o.id] = wordsOf(o);
    n += 1;
  }
  for (const id of Object.keys(prior)) {
    if (n >= MAX_NOTES) break;
    if (onBoard.has(id)) continue;
    out[id] = prior[id];
    n += 1;
  }
  return out;
}

/** Keeps `words` as `me`'s stash on `boardId`; none clears it. */
export function writePrivateStash(
  boardId: string,
  me: string,
  words: Readonly<Record<string, StickyWords>>
): void {
  const store = storage();
  try {
    if (Object.keys(words).length === 0) store?.removeItem(privateStashKey(boardId, me));
    else store?.setItem(privateStashKey(boardId, me), JSON.stringify(words));
  } catch {
    // Full or refused: the notes stay on the board as they are.
  }
}

/** Forgets `me`'s stash on `boardId` (the reveal sent its words). */
export function clearPrivateStash(boardId: string, me: string): void {
  try {
    storage()?.removeItem(privateStashKey(boardId, me));
  } catch {
    // Nothing to do.
  }
}
