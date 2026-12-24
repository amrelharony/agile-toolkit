"use client";

/**
 * The live board: the Audience Wall's room (`tool="audience-wall"`, its
 * room kind and channel; `/join` names it Audience Wall), loaded only when
 * the host asks for it. People post session titles from their phones,
 * without names, and upvote the ones they'd go to. Phones see the prompt
 * (`boardPrompt`), never the agenda: the Present screen shows that.
 *
 * Nothing reaches the marketplace until the host says:
 * - "Add N new posts to the marketplace": each post not on the agenda yet
 *   becomes a session, Going its upvotes + 1 (the wall refuses an upvote
 *   on your own post, and the proposer is going). The page keeps which post
 *   (its id and its text key) made which session in memory only, for this
 *   round, never stored. A post whose session was merged or deleted since
 *   isn't new.
 * - "Update Going from the board": those sessions' Going from the posts'
 *   upvotes now. A post merged away or hidden keeps its session's Going.
 * - Save round (again once the round changed): the posts not on the agenda yet are added.
 *   A saved round has no post ids, so the posts this round collected (with
 *   the button, or by an earlier save) are matched by their text key: their sessions refresh their Going, and a
 *   post whose session the host merged or deleted is never added again. A
 *   session typed by hand keeps its Going. With no room for one new post,
 *   it is refused, and the round stays unsaved.
 * Each has Undo.
 *
 * While it is live it registers with Amr's live-wall registry (counts
 * only), and its `openRound` refuses while sessions came from this round's
 * posts, so Amr's open_round can't wipe them. The page hears the session
 * (`onBoardChange`) so it asks before anything would end it.
 */

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { WallRoomHost, type WallSessionState } from "@/components/collab/wall-room/wall-room-host";
import { Button } from "@/components/ui/button";
import { registerLiveWall } from "@/lib/audience-wall/live";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { removeCards } from "@/lib/boards/model";
import {
  OPEN_SPACE_MAX,
  OPEN_SPACE_TOO_BIG,
  fitsRow,
  layoutOf,
  lineKey,
  sessionsText,
} from "@/lib/open-space/model";
import {
  OPEN_SPACE_ROOM_KIND,
  boardPrompt,
  goingFromBoard,
  sessionsFromPosts,
  sessionsFromRound,
  titleFromPost,
} from "@/lib/open-space/board";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { WallRoundResult } from "@/lib/realtime/wall-room/protocol";
import type { WallRoom } from "@/lib/realtime/wall-room/use-wall-room";
import {
  OPEN_SPACE_BOARD_KEEPS,
  OPEN_SPACE_BOARD_NOTE,
  OPEN_SPACE_GOING_NOTE,
} from "@/lib/site/workshop-disclosure";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { OPEN_SPACE_GONE, type OpenSpaceHandle } from "./event-handle";

/** The board as the page sees it: open (`live`), holding posts not saved yet, and how to end it. */
export interface LiveBoardState {
  live: boolean;
  unsaved: boolean;
  end: () => Promise<void>;
}

/**
 * Which post made which session, for one round: by the post's id (the Add
 * button's; a saved round has no ids), and by its text key.
 */
interface PostMap {
  round: string | null;
  ids: Map<string, string>;
  keys: Map<string, string>;
}

const emptyMap = (round: string | null): PostMap => ({ round, ids: new Map(), keys: new Map() });

const postsText = (n: number) => `${n} new ${n === 1 ? "post" : "posts"}`;

/** Why no new post went in: the event holds as many sessions as it can. */
const MARKETPLACE_FULL = `The marketplace is full: an open space holds ${OPEN_SPACE_MAX.sessions} sessions.`;

/** Each session's Going before a change and right after it, by session id. */
type GoingChange = ReadonlyMap<string, { was?: number; put?: number }>;
const goingChange = (before: readonly OpenSpaceSession[], after: readonly OpenSpaceSession[]) =>
  new Map(
    before.map((s) => [s.id, { was: s.interest, put: after.find((x) => x.id === s.id)?.interest }])
  );

/**
 * The event's sessions with the ones in `ids` taken out and Going put back
 * for the rest, where nobody has changed it since.
 */
function undoOf(ids: readonly string[], going: GoingChange) {
  return (e: OpenSpaceEvent): OpenSpaceEvent => {
    const kept = removeCards(e.sessions, ids, layoutOf(e)).map((s) => {
      const change = going.get(s.id);
      if (!change || change.put !== s.interest) return s;
      const { was } = change;
      if (was === s.interest) return s;
      const { interest: _now, ...rest } = s;
      void _now;
      return was === undefined ? rest : { ...rest, interest: was };
    });
    return { ...e, sessions: kept };
  };
}

export function LiveBoard({
  handle,
  onBoardChange,
  crypto,
}: {
  handle: OpenSpaceHandle;
  onBoardChange: (state: LiveBoardState | null) => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}) {
  const [session, setSession] = useState<WallSessionState | null>(null);
  const [roundUnsaved, setRoundUnsaved] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mapRef = useRef<PostMap>(emptyMap(null));
  const [, setMapVersion] = useState(0);
  const changed = useCallback(() => setMapVersion((n) => n + 1), []);
  const boardRef = useRef(onBoardChange);
  boardRef.current = onBoardChange;

  useEffect(() => {
    boardRef.current(
      session
        ? {
            live: session.live,
            unsaved: session.unsaved || (session.live && roundUnsaved),
            end: session.end,
          }
        : null
    );
  }, [session, roundUnsaved]);
  useEffect(() => () => boardRef.current(null), []);

  const saveRound = (result: WallRoundResult) => {
    const cur = handle.read();
    if (!cur) {
      setNote(OPEN_SPACE_GONE);
      return false;
    }
    const map = mapRef.current;
    const mine = map.round === result.roundId;
    const collected = mine ? map.keys : new Map<string, string>();
    const { sessions, added, updated, left } = sessionsFromRound(cur, result.posts, collected);
    // Not one new post fits: refuse, even with Going to refresh (Update Going
    // from the board still does that), so the round stays unsaved and New
    // round, End room and the agent still ask before its posts go.
    if (added.length === 0 && left > 0) {
      setNote(MARKETPLACE_FULL);
      return false;
    }
    if (added.length === 0 && updated === 0) {
      setNote("Every post is already in the marketplace.");
      // Nothing to change: every post of the round is on the agenda already.
      return () => {};
    }
    const next = { ...cur, sessions };
    if (!fitsRow(next)) {
      setNote(OPEN_SPACE_TOO_BIG);
      return false;
    }
    const going = goingChange(cur.sessions, sessions);
    const w = handle.write(() => next);
    if (!w.ok) {
      setNote(w.message ?? "The posts couldn't be added.");
      return false;
    }
    // These posts are collected now, as with the Add button: saving again
    // refreshes their sessions' Going, and never brings a deleted one back.
    const saved = sessions
      .filter((s) => added.includes(s.id))
      .map((s) => [lineKey(s.text), s.id] as const);
    if (mine) for (const [key, id] of saved) map.keys.set(key, id);
    changed();
    if (added.length > 0) {
      handle.log(OPEN_SPACE_ACTIONS.SESSIONS_COLLECTED, { eventId: cur.id, count: added.length });
    }
    setNote(
      [
        added.length > 0 ? `Added ${sessionsText(added.length)} to the marketplace.` : "",
        updated > 0 ? `Updated Going for ${sessionsText(updated)}.` : "",
        left > 0 ? `${postsText(left)} didn't fit.` : "",
      ]
        .filter(Boolean)
        .join(" ")
    );
    return () => {
      handle.write(undoOf(added, going));
      for (const [key, id] of saved) if (map.keys.get(key) === id) map.keys.delete(key);
      changed();
    };
  };

  return (
    <div className="space-y-3">
      <WallRoomHost
        tool="audience-wall"
        toolName="Audience Wall"
        startLabel="Start the live board"
        description="People propose sessions and upvote them from their phones, without names. Nothing reaches the marketplace until you add it."
        defaultMode="live"
        defaultPrompt={boardPrompt(handle.event.theme)}
        crypto={crypto}
        onSave={saveRound}
        onSessionChange={setSession}
      >
        {(room, { unsaved }) => (
          <BoardControls
            room={room}
            unsaved={unsaved}
            handle={handle}
            mapRef={mapRef}
            onMapChange={changed}
            onRoundUnsaved={setRoundUnsaved}
            onNote={setNote}
          />
        )}
      </WallRoomHost>
      <p className="text-xs text-sub">{OPEN_SPACE_BOARD_NOTE}</p>
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * Mounted only while the board is live: the host's buttons, the
 * registration with Amr's live-wall registry (counts only), and whether
 * the round holds posts not saved yet.
 */
function BoardControls({
  room,
  unsaved,
  handle,
  mapRef,
  onMapChange,
  onRoundUnsaved,
  onNote,
}: {
  room: WallRoom;
  unsaved: boolean;
  handle: OpenSpaceHandle;
  mapRef: MutableRefObject<PostMap>;
  onMapChange: () => void;
  onRoundUnsaved: (unsaved: boolean) => void;
  onNote: (note: string | null) => void;
}) {
  const roomRef = useRef(room);
  roomRef.current = room;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  const roundId = room.round?.id ?? null;

  useEffect(() => {
    onRoundUnsaved(unsaved);
  }, [unsaved, onRoundUnsaved]);
  useEffect(() => () => onRoundUnsaved(false), [onRoundUnsaved]);

  // A new round starts a new map: the sessions from the last one stay.
  useEffect(() => {
    if (mapRef.current.round === roundId) return;
    mapRef.current = emptyMap(roundId);
    onMapChange();
  }, [roundId, mapRef, onMapChange]);

  useEffect(
    () =>
      registerLiveWall({
        status: () => {
          const r = roomRef.current;
          return {
            prompt: r.round?.prompt ?? null,
            open: r.round?.open ?? false,
            mode: r.round?.mode ?? "hidden",
            posts: r.round?.count ?? 0,
            shown: Boolean(r.round && r.round.posts !== null),
            hands: r.hands.length,
            people: r.members.length,
            scoring: r.round?.scoring ?? null,
            kind: OPEN_SPACE_ROOM_KIND,
            unsaved: unsavedRef.current,
          };
        },
        // A new round would leave this round's sessions without their posts.
        openRound: (prompt, mode) => {
          const map = mapRef.current;
          if (map.round === (roomRef.current.round?.id ?? null) && map.ids.size > 0) return false;
          return roomRef.current.openRound(prompt, mode);
        },
        setOpen: (open) => roomRef.current.setOpen(open),
        reveal: () => roomRef.current.reveal(),
        lowerAllHands: () => roomRef.current.lowerAllHands(),
      }),
    [mapRef]
  );

  const { ids, keys: collected } =
    mapRef.current.round === roundId ? mapRef.current : emptyMap(roundId);
  const posts = (room.round?.posts ?? []).filter((p) => !p.hidden);
  const keys = new Set(handle.event.sessions.map((s) => lineKey(s.text)));
  const fresh = posts.filter((p) => {
    if (ids.has(p.id)) return false;
    const key = lineKey(titleFromPost(p));
    if (!key || keys.has(key) || collected.has(key)) return false;
    keys.add(key);
    return true;
  });
  const mapped = posts.filter((p) => ids.has(p.id));
  const hidden = room.round !== null && room.round.posts === null;

  const addPosts = () => {
    const cur = handle.read();
    if (!cur) {
      onNote(OPEN_SPACE_GONE);
      return;
    }
    const { sessions, added, left } = sessionsFromPosts(cur, fresh);
    if (added.length === 0) {
      onNote(left > 0 ? MARKETPLACE_FULL : "Every post is already in the marketplace.");
      return;
    }
    const next = { ...cur, sessions };
    if (!fitsRow(next)) {
      onNote(OPEN_SPACE_TOO_BIG);
      return;
    }
    const newIds = added.map((a) => a.sessionId);
    const map = mapRef.current;
    undoable({
      id: `os-collect-${cur.id}`,
      label: `Added ${sessionsText(added.length)} from the board`,
      apply: () => {
        handle.write(() => next);
        for (const a of added) {
          if (a.postId) map.ids.set(a.postId, a.sessionId);
          map.keys.set(a.key, a.sessionId);
        }
        onMapChange();
        handle.log(OPEN_SPACE_ACTIONS.SESSIONS_COLLECTED, { eventId: cur.id, count: added.length });
      },
      revert: () => {
        handle.write(undoOf(newIds, new Map()));
        for (const a of added) {
          if (a.postId) map.ids.delete(a.postId);
          if (map.keys.get(a.key) === a.sessionId) map.keys.delete(a.key);
        }
        onMapChange();
      },
    });
    onNote(left > 0 ? `${postsText(left)} didn't fit: the marketplace is full.` : null);
  };

  const updateGoing = () => {
    const cur = handle.read();
    if (!cur) {
      onNote(OPEN_SPACE_GONE);
      return;
    }
    const { sessions, changed } = goingFromBoard(cur, ids, mapped);
    if (changed === 0) {
      onNote("Going already matches the board.");
      return;
    }
    const going = goingChange(cur.sessions, sessions);
    const posted = mapped.map((p) => ({ id: p.id, votes: p.votes }));
    const map = new Map(ids);
    undoable({
      id: `os-going-${cur.id}`,
      label: `Updated Going for ${sessionsText(changed)}`,
      apply: () => {
        handle.write((e) => ({ ...e, sessions: goingFromBoard(e, map, posted).sessions }));
      },
      revert: () => {
        handle.write(undoOf([], going));
      },
    });
    onNote(null);
  };

  return (
    <section
      aria-label="Add to the marketplace"
      className="space-y-2 rounded-lg border border-border bg-card p-3"
    >
      <div className="flex min-w-0 flex-wrap gap-2">
        {fresh.length > 0 ? (
          <Button type="button" variant="toolkit" className="gap-1.5" onClick={addPosts}>
            Add {postsText(fresh.length)} to the marketplace
          </Button>
        ) : (
          <p className="text-sm text-sub">
            {hidden
              ? "Reveal the posts to add them to the marketplace."
              : "Every post on the board is in the marketplace."}
          </p>
        )}
        {mapped.length > 0 && (
          <Button type="button" variant="outline" onClick={updateGoing}>
            Update Going from the board
          </Button>
        )}
      </div>
      <p className="text-xs text-sub">
        {OPEN_SPACE_GOING_NOTE} {OPEN_SPACE_BOARD_KEEPS}
      </p>
    </section>
  );
}
