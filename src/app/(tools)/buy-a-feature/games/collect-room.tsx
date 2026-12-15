"use client";

/**
 * "Collect from the room" for a feature tree or a future look-back: the
 * Audience Wall's room (`tool="audience-wall"`, a borrowed room listed in
 * ROOM_LENDERS), loaded only when asked for, as Kickoff's is. People post
 * from their phones without names; every round starts hidden until the
 * host reveals it, and nothing reaches the game until the host presses
 * Save round. Then each post becomes a leaf in Not placed yet (a tree) or
 * an answer (a look-back), most upvoted first, with its upvotes, the
 * duplicates merged into it, and only as many as the game has room for.
 * The kit's Undo takes that save back out. A round saved again (it took
 * more posts since) adds only the posts the game doesn't hold; with none,
 * it is saved.
 *
 * The room's game is fixed for its life: the panel keys this by the game
 * and holds it in its own slot, outside the game's view, until the host
 * closes it; the page asks before anything the host does would take the
 * game away, then ends the room for every phone. A game finished or
 * deleted meanwhile (by Amr or a sync) leaves the room up, and Save round
 * says why it can't save. While it is live it registers with Amr's
 * live-wall registry (counts only), and it tells the page its session
 * (`onSessionChange`) and whether its round holds posts not saved yet.
 *
 * No AI here: nothing in this module, or anything it loads, sends a post
 * to an AI service.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { WallRoomHost, type WallSessionState } from "@/components/collab/wall-room/wall-room-host";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { registerLiveWall } from "@/lib/audience-wall/live";
import {
  LEAF_TEXT_MAX,
  PRODUCT_ANSWER_MAX,
  addAnswers,
  addLeaves,
  plural,
  removeAnswer,
  removeLeaves,
} from "@/lib/buy-a-feature/product-games";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { lineFromPost, linesFromPosts } from "@/lib/realtime/wall-room/collect";
import type { WallRoundResult } from "@/lib/realtime/wall-room/protocol";
import type { WallRoom } from "@/lib/realtime/wall-room/use-wall-room";
import { lineKey } from "@/lib/sectioned/model";
import { PRODUCT_GAME_ROOM_NOTE } from "@/lib/site/workshop-disclosure";
import { TOOL_LIST_MAX, type ProductGame } from "@/lib/stores/workspace-types";
import type { GameHandle } from "./handle";

/** The room's kind of wall, as Amr's room_status reports it. */
export const PRODUCT_GAME_ROOM_KIND = "product-game";

/** Save round's reasons when the room's game changed under it. */
export const ROOM_GAME_FINISHED = "This game is finished. Reopen it to save the round.";
export const ROOM_GAME_GONE = "This game was deleted, so the round can't be saved into it.";

/** The collect room as the page sees it: open (and live or ended), with posts not saved yet. */
export interface ProductGameRoom {
  live: boolean;
  unsaved: boolean;
  end: () => Promise<void>;
}

/** The round's posts as new lines for the game, with the upvotes each came with. */
export function collectLines(
  result: Pick<WallRoundResult, "posts">,
  game: ProductGame
): { texts: string[]; left: number; votes: Map<string, number> } {
  const tree = game.kind === "tree";
  const max = tree ? LEAF_TEXT_MAX : PRODUCT_ANSWER_MAX;
  const current = tree ? (game.leaves ?? []) : (game.answers ?? []);
  const room = (tree ? TOOL_LIST_MAX.productLeaves : TOOL_LIST_MAX.productAnswers) - current.length;
  const { texts, left } = linesFromPosts(
    result.posts,
    current.map((x) => x.text),
    room,
    max
  );
  const votes = new Map<string, number>();
  for (const p of result.posts) {
    const key = lineKey(lineFromPost(p, max));
    if (!votes.has(key)) votes.set(key, p.votes);
  }
  return { texts, left, votes };
}

export function CollectRoom({
  handle,
  onSessionChange,
  crypto: cryptoImpl,
}: {
  handle: GameHandle;
  /** The room's session from its start until the host closes it; null after. */
  onSessionChange: (room: ProductGameRoom | null) => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}) {
  const { game } = handle;
  const announce = useAnnounce();
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const tree = game.kind === "tree";
  const where = tree ? "Not placed yet" : "the answers";

  // The kit's session and the round's own unsaved posts (hidden ones count) make one signal.
  const session = useRef<WallSessionState | null>(null);
  const roundUnsaved = useRef(false);
  const report = useRef(onSessionChange);
  report.current = onSessionChange;
  // Once it unmounts it says nothing more: a late word would hold its game for the page.
  const alive = useRef(true);
  const tell = useCallback(() => {
    if (!alive.current) return;
    const s = session.current;
    report.current(
      s
        ? { live: s.live, unsaved: s.unsaved || (s.live && roundUnsaved.current), end: s.end }
        : null
    );
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      report.current(null);
    };
  }, []);

  const save = (result: WallRoundResult) => {
    const cur = handle.read();
    // Finished or deleted while the room was open (Amr, or a sync): the round stays unsaved.
    if (!cur || cur.status === "finished") {
      setProblem(cur ? ROOM_GAME_FINISHED : ROOM_GAME_GONE);
      return false;
    }
    const { texts, left, votes } = collectLines(result, cur);
    if (texts.length === 0 && left === 0) {
      // Every post is in the game already (saved before, say): the round is
      // kept, so it counts as saved.
      setProblem(null);
      setNote(`Every post from this round is ${tree ? "on the tree" : "in the answers"} already.`);
      return;
    }
    let added: string[] = [];
    const refused = handle.write((g) => {
      const r = tree ? addLeaves(g, texts, { votes }) : addAnswers(g, texts, { votes });
      added = r.added;
      return r.added.length > 0 ? r.game : (r.refused ?? "No new posts to add from this round.");
    });
    if (refused || added.length === 0) {
      setProblem(refused ?? "No new posts to add from this round.");
      return false;
    }
    const ids = added;
    handle.log(BUY_FEATURE_ACTIONS.PRODUCT_ITEMS_COLLECTED, { kind: game.kind, count: ids.length });
    setProblem(null);
    setNote(
      left > 0
        ? `${plural(left, "post")} didn't fit: a ${tree ? "tree holds 120 leaves" : "look-back holds 60 answers"}.`
        : null
    );
    announce(`Added ${plural(ids.length, "post")} from the room to ${where}.`);
    return () => {
      handle.write((g) =>
        tree ? removeLeaves(g, ids) : ids.reduce((acc, id) => removeAnswer(acc, id), g)
      );
    };
  };

  return (
    <div className="space-y-2">
      <WallRoomHost
        tool="audience-wall"
        toolName="Audience Wall"
        startLabel="Collect from the room"
        description={PRODUCT_GAME_ROOM_NOTE}
        defaultPrompt={
          tree ? `What should ${game.title} do next? One idea per post.` : (game.question ?? "")
        }
        defaultMode="hidden"
        crypto={cryptoImpl}
        onSave={save}
        onSessionChange={(s) => {
          session.current = s;
          if (!s) roundUnsaved.current = false;
          tell();
        }}
      >
        {(room, { unsaved }) => (
          <LiveRoom
            room={room}
            unsaved={unsaved}
            onUnsaved={(u) => {
              roundUnsaved.current = u;
              tell();
            }}
          />
        )}
      </WallRoomHost>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * Mounted only while the room is live: registers it for Amr (counts only)
 * and passes on whether its round holds posts not saved yet.
 */
function LiveRoom({
  room,
  unsaved,
  onUnsaved,
}: {
  room: WallRoom;
  unsaved: boolean;
  onUnsaved: (unsaved: boolean) => void;
}) {
  const roomRef = useRef(room);
  roomRef.current = room;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  const tellRef = useRef(onUnsaved);
  tellRef.current = onUnsaved;

  useEffect(() => {
    tellRef.current(unsaved);
  }, [unsaved]);
  useEffect(() => () => tellRef.current(false), []);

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
            kind: PRODUCT_GAME_ROOM_KIND,
            unsaved: unsavedRef.current,
          };
        },
        openRound: (prompt, mode) => roomRef.current.openRound(prompt, mode),
        setOpen: (open) => roomRef.current.setOpen(open),
        reveal: () => roomRef.current.reveal(),
        lowerAllHands: () => roomRef.current.lowerAllHands(),
      }),
    []
  );

  return null;
}
