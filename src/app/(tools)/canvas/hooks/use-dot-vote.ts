"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import {
  chooseStamper,
  countedDots,
  dotVoteTurnout,
  dotsPerSticky,
  newDotVote,
  placedDots,
  rankByVotes,
  stampValue,
  stepDots,
  tallyDots,
  topVoted,
  type DotVote,
  type DotVoteScope,
} from "@/lib/whiteboard/dot-vote";
import {
  currentDotVote,
  dismissDotVoteReveal,
  setDotVoting,
  setMyDots,
  useDotVoteStore,
} from "@/lib/whiteboard/dot-vote-store";
import { privateWritingOn, sessionOwner } from "@/lib/whiteboard/session";
import { changeBoardSession, useBoardSessionStore } from "@/lib/whiteboard/session-store";
import { useBoardPeopleStore } from "../lib/board-people";
import { sayBoardNote } from "../lib/board-note";
import { resolveDotVoteScope, stickiesByFrame } from "../lib/dot-vote-scope";
import type { DotVoteStatusInput } from "../lib/pick-status";
import type { DotVoteKeys } from "../components/objects/sticky-dot-vote";
import { useBoardChromeStore } from "./use-board-chrome-store";

/**
 * A dot vote on the board (Canvas round 2, PR 15) on the canvas: the
 * session's vote (lib/whiteboard/dot-vote) and the room's ballots
 * (dot-vote-store) as each sticky, the status slot and the Dot vote sheet
 * show them, with the board's controls for it.
 *
 * - Its facilitators (the owner, the co-facilitators) start, reveal and
 *   end it: each is a change to the session record, which authorises it.
 * - Editors and commenters place dots, from the dot button on each sticky
 *   the vote covers; a viewer sees the results only. Before the reveal
 *   each person sees their own dots and nobody else's.
 * - The reveal stamps each sticky it covers with its count (`dotVotes`):
 *   on the one client the record names (dot-vote's chooseStamper), once,
 *   a moment after the reveal so ballots on their way land first, as one
 *   change and one undo step. End before the reveal stamps nothing and
 *   leaves earlier stamps as they were; End after it leaves the stamps,
 *   and an End inside that moment stamps them as it ends.
 */

/** How long the stamper waits after the reveal for ballots still on their way, ms. */
export const STAMP_SETTLE_MS = 1_500;
/** Select top and Top → Retro actions take this many (a tie at the cut takes all of it). */
export const DOT_VOTE_TOP = 3;

/** What each sticky a vote covers shows, by id: handed to it as primitives (canvas-world-layer). */
export interface DotVoteView {
  /** This person's dots on each, while they place dots; null while they don't. */
  mine: ReadonlyMap<string, number> | null;
  /** The count each shows: this person's own before the reveal, everyone's after. */
  counts: ReadonlyMap<string, number>;
}

const NO_IDS: ReadonlySet<string> = new Set();
const NO_DOTS = {};

/** Who is in the room, by room id (this person among them). */
function presentRoomIds(): Set<string> {
  const out = new Set<string>();
  useBoardPeopleStore.getState().people.forEach((p) => out.add(p.roomId ?? p.id));
  return out;
}

/**
 * Whether ending a revealed vote keeps each sticky's count: stamped
 * already, or its stamper (`vote.stamper`, dot-vote's chooseStamper) is
 * this client or still here, and stamps as it ends. Not with no stamper
 * (nobody here could edit as it was revealed), or one who has left.
 */
export function dotVoteKeepsCounts(
  vote: DotVote,
  selfId: string | null,
  present: ReadonlySet<string>
): boolean {
  if (vote.stamped) return true;
  if (!vote.stamper) return false;
  return vote.stamper === selfId || present.has(vote.stamper);
}

// ─── The facilitators' controls ──────────────────────────────────────────
// Each is a change to the open record as this client (session-store's
// changeBoardSession): made and sent only if this client runs the board.

/**
 * Starts a dot vote for everyone, over any before it. Refused while
 * private writing is on (PR 16): its notes are hidden until reveal, and
 * a vote on them would count what nobody can read.
 */
export function startBoardDotVote(setup: {
  scope: DotVoteScope;
  budget: number;
  stacking: boolean;
}): boolean {
  const st = useBoardSessionStore.getState();
  if (!st.selfId) return false;
  if (privateWritingOn(st.session)) {
    sayBoardNote("Reveal the private notes first");
    return false;
  }
  return changeBoardSession({ vote: newDotVote(setup, st.selfId) });
}

/**
 * Reveals everyone's dots, naming the one client that stamps the counts
 * (dot-vote's chooseStamper): this one if it can edit (`canEdit`), else
 * the owner if here, else the co-facilitator here, by ballot an editor,
 * with the lowest room id.
 */
export function revealBoardDotVote(canEdit: boolean): boolean {
  const st = useBoardSessionStore.getState();
  const vote = st.session?.vote;
  if (!vote || vote.revealed || !st.selfId) return false;
  const editors = new Set<string>();
  useDotVoteStore.getState().ballots.forEach((b, by) => {
    if (b.edits) editors.add(by);
  });
  const present = presentRoomIds();
  present.add(st.selfId);
  const stamper = chooseStamper({
    revealer: st.selfId,
    revealerEdits: canEdit,
    owner: sessionOwner(st.session, st.anchorOwnerId),
    present,
    facilitators: st.session?.facilitators ?? [],
    editors,
  });
  const revealed: DotVote = { ...vote, revealed: true };
  if (stamper) revealed.stamper = stamper;
  return changeBoardSession({ vote: revealed });
}

/**
 * Ends the vote for everyone: its ballots go. Before the reveal nothing
 * is stamped; after it, the stamped counts stay on the stickies (a stamp
 * still to come is made as the vote ends, useDotVote).
 */
export function endBoardDotVote(): boolean {
  if (!useBoardSessionStore.getState().session?.vote) return false;
  return changeBoardSession({ vote: undefined });
}

/**
 * Opens the Dot vote sheet (a facilitator's): the setup for a new vote,
 * or the controls of the one running. A new one is refused while private
 * writing is on, as startBoardDotVote says.
 */
export function openDotVoteSheet(): void {
  const session = useBoardSessionStore.getState().session;
  if (!session?.vote && privateWritingOn(session)) {
    sayBoardNote("Reveal the private notes first");
    return;
  }
  useBoardChromeStore.getState().openSheet("dotVote");
}

/** `ids` (stickies) in the board's reading order: top to bottom, then left to right. */
function readingOrder(
  ids: Iterable<string>,
  byId: ReadonlyMap<string, WhiteboardObject>
): string[] {
  return Array.from(ids)
    .map((id) => byId.get(id))
    .filter((o): o is WhiteboardObject => !!o)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((o) => o.id);
}

/**
 * The open board's dot vote, for WhiteboardCanvas: what its stickies show
 * (`view`, `keys`), its status slot's line, the stamp on reveal, and the
 * results' actions. `selfId`: this client's room id. `canVote`: an editor
 * or a commenter. `canEdit`: an editor (the stamp is an edit).
 */
export function useDotVote(params: {
  boardId: string;
  selfId: string;
  objects: readonly WhiteboardObject[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  canVote: boolean;
  canEdit: boolean;
  facilitating: boolean;
  upsertMany: (objs: WhiteboardObject[]) => void;
  pushSnapshot: () => unknown;
  setSelection: (ids: string[]) => void;
  /** Sort by votes: each lot tidied most votes first (useAlignDistribute's). */
  sortByVotes: (lots: readonly (readonly string[])[], votes: ReadonlyMap<string, number>) => void;
  /** Send to… preset to Retro action, for the top voted (the owner's board only). */
  sendToRetro?: (ids: readonly string[]) => void;
}) {
  const { boardId, selfId, objects, objectsById, canVote, canEdit, facilitating } = params;
  const vote = useBoardSessionStore((s) =>
    s.boardId === boardId ? (s.session?.vote ?? null) : null
  );
  // What this draws is read narrowly, so a peer's ballot redraws the board
  // (all of WhiteboardCanvas) only where it changes what shows: this
  // person's own dots; everyone's once revealed; before that, only a
  // facilitator's count of who voted, read as numbers.
  const myDots = useDotVoteStore((s) => s.ballots.get(selfId)?.dots ?? NO_DOTS);
  const shownBallots = useDotVoteStore((s) => (vote?.revealed ? s.ballots : null));
  const voting = useDotVoteStore((s) => s.voteId !== null && s.voting);
  const dismissed = useDotVoteStore((s) => vote !== null && s.dismissed === vote.id);
  const people = useBoardPeopleStore((s) => (facilitating ? s.people : null));

  // The stickies it covers now: worked out again as the board changes, so
  // one put into a frame it covers joins it.
  const scope = useMemo(
    () => (vote ? resolveDotVoteScope(vote.scope, objects, selfId, objectsById) : NO_IDS),
    [vote, objects, objectsById, selfId]
  );
  // Everyone's counts: once revealed.
  const tally = useMemo(
    () => (vote && shownBallots ? tallyDots(shownBallots, vote, scope) : null),
    [vote, shownBallots, scope]
  );
  // Who has voted, of those who can: a facilitator's, before the reveal.
  const present = useMemo(() => {
    if (!people) return null;
    const out = new Set<string>([selfId]);
    people.forEach((p) => out.add(p.roomId ?? p.id));
    return out;
  }, [people, selfId]);
  const turnout = useDotVoteStore((s) => {
    if (!vote || vote.revealed || !present) return "0/0";
    const t = dotVoteTurnout(s.ballots, vote, scope, { present, self: canVote ? selfId : null });
    return `${t.voted}/${t.of}`;
  });
  const mine = useMemo(
    () => (vote ? countedDots(myDots, vote, scope) : new Map<string, number>()),
    [vote, myDots, scope]
  );
  const left = vote ? Math.max(0, vote.budget - placedDots(mine)) : 0;
  const placing = !!vote && !vote.revealed && canVote && voting;

  const view = useMemo<DotVoteView | null>(() => {
    if (!vote) return null;
    const counts = new Map<string, number>();
    scope.forEach((id) => {
      counts.set(id, vote.revealed ? (tally?.totals.get(id) ?? 0) : (mine.get(id) ?? 0));
    });
    if (!placing) return { mine: null, counts };
    const placed = new Map<string, number>();
    scope.forEach((id) => placed.set(id, mine.get(id) ?? 0));
    return { mine: placed, counts };
  }, [vote, scope, tally, mine, placing]);

  // The latest of everything, for the callbacks below, which keep their
  // identity so no sticky draws again for them.
  const latest = useRef({ ...params, vote, scope, tally });
  useLayoutEffect(() => {
    latest.current = { ...params, vote, scope, tally };
  });

  /** One more of this person's dots on `id` (`delta` 1), or one fewer (-1). */
  const cast = useCallback((id: string, delta: 1 | -1) => {
    const now = latest.current;
    const v = now.vote;
    if (!v || v.revealed || !now.canVote) return;
    const dots = useDotVoteStore.getState().ballots.get(now.selfId)?.dots ?? NO_DOTS;
    const next = stepDots(dots, id, delta, v, now.scope);
    if (!next) {
      if (delta > 0) {
        const counted = countedDots(dots, v, now.scope);
        sayBoardNote(
          placedDots(counted) >= v.budget
            ? "No dots left: take one off to move it"
            : "One dot per sticky in this vote"
        );
      }
      return;
    }
    setMyDots(now.selfId, next);
  }, []);
  const per = vote ? dotsPerSticky(vote) : 0;
  const keys = useMemo<DotVoteKeys | null>(
    () => (placing ? { left, per, cast } : null),
    [placing, left, per, cast]
  );

  // The stamp, on the one client the record names: once per vote (the
  // record says so after, so a reload of this client never stamps again),
  // a moment after the reveal, from the ballots as they are then. A vote
  // ended (or replaced) on this board before then, from here or by another
  // facilitator, is stamped as it ends, from the ballots as they last
  // were: End keeps the counts the reveal showed.
  const stampedHere = useRef(new Set<string>());
  const stampDue = !!vote && vote.revealed && !vote.stamped && vote.stamper === selfId && canEdit;
  useEffect(() => {
    if (!stampDue || !vote || stampedHere.current.has(vote.id)) return;
    const due = vote;
    // The vote's end clears the store's ballots before this hears of it.
    let ballots = useDotVoteStore.getState().ballots;
    const off = useDotVoteStore.subscribe((st) => {
      if (st.voteId === due.id) ballots = st.ballots;
    });
    const stamp = (v: DotVote, record: boolean) => {
      if (stampedHere.current.has(v.id)) return;
      stampedHere.current.add(v.id);
      const now = latest.current;
      const byId = now.objectsById;
      const covered = resolveDotVoteScope(v.scope, now.objects, now.selfId, byId);
      const { totals } = tallyDots(ballots, v, covered);
      const at = new Date().toISOString();
      const updates: WhiteboardObject[] = [];
      covered.forEach((id) => {
        const o = byId.get(id);
        if (o?.type !== "sticky") return;
        const want = stampValue(totals.get(id) ?? 0);
        if (o.dotVotes === want) return;
        const stamped: WhiteboardSticky = { ...o, version: o.version + 1, updatedAt: at };
        // 0 drops the key: the sticky shows no count.
        if (want === undefined) delete stamped.dotVotes;
        else stamped.dotVotes = want;
        updates.push(stamped);
      });
      // Said in the record first: a stamp is never written twice. A vote
      // that has ended has no record to say it in, and nobody else stamps.
      if (record) changeBoardSession({ vote: { ...v, stamped: true } });
      if (updates.length === 0) return;
      now.pushSnapshot();
      now.upsertMany(updates);
    };
    const handle = setTimeout(() => {
      const v = currentDotVote();
      if (!v || v.id !== due.id || !v.revealed || v.stamped) return;
      if (v.stamper !== latest.current.selfId) return;
      stamp(v, true);
    }, STAMP_SETTLE_MS);
    return () => {
      clearTimeout(handle);
      off();
      // Not as this client leaves the board, or the board goes: the vote
      // runs on there.
      const st = useBoardSessionStore.getState();
      if (st.boardId === boardId && st.session?.vote?.id !== due.id) stamp(due, false);
    };
  }, [stampDue, vote, boardId]);

  // The status slot's line: who has voted, of those who can (a facilitator's).
  const status = useMemo<DotVoteStatusInput | null>(() => {
    if (!vote) return null;
    const [voted, voters] = turnout.split("/").map(Number);
    return {
      facilitator: facilitating,
      canVote,
      voting: placing,
      left,
      voted,
      voters,
      revealed: vote.revealed,
      dismissed,
    };
  }, [vote, turnout, facilitating, canVote, placing, left, dismissed]);

  /** The slot's button: Done or Vote for a voter, Reveal then Results for a facilitator, OK. */
  const onStatusAction = useCallback(() => {
    const now = latest.current;
    const v = now.vote;
    if (!v) return;
    if (v.revealed) {
      if (now.facilitating) useBoardChromeStore.getState().openSheet("dotVote");
      else dismissDotVoteReveal();
      return;
    }
    if (now.facilitating) {
      revealBoardDotVote(now.canEdit);
      return;
    }
    setDotVoting(!useDotVoteStore.getState().voting);
  }, []);

  /** The stickies it covers with a vote, most first, a tie in reading order. */
  const ranked = useCallback(() => {
    const now = latest.current;
    if (!now.vote || !now.tally) return { ids: [] as string[], totals: new Map<string, number>() };
    const ids = rankByVotes(readingOrder(now.scope, now.objectsById), now.tally.totals);
    return { ids, totals: now.tally.totals };
  }, []);

  /** Sort by votes: each frame's stickies, and the loose ones, tidied most votes first. */
  const sortByVotes = useCallback(() => {
    const now = latest.current;
    if (!now.vote?.revealed || !now.tally) return;
    if (now.tally.voters.size === 0) {
      sayBoardNote("No votes yet: nothing to sort");
      return;
    }
    now.sortByVotes(stickiesByFrame(now.scope, now.objects, now.objectsById), now.tally.totals);
  }, []);

  /**
   * The top voted (DOT_VOTE_TOP), or null with none: a tie at the cut
   * takes all of it, and a sticky with no votes is never one. Says so
   * where that isn't three.
   */
  const topIds = useCallback((): string[] | null => {
    const { ids, totals } = ranked();
    const top = topVoted(ids, totals, DOT_VOTE_TOP);
    if (top.length === 0) {
      sayBoardNote("No votes yet: nothing to pick");
      return null;
    }
    if (top.length > DOT_VOTE_TOP) sayBoardNote(`${top.length} picked: a tie for third`);
    else if (top.length < DOT_VOTE_TOP) {
      sayBoardNote(
        top.length === 1 ? "Only 1 sticky has votes" : `Only ${top.length} stickies have votes`
      );
    }
    return top;
  }, [ranked]);

  const selectTop = useCallback(() => {
    const top = topIds();
    if (top) latest.current.setSelection(top);
  }, [topIds]);

  const sendTopToRetro = useCallback(() => {
    const send = latest.current.sendToRetro;
    const top = send ? topIds() : null;
    if (send && top) send(top);
  }, [topIds]);

  return {
    vote,
    view,
    keys,
    status,
    placing,
    onStatusAction,
    sortByVotes,
    selectTop,
    sendTopToRetro: params.sendToRetro ? sendTopToRetro : undefined,
  };
}
