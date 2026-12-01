/**
 * Open Space's live board, as the page reads it: the prompt phones see,
 * Going from a post's upvotes, and the posts made into sessions (a live
 * round's by post, a saved round's by text). The board is the Audience
 * Wall's room, so its posts arrive in the wall kit's shapes.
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
 * new session with its post (a live post's id), `left` counts the posts
 * that didn't fit.
 */
export function sessionsFromPosts(
  e: OpenSpaceEvent,
  posts: readonly BoardPost[],
  makeId: () => string = newSessionId
): {
  sessions: OpenSpaceSession[];
  added: { sessionId: string; postId?: string }[];
  left: number;
} {
  const keys = new Set(e.sessions.map((s) => lineKey(s.text)));
  let room = OPEN_SPACE_MAX.sessions - e.sessions.length;
  let order = cardsIn(e.sessions, TRAY_CELL).length;
  const fresh: OpenSpaceSession[] = [];
  const added: { sessionId: string; postId?: string }[] = [];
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
    added.push({ sessionId: id, ...(p.id ? { postId: p.id } : {}) });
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
 * A saved round on the agenda, matched by text (a saved round carries no
 * post ids): a post whose title a session holds refreshes that session's
 * Going; any other becomes a new session, while the event has room.
 */
export function sessionsFromRound(
  e: OpenSpaceEvent,
  posts: readonly BoardPost[],
  makeId: () => string = newSessionId
): { sessions: OpenSpaceSession[]; added: string[]; updated: number; left: number } {
  const byKey = new Map(e.sessions.map((s) => [lineKey(s.text), s.id] as const));
  const going = new Map<string, number>();
  for (const p of posts) {
    const id = byKey.get(lineKey(titleFromPost(p)));
    if (id && !going.has(id)) going.set(id, goingFromVotes(p.votes));
  }
  let updated = 0;
  const refreshed = e.sessions.map((s) => {
    const next = going.get(s.id);
    if (next === undefined || next === s.interest) return s;
    updated += 1;
    return { ...s, interest: next };
  });
  const base = updated > 0 ? { ...e, sessions: refreshed } : e;
  const { sessions, added, left } = sessionsFromPosts(base, posts, makeId);
  return { sessions, added: added.map((a) => a.sessionId), updated, left };
}
