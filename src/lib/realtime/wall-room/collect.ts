/**
 * A saved wall round's posts as lines for a tool's list: each post's text
 * with the duplicates merged into it as "(also: …)", one line cut to the
 * tool's item cap, most upvoted first (the round's own order), leaving out
 * lines the list already holds and repeats (case and spaces ignored), and
 * only as many as the list has room for.
 *
 * Lifted from Kickoff's "Collect from the room", which calls it, so every
 * tool that borrows the Audience Wall's room to collect lines (Open Space,
 * Liberating Structures, Buy-a-Feature) reads posts the same way.
 *
 * Pure and server-safe: no store, no React.
 */

import { cutText } from "@/lib/utils/cut-text";
import type { WallResultPost } from "./protocol";

/** The parts of a post a line is made from. */
export type CollectPost = Pick<WallResultPost, "text" | "merged">;

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** How two lines compare: case and spaces ignored. */
const lineKey = (text: string): string => oneLine(text).toLowerCase();

/** One line, cut to `max` characters with "…" when it was longer. */
function cutLine(text: string, max: number): string {
  const t = oneLine(text);
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/** A post as one line: its text, then the duplicates merged into it, cut to `max`. */
export function lineFromPost(post: CollectPost, max: number): string {
  const also = post.merged.length > 0 ? ` (also: ${post.merged.join("; ")})` : "";
  return cutLine(`${post.text}${also}`, max);
}

/**
 * The posts as new lines for a list that already holds `current` and has
 * `room` lines free: in the posts' order, without blanks, lines it already
 * holds or repeats, at most `room` of them. `left` counts the ones that
 * didn't fit.
 */
export function linesFromPosts(
  posts: readonly CollectPost[],
  current: readonly string[],
  room: number,
  max: number
): { texts: string[]; left: number } {
  const seen = new Set(current.map(lineKey));
  const texts: string[] = [];
  for (const p of posts) {
    const text = lineFromPost(p, max);
    const key = lineKey(text);
    if (!text || seen.has(key)) continue;
    seen.add(key);
    texts.push(text);
  }
  const fits = Number.isFinite(room) ? Math.max(0, Math.floor(room)) : 0;
  return { texts: texts.slice(0, fits), left: Math.max(0, texts.length - fits) };
}
