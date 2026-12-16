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
 * The kit's Undo takes that save back out. A round saved again (it changed
 * since) updates its own leaves or answers, as Kickoff's room does
 * (`roundSave`): their text and upvotes as they stand, one merged away or
 * hidden taken out, new posts added; a leaf the host placed, an answer in a
 * theme or a line they edited stays theirs. With nothing to change, it is
 * saved; with no room for one new post, it is refused, whatever else changed.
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
  VOTES_MAX,
  addAnswers,
  addLeaves,
  plural,
  removeAnswer,
  removeLeaves,
  restoreLeaf,
} from "@/lib/buy-a-feature/product-games";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import {
  NO_ROUND_LINES,
  lineFromPost,
  linesAfterSave,
  linesAfterUndo,
  linesOfRound,
  plainLineNow,
  resaveWords,
  roundSave,
  savedIds,
  unsaveLines,
  type RoundLines,
  type RoundSave,
} from "@/lib/realtime/wall-room/collect";
import type { WallResultPost, WallRoundResult } from "@/lib/realtime/wall-room/protocol";
import type { WallRoom } from "@/lib/realtime/wall-room/use-wall-room";
import { lineKey } from "@/lib/sectioned/model";
import { PRODUCT_GAME_ROOM_NOTE } from "@/lib/site/workshop-disclosure";
import {
  TOOL_LIST_MAX,
  type ProductGame,
  type ProductGameItem,
  type ProductTreeLeaf,
} from "@/lib/stores/workspace-types";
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

/** A game's leaves (a tree) or answers (a look-back): the list a room's posts go in. */
const itemsOfGame = (g: ProductGame): (ProductTreeLeaf | ProductGameItem)[] =>
  g.kind === "tree" ? (g.leaves ?? []) : (g.answers ?? []);

/** A post's upvotes, as a leaf or an answer keeps them. */
const votesOf = (v: number): number =>
  Number.isFinite(v) ? Math.min(VOTES_MAX, Math.max(0, Math.trunc(v))) : 0;

/** What a leaf or an answer holds when a save writes it (anything more is the host's). */
const LEAF_KEYS = ["id", "text", "col", "row", "order", "votes"];
const ANSWER_KEYS = ["id", "text", "votes"];

/**
 * The round's posts as lines for the game, saved for the first time or
 * again (`kept`: the lines the round's earlier saves put in), with the
 * upvotes each came with. A leaf the host placed on the tree, an answer
 * they put in a theme, or a line they edited or deleted is theirs: it stays
 * as it is, and its post isn't added again.
 */
export function collectPlan(
  result: Pick<WallRoundResult, "posts">,
  game: ProductGame,
  kept: RoundLines = NO_ROUND_LINES
): RoundSave<WallResultPost> {
  const tree = game.kind === "tree";
  const max = tree ? LEAF_TEXT_MAX : PRODUCT_ANSWER_MAX;
  const current = itemsOfGame(game);
  const themed = new Set((game.themes ?? []).flatMap((t) => t.answerIds));
  return roundSave(result.posts, {
    kept,
    list: "",
    items: current,
    now: (l) => {
      const x = current.find((c) => c.id === l.id);
      if (x && (tree ? (x as ProductTreeLeaf).col !== null : themed.has(x.id))) return "changed";
      return plainLineNow(x, l, tree ? LEAF_KEYS : ANSWER_KEYS);
    },
    room: (tree ? TOOL_LIST_MAX.productLeaves : TOOL_LIST_MAX.productAnswers) - current.length,
    line: (p) => lineFromPost(p, max),
  });
}

/** The game with these leaves' or answers' text and upvotes set. */
function withLines(
  g: ProductGame,
  lines: ReadonlyMap<string, { text: string; votes: number }>
): ProductGame {
  const set = <T extends ProductTreeLeaf | ProductGameItem>(x: T): T => {
    const now = lines.get(x.id);
    if (!now) return x;
    const { votes: _was, ...rest } = x;
    void _was;
    return (
      now.votes > 0 ? { ...rest, text: now.text, votes: now.votes } : { ...rest, text: now.text }
    ) as T;
  };
  return g.kind === "tree"
    ? { ...g, leaves: (g.leaves ?? []).map(set) }
    : { ...g, answers: (g.answers ?? []).map(set) };
}

/** These lines' text and upvotes as the game holds them. */
const linesIn = (g: ProductGame, ids: ReadonlyMap<string, unknown>) =>
  new Map(
    itemsOfGame(g)
      .filter((x) => ids.has(x.id))
      .map((x) => [x.id, { text: x.text, votes: x.votes ?? 0 }] as const)
  );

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
  // The leaves or answers this round's saves put in, so a round saved again updates them.
  const kept = useRef<RoundLines>(NO_ROUND_LINES);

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
    const before = linesOfRound(kept.current, result.roundId);
    const plan = collectPlan(result, cur, before);
    // A line's text, and its upvotes now, for the lines this round's saves put in.
    const fresh = new Map(
      plan.keep
        .map((k) => [k.line.id, { text: k.text, votes: votesOf(k.post.votes) }] as const)
        .filter(([id, now]) => {
          const was = itemsOfGame(cur).find((x) => x.id === id);
          return was !== undefined && (was.text !== now.text || (was.votes ?? 0) !== now.votes);
        })
    );
    // Not one new post fits: refuse, whatever else the save would change (an
    // upvote or a merge on a saved line frees no room), so the round stays
    // unsaved and New round, End room and the agent still ask before its posts go.
    if (plan.add.length === 0 && plan.left > 0) {
      setProblem(
        tree
          ? `A tree holds ${TOOL_LIST_MAX.productLeaves} leaves. Remove some first.`
          : `A look-back holds ${TOOL_LIST_MAX.productAnswers} answers. Remove some first.`
      );
      return false;
    }
    if (plan.add.length === 0 && plan.drop.length === 0 && fresh.size === 0) {
      // Every post is in the game already, as it stands now (saved before,
      // say): the round is kept, so it counts as saved.
      setProblem(null);
      setNote(`Every post from this round is ${tree ? "on the tree" : "in the answers"} already.`);
      return;
    }
    const dropped = plan.drop.map((l) => l.id);
    const texts = plan.add.map((a) => a.text);
    const votes = new Map(plan.add.map((a) => [lineKey(a.text), a.post.votes] as const));
    const was = cur;
    let added: string[] = [];
    let wrote: { id: string; text: string }[] = [];
    const refused = handle.write((g) => {
      let next = tree
        ? removeLeaves(g, dropped)
        : dropped.reduce((acc, id) => removeAnswer(acc, id), g);
      if (fresh.size > 0) next = withLines(next, fresh);
      if (texts.length === 0) return next;
      const r = tree ? addLeaves(next, texts, { votes }) : addAnswers(next, texts, { votes });
      added = r.added;
      wrote = itemsOfGame(r.game).filter((x) => r.added.includes(x.id));
      if (r.added.length > 0) return r.game;
      // Not one new post went in after all: nothing is written, not even what
      // else changed, so the round stays unsaved.
      return r.refused ?? "No new posts to add from this round.";
    });
    if (refused) {
      setProblem(refused);
      return false;
    }
    kept.current = linesAfterSave(before, plan, "", wrote);
    const ids = added;
    const touched = savedIds(plan, ids).concat(Array.from(fresh.keys()));
    // The posts that didn't fit, and any new one the game turned away all the same.
    const left = plan.left + texts.length - ids.length;
    if (ids.length > 0) {
      handle.log(BUY_FEATURE_ACTIONS.PRODUCT_ITEMS_COLLECTED, {
        kind: game.kind,
        count: ids.length,
      });
    }
    const words = resaveWords(plan, fresh.size);
    setProblem(null);
    setNote(
      [
        words ? `Updated this round's posts: ${words}.` : "",
        left > 0
          ? `${plural(left, "post")} didn't fit: a ${tree ? "tree holds 120 leaves" : "look-back holds 60 answers"}.`
          : "",
      ]
        .filter(Boolean)
        .join(" ") || null
    );
    announce(
      ids.length > 0
        ? `Added ${plural(ids.length, "post")} from the room to ${where}.`
        : `Updated this round's posts in ${where}.`
    );
    return () => {
      handle.write((g) => {
        if (tree) {
          const back = withLines(removeLeaves(g, ids), linesIn(was, fresh));
          // The leaves it took out, back where they were.
          return (was.leaves ?? [])
            .filter((l) => dropped.includes(l.id))
            .sort((a, b) => a.order - b.order)
            .reduce((acc, l) => restoreLeaf(acc, l), back);
        }
        const out = ids.reduce((acc, id) => removeAnswer(acc, id), g);
        return {
          ...out,
          answers: unsaveLines(out.answers ?? [], was.answers ?? [], {
            added: new Set(ids),
            changed: new Set(fresh.keys()),
            dropped: new Set(dropped),
          }),
        };
      });
      const after = handle.read();
      kept.current = linesAfterUndo(kept.current, before, touched, (id) =>
        Boolean(after && itemsOfGame(after).some((x) => x.id === id))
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
