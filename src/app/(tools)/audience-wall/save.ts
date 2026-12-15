/**
 * Save round, for Audience Wall: a live round's result becomes a saved
 * wall of the kind the room was opened as, at the front of the list,
 * logged by its counts (never its text), with Amr's cheer. Hands back the
 * undo the wall kit puts in its toast, or false when there's nothing to
 * keep.
 *
 * A round saved again (it took more posts, answers or upvotes since) updates
 * the wall it was saved as, keeping what the host did with that wall (the
 * items sent from it, and its themes on the posts still there), so a round
 * makes one wall. Its Undo puts the wall back as it was before.
 */

import { nanoid } from "nanoid";
import { cheer } from "@/lib/celebrate/cheer";
import {
  sessionFromResult,
  type WallKind,
  type WallResultLike,
  type WallSession,
} from "@/lib/audience-wall/model";
import { readWalls, updateWalls } from "@/lib/audience-wall/store";
import { AUDIENCE_WALL_ACTIONS } from "@/lib/history/event-actions";

type Log = (action: string, payload?: Record<string, unknown>) => void;

/** The wall each live round was saved as, by round id: in memory only, as the room is. */
const wallOfRound = new Map<string, string>();

/** The wall saved again: its new posts, with the earlier copy's sent items and themes (by post text). */
function keepWork(earlier: WallSession, next: WallSession): WallSession {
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
  const earlier = known ? readWalls().find((s) => s.id === known) : undefined;
  const fresh = sessionFromResult(result, kind, {
    id: earlier?.id ?? `wall_${nanoid(10)}`,
    savedAt: result.closedAt || now().toISOString(),
  });
  if (fresh.posts.length === 0) return false;
  const session = earlier ? keepWork(earlier, fresh) : fresh;
  updateWalls((list) =>
    earlier ? list.map((s) => (s.id === session.id ? session : s)) : [session, ...list]
  );
  wallOfRound.set(result.roundId, session.id);
  log(AUDIENCE_WALL_ACTIONS.WALL_SAVED, {
    kind,
    mode: result.mode,
    posts: session.posts.length,
  });
  cheer("audience-wall", "result");
  return () => {
    if (earlier) {
      updateWalls((list) => list.map((s) => (s.id === session.id ? earlier : s)));
      return;
    }
    updateWalls((list) => list.filter((s) => s.id !== session.id));
    if (wallOfRound.get(result.roundId) === session.id) wallOfRound.delete(result.roundId);
  };
}
