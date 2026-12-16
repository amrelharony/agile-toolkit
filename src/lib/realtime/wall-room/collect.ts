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
 * A round saved again (it changed since its save) is kept once: `roundSave`
 * plans it against the lines the round's earlier saves put in, so each post
 * keeps its one line (changed in place when it took a merge), a line whose
 * post was merged away or hidden comes out, and only posts with no line yet
 * are added. The host's own work stays: lines that were there before the
 * round, and lines the host changed or deleted since (that post is theirs
 * now, and never added again). A round saved again into another list moves
 * its lines there only as room allows: a line that doesn't fit stays where
 * it is, never taken out with nowhere to go.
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

/* ── A round saved again ──────────────────────────────────────────── */

/**
 * A line one of a round's saves put in a tool's list, as the save wrote it.
 * The tool keeps these for the round (in memory, as the room is), so that
 * saving the same round again updates its lines instead of adding them twice.
 */
export interface SavedLine {
  id: string;
  /** The list it went in: a section's id ("" in a tool with one list). */
  list: string;
  /** Its text as the save wrote it. */
  text: string;
  /** The post it stands for: the post's own text as a key (case and spaces ignored). */
  post: string;
}

/** The lines one round's saves put in, by line id. */
export interface RoundLines {
  round: string | null;
  lines: ReadonlyMap<string, SavedLine>;
}

export const NO_ROUND_LINES: RoundLines = { round: null, lines: new Map() };

/** A post's own text as a key: the post a saved line stands for. */
export const postKey = (post: Pick<CollectPost, "text">): string => lineKey(post.text);

/** The lines kept for this round so far: none when they are another round's. */
export const linesOfRound = (kept: RoundLines, roundId: string): RoundLines =>
  kept.round === roundId ? kept : { round: roundId, lines: new Map() };

/** A saved line as its list holds it now: as the save wrote it, changed by the host, or gone. */
export type SavedLineNow = "as-saved" | "changed" | "gone";

/** Whether a stored line holds nothing but `keys` (a key set to undefined doesn't count). */
export function holdsOnly(item: object, keys: readonly string[]): boolean {
  return Object.entries(item).every(([k, v]) => v === undefined || keys.includes(k));
}

/**
 * How a list holds a saved line written as `keys` (an id and a text by
 * default): gone, as the save wrote it, or changed since (its text edited,
 * or given anything more: an owner, a link it was sent to, votes).
 */
export function plainLineNow(
  item: ({ text: string } & object) | undefined,
  line: SavedLine,
  keys: readonly string[] = ["id", "text"]
): SavedLineNow {
  if (!item) return "gone";
  return item.text === line.text && holdsOnly(item, keys) ? "as-saved" : "changed";
}

/** What saving a round (again) does to a tool's list. */
export interface RoundSave<P> {
  /**
   * Lines the round's earlier saves put in, to take out: their post was
   * merged away or hidden, or it moved to `list` (its new line is in `add`,
   * or `list` holds its line already).
   */
  drop: SavedLine[];
  /**
   * Lines the round's earlier saves put in that stay, each with its post and
   * its line now: `text` differs from `line.text` when the post took a merge.
   * One in another list stays there when `list` has no room for its post.
   */
  keep: { line: SavedLine; text: string; post: P }[];
  /**
   * New lines, in the posts' order, as many as there is room for. `from`:
   * the line in another list it takes the place of (that line is in `drop`).
   */
  add: { text: string; post: P; from?: SavedLine }[];
  /** Posts with no line, whose new line didn't fit. */
  left: number;
  /** Posts whose line stays in another list, as `list` had no room for them. */
  stayed: number;
}

/**
 * A round's posts as lines for a list, saved for the first time or again.
 * Each post (but one whose line the host changed or deleted since) gets one
 * line: the line an earlier save put in, changed in place if the post reads
 * differently now, or a new one, in the posts' order while there is room.
 * The earlier saves' lines with no post now come out. The round goes in
 * `list` now, so a line an earlier save put in another list moves here,
 * but only into room a post with no line yet doesn't need: a line that
 * doesn't fit stays where it is, so no post is left with no line. Lines
 * the list held before the round are left alone; by default a post isn't
 * added when the list holds its line already, or holds it twice (`repeats`
 * keeps every post). With nothing kept yet this is `linesFromPosts`.
 */
export function roundSave<P extends Pick<CollectPost, "text">>(
  posts: readonly P[],
  {
    kept,
    list,
    items,
    now,
    room,
    line,
    repeats = false,
  }: {
    /** The lines the round's earlier saves put in (`linesOfRound`). */
    kept: RoundLines;
    /** The list the round goes in now, and its lines. */
    list: string;
    items: readonly { id: string; text: string }[];
    /** How the tool holds a saved line now. */
    now: (line: SavedLine) => SavedLineNow;
    /** How many more lines the list has room for, as it stands. */
    room: number;
    /** A post as a line. */
    line: (post: P) => string;
    /** Every post gets its own line, even one that reads like another. */
    repeats?: boolean;
  }
): RoundSave<P> {
  type Wanted = { post: P; text: string };
  const here = new Set(items.map((i) => i.id));
  const theirs = new Set<string>();
  const drop: SavedLine[] = [];
  // The earlier saves' lines as they went in, not matched to a post yet:
  // in this list (`open`), and in another (`away`).
  const open: SavedLine[] = [];
  const away: SavedLine[] = [];
  kept.lines.forEach((l) => {
    if (now(l) !== "as-saved") theirs.add(l.post);
    else if (l.list !== list) away.push(l);
    else if (here.has(l.id)) open.push(l);
    else drop.push(l);
  });
  const mine = new Set(open.map((l) => l.id));
  const taken = new Set(items.filter((i) => !mine.has(i.id)).map((i) => lineKey(i.text)));
  const keep: RoundSave<P>["keep"] = [];
  const claim = (l: SavedLine, w: Wanted) => {
    open.splice(open.indexOf(l), 1);
    taken.add(lineKey(w.text));
    keep.push({ line: l, text: w.text, post: w.post });
  };
  const wanted: Wanted[] = posts
    .map((post) => ({ post, text: line(post) }))
    .filter((w) => w.text && !theirs.has(postKey(w.post)));
  // A post whose line reads as it did keeps it; then a post that took a
  // merge since keeps its line, changed, unless another line says it already.
  const rest = wanted.filter((w) => {
    const l = open.find((o) => lineKey(o.text) === lineKey(w.text));
    if (l) claim(l, w);
    return !l;
  });
  const fresh = rest.filter((w) => {
    const l = open.find((o) => o.post === postKey(w.post));
    const ok = l !== undefined && (repeats || !taken.has(lineKey(w.text)));
    if (ok) claim(l, w);
    return !ok;
  });
  // What is left open had no post: it comes out, and frees its room.
  drop.push(...open);
  // A post with a line in another list (the round went there before): that
  // line, matched the same way, by its text and then by its post.
  const from = new Map<Wanted, SavedLine>();
  const pair = (same: (l: SavedLine, w: Wanted) => boolean) =>
    fresh.forEach((w) => {
      const l = from.has(w) ? undefined : away.find((o) => same(o, w));
      if (!l) return;
      away.splice(away.indexOf(l), 1);
      from.set(w, l);
    });
  pair((l, w) => lineKey(l.text) === lineKey(w.text));
  pair((l, w) => l.post === postKey(w.post));
  // The lines left in another list had no post: they come out too.
  drop.push(...away);
  // A repeat of a line this list holds isn't added (but with `repeats`). A
  // post whose line was in another list is in this one already: that line comes out.
  const unique = fresh.filter((w) => {
    const key = lineKey(w.text);
    if (repeats || !taken.has(key)) {
      if (!repeats) taken.add(key);
      return true;
    }
    const l = from.get(w);
    if (l) drop.push(l);
    return false;
  });
  // The room goes to the posts with no line yet first, then to the ones
  // whose line moves here, each in the posts' order.
  let fits = (Number.isNaN(room) ? 0 : Math.max(0, Math.floor(room))) + open.length;
  const fit = new Set<Wanted>();
  for (const moves of [false, true]) {
    for (const w of unique) {
      if (fits <= 0 || from.has(w) !== moves) continue;
      fits -= 1;
      fit.add(w);
    }
  }
  const add: RoundSave<P>["add"] = [];
  let left = 0;
  let stayed = 0;
  for (const w of unique) {
    const l = from.get(w);
    if (fit.has(w)) {
      // A line moves only when its new line goes in.
      if (l) drop.push(l);
      add.push(l ? { ...w, from: l } : w);
    } else if (l) {
      // No room here: the line stays where it is, as the post reads now.
      keep.push({ line: l, text: w.text, post: w.post });
      stayed += 1;
    } else left += 1;
  }
  return { drop, keep, add, left, stayed };
}

/** The kept lines whose text changes (their post took a merge since). */
export const changedLines = <P>(s: RoundSave<P>) => s.keep.filter((k) => k.text !== k.line.text);

/**
 * What a save did to the round's earlier lines, in words ("1 changed,
 * 2 moved here, 1 taken out"), or "".
 */
export function resaveWords<P>(s: RoundSave<P>, changed = changedLines(s).length): string {
  const moved = s.add.filter((a) => a.from !== undefined).length;
  const out = s.drop.length - moved;
  return [
    changed > 0 ? `${changed} changed` : "",
    moved > 0 ? `${moved} moved here` : "",
    out > 0 ? `${out} taken out` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The lists a save writes: `list`, and any it takes lines out of or changes lines in. */
export const listsOfSave = <P>(s: RoundSave<P>, list: string): string[] =>
  Array.from(
    new Set([list, ...s.drop.map((l) => l.list), ...changedLines(s).map((k) => k.line.list)])
  );

/**
 * The round's lines after a save wrote `s`: the ones it took out gone, the
 * ones it changed as they read now, and `added` (the new lines as written,
 * in `list`) paired with their posts.
 */
export function linesAfterSave<P extends Pick<CollectPost, "text">>(
  kept: RoundLines,
  s: RoundSave<P>,
  list: string,
  added: readonly { id: string; text: string }[]
): RoundLines {
  const lines = new Map(kept.lines);
  for (const l of s.drop) lines.delete(l.id);
  for (const k of s.keep) lines.set(k.line.id, { ...k.line, text: k.text });
  const postOf = new Map(s.add.map((a) => [lineKey(a.text), postKey(a.post)] as const));
  for (const a of added) {
    const key = lineKey(a.text);
    lines.set(a.id, { id: a.id, list, text: a.text, post: postOf.get(key) ?? key });
  }
  return { round: kept.round, lines };
}

/**
 * The round's lines after an Undo of a save (`ids`: the lines it took out,
 * changed or added): each as it was before that save while its list holds
 * it again, forgotten otherwise. A round opened since keeps its own.
 */
export function linesAfterUndo(
  now: RoundLines,
  before: RoundLines,
  ids: readonly string[],
  holds: (id: string) => boolean
): RoundLines {
  if (now.round !== before.round) return now;
  const lines = new Map(now.lines);
  for (const id of ids) {
    const was = before.lines.get(id);
    if (was && holds(id)) lines.set(id, was);
    else lines.delete(id);
  }
  return { round: now.round, lines };
}

/** The ids a save touched: the lines it took out, changed and added. */
export function savedIds<P>(s: RoundSave<P>, added: readonly string[]): string[] {
  return [...s.drop.map((l) => l.id), ...changedLines(s).map((k) => k.line.id), ...added];
}

/**
 * A list with one save taken back (Undo): the lines it added out, the lines
 * it changed as they were (`before`: the list before the save), and the
 * lines it took out back where they were, as near as the list allows now.
 */
export function unsaveLines<T extends { id: string }>(
  items: readonly T[],
  before: readonly T[],
  {
    added,
    changed,
    dropped,
  }: {
    added: ReadonlySet<string>;
    changed: ReadonlySet<string>;
    dropped: ReadonlySet<string>;
  }
): T[] {
  const was = new Map(before.map((i) => [i.id, i] as const));
  const out = items
    .filter((i) => !added.has(i.id))
    .map((i) => (changed.has(i.id) ? (was.get(i.id) ?? i) : i));
  before.forEach((i, n) => {
    if (!dropped.has(i.id) || out.some((o) => o.id === i.id)) return;
    out.splice(Math.min(n, out.length), 0, i);
  });
  return out;
}
