/**
 * The open board's dot vote ballots (Canvas round 2, PR 15), in memory:
 * everyone's dots in the vote the board session runs now (its `vote`
 * slot, lib/whiteboard/session-store), this person's among them, and
 * whether this person is placing dots.
 *
 * It follows the session's vote by itself: a new vote starts with no
 * ballots and everyone placing dots; the reveal ends that for everyone;
 * the vote's end clears it all. A ballot for any other vote (one not seen
 * yet, or ended) is dropped, and of each sender's ballots the highest
 * `seq` is kept. The room (use-canvas-room) sends this person's ballot
 * and takes everyone else's; the board (hooks/use-dot-vote) counts them.
 *
 * This person's own ballot is kept for the tab (sessionStorage, by board
 * and person): a reload in the same tab (a phone's browser reloads a
 * tab left in the background) picks it up again for the same vote, as the
 * room still holds it, so the two agree on this person's dots, and the
 * stamp (made from this client's ballots, maybe) counts them. Nothing
 * else is saved.
 */

import { create } from "zustand";
import {
  BALLOT_VERSION,
  readBallotMessage,
  type BallotMessage,
  type DotVote,
  type Dots,
} from "./dot-vote";
import { useBoardSessionStore } from "./session-store";

/** A sender's ballot as kept. */
export interface Ballot {
  seq: number;
  dots: Dots;
  /** Its sender can edit the board (BallotMessage's `edits`). */
  edits: boolean;
  /** Its sender said Done (BallotMessage's `done`). */
  done: boolean;
}

export interface DotVoteState {
  /** The vote the ballots are for, or null with none running. */
  voteId: string | null;
  /** Everyone's ballots, by room id: this person's too, under their own. */
  ballots: ReadonlyMap<string, Ballot>;
  /** This person's ballot's last seq (0: not changed yet). */
  mySeq: number;
  /** This person is placing dots: from the vote's start until Done or the reveal (their ballot says Done). */
  voting: boolean;
  /** The reveal's line put away here (the status slot's OK), by vote id. */
  dismissed: string | null;
}

const NONE: DotVoteState = {
  voteId: null,
  ballots: new Map(),
  mySeq: 0,
  voting: false,
  dismissed: null,
};

export const useDotVoteStore = create<DotVoteState>(() => ({ ...NONE }));

/** Where this person's ballot is kept for the tab, by board and person. */
const SAVED_BALLOT_PREFIX = "agile-toolkit:canvas-ballot:";

function savedBallotKey(): string | null {
  const { boardId, selfId } = useBoardSessionStore.getState();
  return boardId && selfId ? `${SAVED_BALLOT_PREFIX}${boardId}:${selfId}` : null;
}

/** Keeps this person's ballot (`me`'s) in `voteId` for the tab. */
function saveMyBallot(voteId: string, me: string, ballot: Ballot): void {
  const key = savedBallotKey();
  if (!key) return;
  const msg: BallotMessage = {
    v: BALLOT_VERSION,
    voteId,
    by: me,
    seq: ballot.seq,
    dots: ballot.dots,
    ...(ballot.done ? { done: true } : {}),
  };
  try {
    sessionStorage.setItem(key, JSON.stringify(msg));
  } catch {
    // Storage off or full: a reload starts this ballot afresh.
  }
}

/** This person's ballot in `voteId` as the tab kept it, read as a peer's would be, or null. */
function savedMyBallot(voteId: string): BallotMessage | null {
  const key = savedBallotKey();
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    const msg = raw ? readBallotMessage(JSON.parse(raw)) : null;
    const me = useBoardSessionStore.getState().selfId;
    return msg && msg.voteId === voteId && msg.by === me ? msg : null;
  } catch {
    return null;
  }
}

/** The vote running on the open board, or null. */
export function currentDotVote(): DotVote | null {
  return useBoardSessionStore.getState().session?.vote ?? null;
}

/** Follows the session's vote: a new one starts afresh, the reveal ends voting, none clears. */
function follow(vote: DotVote | null): void {
  const st = useDotVoteStore.getState();
  if (!vote) {
    if (st.voteId !== null) useDotVoteStore.setState({ ...NONE, ballots: new Map() });
    return;
  }
  if (vote.id !== st.voteId) {
    // This person's own dots in it, from before a reload of the tab.
    const mine = savedMyBallot(vote.id);
    const ballots = new Map<string, Ballot>();
    if (mine) {
      ballots.set(mine.by, { seq: mine.seq, dots: mine.dots, edits: false, done: !!mine.done });
    }
    useDotVoteStore.setState({
      voteId: vote.id,
      ballots,
      mySeq: mine?.seq ?? 0,
      voting: !vote.revealed && !mine?.done,
      dismissed: null,
    });
    return;
  }
  if (vote.revealed && st.voting) useDotVoteStore.setState({ voting: false });
}

follow(currentDotVote());
useBoardSessionStore.subscribe((st, prev) => {
  if (st.session?.vote === prev.session?.vote && st.boardId === prev.boardId) return;
  follow(st.boardId ? (st.session?.vote ?? null) : null);
});

/**
 * Takes `msg`, a peer's ballot: kept if it is for the vote running and
 * its seq beats the one kept from its sender. Returns whether it was.
 */
export function receiveBallot(msg: BallotMessage): boolean {
  const st = useDotVoteStore.getState();
  const vote = currentDotVote();
  if (!vote || vote.id !== msg.voteId || st.voteId !== msg.voteId) return false;
  const was = st.ballots.get(msg.by);
  if (was && was.seq >= msg.seq) return false;
  const ballots = new Map(st.ballots);
  ballots.set(msg.by, {
    seq: msg.seq,
    dots: msg.dots,
    edits: msg.edits === true,
    done: msg.done === true,
  });
  useDotVoteStore.setState({ ballots });
  return true;
}

/**
 * Sets this person's dots (`me`: their room id) in the vote running, one
 * seq on: never under the clock, so a reload's ballot beats what it sent
 * before. Returns whether it was set.
 */
export function setMyDots(me: string, dots: Dots, now: number = Date.now()): boolean {
  const st = useDotVoteStore.getState();
  const vote = currentDotVote();
  if (!vote || vote.revealed || vote.id !== st.voteId) return false;
  const seq = Math.max(st.mySeq + 1, Math.floor(now));
  const ballots = new Map(st.ballots);
  const mine: Ballot = { seq, dots, edits: ballots.get(me)?.edits ?? false, done: !st.voting };
  ballots.set(me, mine);
  useDotVoteStore.setState({ ballots, mySeq: seq });
  saveMyBallot(vote.id, me, mine);
  return true;
}

/**
 * This person's ballot (`me`: their room id) one seq on as it is, an empty
 * one before any dot, so the room sends it now: as a vote is first seen
 * here, a facilitator's "N of M voted" counts this voter at once rather
 * than at their next heartbeat. Only while the vote runs unrevealed.
 * Returns whether it moved on.
 *
 * One seq on and no more, never up to the clock as a change of dots
 * goes: it changes nothing, so it must never beat one. The same room id
 * votes in another tab or on another of the owner's devices too, and the
 * room drops its own id's ballots, so a second tab seeing the vote first
 * holds an empty ballot (seq 1) while peers hold the first tab's dots,
 * at a clock's seq: theirs stays. With none held, a peer takes it.
 */
export function bumpMyBallot(me: string): boolean {
  const st = useDotVoteStore.getState();
  const vote = currentDotVote();
  if (!vote || vote.revealed || vote.id !== st.voteId) return false;
  const seq = st.mySeq + 1;
  const ballots = new Map(st.ballots);
  const was = ballots.get(me);
  const mine: Ballot = {
    seq,
    dots: was?.dots ?? {},
    edits: was?.edits ?? false,
    done: was?.done ?? !st.voting,
  };
  ballots.set(me, mine);
  useDotVoteStore.setState({ ballots, mySeq: seq });
  saveMyBallot(vote.id, me, mine);
  return true;
}

/** This person's ballot as it goes on the wire, or null with no vote running. */
export function myBallot(me: string, edits: boolean): Omit<BallotMessage, "v"> | null {
  const st = useDotVoteStore.getState();
  const vote = currentDotVote();
  if (!vote || vote.id !== st.voteId) return null;
  const mine = st.ballots.get(me);
  return {
    voteId: vote.id,
    by: me,
    seq: mine?.seq ?? st.mySeq,
    dots: mine?.dots ?? {},
    ...(edits ? { edits: true } : {}),
    ...(mine?.done ? { done: true } : {}),
  };
}

/**
 * Starts or ends this person's placing of dots (Done, Vote). While the
 * vote runs their ballot says so, one seq on, so the room sends it: a
 * facilitator counts who has said Done (dotVoteTurnout).
 */
export function setDotVoting(on: boolean, now: number = Date.now()): void {
  const vote = currentDotVote();
  if (on && (!vote || vote.revealed)) return;
  const st = useDotVoteStore.getState();
  const me = useBoardSessionStore.getState().selfId;
  if (!vote || vote.revealed || vote.id !== st.voteId || !me) {
    useDotVoteStore.setState({ voting: on });
    return;
  }
  const seq = Math.max(st.mySeq + 1, Math.floor(now));
  const ballots = new Map(st.ballots);
  const was = ballots.get(me);
  const mine: Ballot = { seq, dots: was?.dots ?? {}, edits: was?.edits ?? false, done: !on };
  ballots.set(me, mine);
  useDotVoteStore.setState({ voting: on, ballots, mySeq: seq });
  saveMyBallot(vote.id, me, mine);
}

/** Puts the reveal's line away here, for this vote. */
export function dismissDotVoteReveal(): void {
  const vote = currentDotVote();
  if (vote) useDotVoteStore.setState({ dismissed: vote.id });
}

/** Whether this person is placing dots now (a phone's selection bar steps aside). */
export function useDotVoting(): boolean {
  return useDotVoteStore((s) => s.voteId !== null && s.voting);
}

/** For tests: no vote, no ballots, none kept for the tab. */
export function resetDotVoteStoreForTest(): void {
  useDotVoteStore.setState({ ...NONE, ballots: new Map() });
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(SAVED_BALLOT_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // No storage: nothing kept.
  }
}
