/**
 * Open Space's live board, as the page reads it: the prompt phones see,
 * Going from a post's upvotes, and the posts made into sessions (a live
 * round's by post, a saved round's by the text of the posts this round
 * collected). The board is the Audience Wall's room, so its posts arrive
 * in the wall kit's shapes.
 *
 * A module of its own: it reads the wall kit's collect helper, and Amr's
 * verbs (which import lib/open-space/model) must reach no realtime module.
 * Pure: no store, no React.
 */

import { TRAY_CELL, cardsIn } from "@/lib/boards/model";
import { lineFromPost } from "@/lib/realtime/wall-room/collect";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import { OPEN_SPACE_MAX, cutLine, lineKey, newSessionId, oneLine } from "./model";

/** The kind of wall Amr's room_status reports for the live board. */
export const OPEN_SPACE_ROOM_KIND = "open-space";

/** What phones see as the board's prompt (P3.8 Wording 5): at most 277 characters. */
export function boardPrompt(theme: string): string {
  const t = cutLine(theme, OPEN_SPACE_MAX.theme) || "this event";
  return `Propose a session on “${t}”: one title per post. Upvote the ones you would go to.`;
}

/** Going for a session from a post: its upvotes plus the proposer (who can't upvote their own). */
export const goingFromVotes = (votes: number): number =>
  Math.min(OPEN_SPACE_MAX.going, Math.max(0, Math.trunc(Number.isFinite(votes) ? votes : 0)) + 1);

/** A post as the board shares it (a live post has an id; a saved round's doesn't). */
export interface BoardPost {
  id?: string;
  text: string;
  votes: number;
  merged: readonly string[];
}

/** A post's session title: its text as one line, cut to the title's cap. */
export const titleFromPost = (p: Pick<BoardPost, "text">): string =>
  lineFromPost({ text: p.text, merged: [] }, OPEN_SPACE_MAX.title);

/** A session made from a post: the session, the post's text key and (a live post) its id. */
export interface CollectedPost {
  sessionId: string;
  key: string;
  postId?: string;
}

/** The merged duplicates as a session's detail. */
const alsoProposed = (merged: readonly string[]): string | undefined =>
  merged.length > 0
    ? cutLine(`Also proposed: ${merged.map(oneLine).join("; ")}`, OPEN_SPACE_MAX.detail)
    : undefined;

/**
 * Posts not on the agenda yet as new sessions, in the posts' order: each
 * post whose title the event doesn't hold yet (case and spaces ignored)
 * becomes a session in the tray, Going its upvotes + 1, the merged
 * duplicates in its detail, while the event has room. `added` pairs each
 * new session with its post (a live post's id) and the post's text key
 * (`lineKey` of its title), `left` counts the posts that didn't fit.
 */
export function sessionsFromPosts(
  e: OpenSpaceEvent,
  posts: readonly BoardPost[],
  makeId: () => string = newSessionId
): {
  sessions: OpenSpaceSession[];
  added: CollectedPost[];
  left: number;
} {
  const keys = new Set(e.sessions.map((s) => lineKey(s.text)));
  let room = OPEN_SPACE_MAX.sessions - e.sessions.length;
  let order = cardsIn(e.sessions, TRAY_CELL).length;
  const fresh: OpenSpaceSession[] = [];
  const added: CollectedPost[] = [];
  let left = 0;
  for (const p of posts) {
    const text = titleFromPost(p);
    const key = lineKey(text);
    if (!text || keys.has(key)) continue;
    keys.add(key);
    if (room <= 0) {
      left += 1;
      continue;
    }
    const id = makeId();
    const note = alsoProposed(p.merged);
    fresh.push({
      id,
      text,
      col: null,
      row: null,
      order,
      interest: goingFromVotes(p.votes),
      ...(note ? { note } : {}),
    });
    added.push({ sessionId: id, key, ...(p.id ? { postId: p.id } : {}) });
    order += 1;
    room -= 1;
  }
  return { sessions: fresh.length > 0 ? [...e.sessions, ...fresh] : e.sessions, added, left };
}

/**
 * Going refreshed from the live board: each session made from a post that
 * is still on the board (`map`: post id → session id) gets that post's
 * upvotes + 1. A post merged away or hidden keeps its session's last Going.
 */
export function goingFromBoard(
  e: OpenSpaceEvent,
  map: ReadonlyMap<string, string>,
  posts: readonly { id: string; votes: number }[]
): { sessions: OpenSpaceSession[]; changed: number } {
  const going = new Map<string, number>();
  for (const p of posts) {
    const sessionId = map.get(p.id);
    if (sessionId) going.set(sessionId, goingFromVotes(p.votes));
  }
  let changed = 0;
  const sessions = e.sessions.map((s) => {
    const next = going.get(s.id);
    if (next === undefined || next === s.interest) return s;
    changed += 1;
    return { ...s, interest: next };
  });
  return { sessions: changed > 0 ? sessions : e.sessions, changed };
}

/**
 * A saved round on the agenda. A saved round carries no post ids, so its
 * posts are matched by text to the ones the page collected this round
 * (`collected`: a collected post's text key → the session it made):
 * - such a post refreshes its session's Going while that session is still
 *   on the agenda, and is never added again, even when the host merged or
 *   deleted its session since;
 * - a post whose title a session already holds is left alone, so a session
 *   typed by hand keeps its Going;
 * - any other post becomes a new session, while the event has room.
 */
export function sessionsFromRound(
  e: OpenSpaceEvent,
  posts: readonly BoardPost[],
  collected: ReadonlyMap<string, string> = new Map(),
  makeId: () => string = newSessionId
): { sessions: OpenSpaceSession[]; added: string[]; updated: number; left: number } {
  const held = new Set(e.sessions.map((s) => s.id));
  const going = new Map<string, number>();
  const rest: BoardPost[] = [];
  for (const p of posts) {
    const id = collected.get(lineKey(titleFromPost(p)));
    if (id === undefined) rest.push(p);
    else if (held.has(id) && !going.has(id)) going.set(id, goingFromVotes(p.votes));
  }
  let updated = 0;
  const refreshed = e.sessions.map((s) => {
    const next = going.get(s.id);
    if (next === undefined || next === s.interest) return s;
    updated += 1;
    return { ...s, interest: next };
  });
  const base = updated > 0 ? { ...e, sessions: refreshed } : e;
  const { sessions, added, left } = sessionsFromPosts(base, rest, makeId);
  return { sessions, added: added.map((a) => a.sessionId), updated, left };
}
