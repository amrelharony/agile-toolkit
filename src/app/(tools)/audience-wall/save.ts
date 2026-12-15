/**
 * Save round, for Audience Wall: a live round's result becomes a saved
 * wall of the kind the room was opened as, at the front of the list,
 * logged by its counts (never its text), with Amr's cheer. Hands back the
 * undo the wall kit puts in its toast, or false when there's nothing to
 * keep.
 *
 * A round saved again (it took more posts, answers or upvotes since) updates
 * the wall it was saved as, keeping what the host did with that wall (the
 * duplicates merged there, its themes on the posts still there, and the
 * items sent from it), so a round makes one wall. Its Undo puts the wall
 * back as it was before.
 */

import { nanoid } from "nanoid";
import { cheer } from "@/lib/celebrate/cheer";
import {
  mergeSessionPosts,
  sessionFromResult,
  type WallKind,
  type WallResultLike,
  type WallSession,
} from "@/lib/audience-wall/model";
import { readWalls, updateWalls } from "@/lib/audience-wall/store";
import { AUDIENCE_WALL_ACTIONS } from "@/lib/history/event-actions";

type Log = (action: string, payload?: Record<string, unknown>) => void;

/**
 * The wall each live round was saved as, by round id, with the round as the
 * room held it at that save (to tell the host's merges on the wall from the
 * room's own): in memory only, as the room is.
 */
const wallOfRound = new Map<string, { id: string; room: WallSession }>();

/**
 * The wall saved again: its posts as the room holds them now, with what the
 * host did to the earlier copy put back by post text: the duplicates they
 * merged on the wall (`room`: the round as the earlier save had it; a merge
 * the room made is the room's to keep or undo), its themes, and the items
 * sent from it.
 */
function keepWork(earlier: WallSession, room: WallSession, fresh: WallSession): WallSession {
  const roomMerged = new Map(room.posts.map((p) => [p.text, new Set(p.merged)] as const));
  let next = fresh;
  for (const p of earlier.posts) {
    for (const text of p.merged) {
      if (roomMerged.get(p.text)?.has(text)) continue;
      const into = next.posts.find((q) => q.text === p.text);
      const from = next.posts.find((q) => q.text === text && q !== into);
      if (into && from) next = mergeSessionPosts(next, from.id, into.id);
    }
  }
  const textOf = new Map(earlier.posts.map((p) => [p.id, p.text]));
  const idOf = new Map(next.posts.map((p) => [p.text, p.id]));
  const themes = earlier.themes
    .map((t) => ({
      ...t,
      postIds: t.postIds.flatMap((id) => {
        const to = idOf.get(textOf.get(id) ?? "");
        return to ? [to] : [];
      }),
    }))
    .filter((t) => t.postIds.length > 0);
  return { ...next, themes, sent: earlier.sent };
}

export function saveWallRound(
  result: WallResultLike & { roundId: string; mode: string },
  kind: WallKind,
  { log, now = () => new Date() }: { log: Log; now?: () => Date }
): false | (() => void) {
  const known = wallOfRound.get(result.roundId);
  const earlier = known ? readWalls().find((s) => s.id === known.id) : undefined;
  const fresh = sessionFromResult(result, kind, {
    id: earlier?.id ?? `wall_${nanoid(10)}`,
    savedAt: result.closedAt || now().toISOString(),
  });
  if (fresh.posts.length === 0) return false;
  const session = earlier && known ? keepWork(earlier, known.room, fresh) : fresh;
  updateWalls((list) =>
    earlier ? list.map((s) => (s.id === session.id ? session : s)) : [session, ...list]
  );
  const mark = { id: session.id, room: fresh };
  wallOfRound.set(result.roundId, mark);
  log(AUDIENCE_WALL_ACTIONS.WALL_SAVED, {
    kind,
    mode: result.mode,
    posts: session.posts.length,
  });
  cheer("audience-wall", "result");
  return () => {
    if (earlier && known) {
      updateWalls((list) => list.map((s) => (s.id === session.id ? earlier : s)));
      if (wallOfRound.get(result.roundId) === mark) wallOfRound.set(result.roundId, known);
      return;
    }
    updateWalls((list) => list.filter((s) => s.id !== session.id));
    if (wallOfRound.get(result.roundId) === mark) wallOfRound.delete(result.roundId);
  };
}
