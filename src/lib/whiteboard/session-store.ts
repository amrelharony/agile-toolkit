"use client";

import { create } from "zustand";
import {
  authorise,
  authoriseReceived,
  changeSession,
  compareSessions,
  defaultSession,
  LIVE_SLOTS,
  sessionOwner,
  withLiveSlots,
  type SessionChange,
  type WhiteboardSession,
} from "./session";
import { anchorTimer, refineAnchor, sessionForWire, type TimerAnchor } from "./session-timer";

/**
 * The open board's session record (lib/whiteboard/session), as this client
 * holds it: one board is open at a time. The board (WhiteboardCanvas,
 * through the canvas's useBoardSessionHost) opens it with who this client
 * is and who owns the board; the canvas room (use-canvas-room) brings in
 * the room's records and sends this client's changes, each change one
 * `localSeq` on.
 */
export interface BoardSessionState {
  boardId: string | null;
  /** This client's room id. */
  selfId: string | null;
  /** The board's owner where this client knows it (its own board, an invite's): null to trust the first record. */
  anchorOwnerId: string | null;
  /** The record, or null before any (a guest before the room's first). */
  session: WhiteboardSession | null;
  /** One more for each change made here: the room sends the record on each. */
  localSeq: number;
  /**
   * The session timer's run on this client's clock (session-timer's
   * anchorTimer): anchored as each change to it arrives or is made here,
   * never from the sender's clock. Null with no timer.
   */
  timerAnchor: TimerAnchor | null;
}

const CLOSED: BoardSessionState = {
  boardId: null,
  selfId: null,
  anchorOwnerId: null,
  session: null,
  localSeq: 0,
  timerAnchor: null,
};

export const useBoardSessionStore = create<BoardSessionState>(() => ({ ...CLOSED }));

/**
 * Puts `session` in as the open record, its timer anchored now: the one
 * way the record changes here, so the anchor always goes with it.
 */
function setSession(
  session: WhiteboardSession | null,
  extra: Partial<Omit<BoardSessionState, "session" | "timerAnchor">> = {}
): void {
  const prev = useBoardSessionStore.getState().timerAnchor;
  useBoardSessionStore.setState({
    ...extra,
    session,
    timerAnchor: anchorTimer(session?.timer, prev, Date.now()),
  });
}

/** Whether `selfId` owns the board: the anchor's id, or with none known, nobody else's. */
function owns(st: Pick<BoardSessionState, "selfId" | "anchorOwnerId" | "session">): boolean {
  if (!st.selfId) return false;
  const owner = sessionOwner(st.session, st.anchorOwnerId);
  return owner === st.selfId;
}

/**
 * Opens `boardId`'s session for `selfId`. On the owner's board the record
 * starts as `restored` (what the board saved) or a new one; on anyone
 * else's it waits for the room's. The same board again (an id resolving,
 * a sign-in) keeps the record if its owner still is the anchor.
 */
export function openBoardSession(opts: {
  boardId: string;
  selfId: string;
  anchorOwnerId: string | null;
  restored?: WhiteboardSession | null;
}): void {
  const { boardId, selfId, anchorOwnerId } = opts;
  const st = useBoardSessionStore.getState();
  const mine = anchorOwnerId !== null && anchorOwnerId === selfId;
  const start = () =>
    mine
      ? opts.restored?.ownerId === selfId
        ? opts.restored
        : defaultSession(boardId, selfId)
      : null;
  if (st.boardId === boardId) {
    if (st.selfId === selfId && st.anchorOwnerId === anchorOwnerId) return;
    const keep = st.session && (anchorOwnerId === null || st.session.ownerId === anchorOwnerId);
    setSession(keep ? st.session : start(), { selfId, anchorOwnerId });
    return;
  }
  setSession(start(), { boardId, selfId, anchorOwnerId, localSeq: 0 });
}

/** Closes `boardId`'s session (the board went), if it is the open one. */
export function closeBoardSession(boardId: string): void {
  if (useBoardSessionStore.getState().boardId === boardId) {
    useBoardSessionStore.setState({ ...CLOSED });
  }
}

/**
 * Makes `change` to the open record as this client: kept, and sent by the
 * room, only if this client may make it (session's authorise: the owner
 * anything, a co-facilitator the live slots). With no record yet, only
 * the board's known owner starts one. Returns whether it was made.
 */
export function changeBoardSession(
  change: SessionChange | ((s: WhiteboardSession) => SessionChange)
): boolean {
  const st = useBoardSessionStore.getState();
  if (!st.boardId || !st.selfId) return false;
  const base =
    st.session ?? (st.anchorOwnerId === st.selfId ? defaultSession(st.boardId, st.selfId) : null);
  if (!base) return false;
  const next = changeSession(
    base,
    typeof change === "function" ? change(base) : change,
    st.selfId,
    Date.now()
  );
  if (!authorise(next, base, st.selfId, st.anchorOwnerId)) return false;
  setSession(next, { localSeq: st.localSeq + 1 });
  return true;
}

/** What became of a record from the room. */
export type SessionReceipt = "taken" | "stale" | "rejected";

/**
 * A record from the room, sent by `by`: taken if it beats this client's
 * and `by`, or the one who made it where `by` only hands it on, may make
 * it (session's authoriseReceived); else stale (an older one, or the
 * same), or rejected (the room re-sends the owner's own over it).
 */
export function receiveBoardSession(next: WhiteboardSession, by: string): SessionReceipt {
  const st = useBoardSessionStore.getState();
  if (st.boardId !== next.boardId) return "stale";
  const prev = st.session;
  if (prev && compareSessions(next, prev) <= 0) {
    // The same change again, as a heartbeat or a join's answer hands it
    // on, its timer's time left as its sender has it now: the timer's
    // end may come nearer (session-timer's refineAnchor), nothing else.
    if (st.timerAnchor && sameChange(next, prev)) {
      const refined = refineAnchor(st.timerAnchor, next.timer, Date.now());
      if (refined !== st.timerAnchor) useBoardSessionStore.setState({ timerAnchor: refined });
    }
    return "stale";
  }
  if (!authoriseReceived(next, prev, by, st.anchorOwnerId)) return "rejected";
  setSession(next);
  return "taken";
}

/** Whether two records come from the same change: its epoch, maker and time. */
function sameChange(a: WhiteboardSession, b: WhiteboardSession): boolean {
  return a.epoch === b.epoch && a.updatedBy === b.updatedBy && a.updatedAt === b.updatedAt;
}

/**
 * The owner's saved record (session's restoreSession) as the board's copy
 * changes under the open one: the owner's change on another device,
 * pulled from the cloud after this one opened the board. Taken if it is
 * newer (a higher epoch: a restored record's time is 0), the live run
 * kept as it is, and sent at once; else the open record stands, and the
 * next change saves over the older copy. Only on the owner's own board.
 */
export function adoptSavedSession(saved: WhiteboardSession): boolean {
  const st = useBoardSessionStore.getState();
  if (st.boardId !== saved.boardId || !st.selfId || !owns(st)) return false;
  if (saved.ownerId !== st.selfId) return false;
  const open = st.session;
  if (open && compareSessions(saved, open) <= 0) return false;
  setSession(withLiveSlots(saved, open), { localSeq: st.localSeq + 1 });
  return true;
}

/**
 * The owner wins the room back from a record it rejected (`over`, sent by
 * `by`): its own again, one epoch past both. Only the owner does; returns
 * whether it did.
 *
 * What it rejects is the record's owner part (the co-facilitators, the
 * settings), but its live run may still be a co-facilitator's to make: a
 * timer started on an owner's part this copy doesn't hold yet (the
 * owner's change on another device), handed on by a guest. Where the
 * record's maker, or whoever handed it on, may make that run over this
 * copy (authoriseReceived, on the record with this copy's owner part),
 * the run is kept, so winning the room back never undoes it for everyone.
 */
export function reassertBoardSession(
  over: WhiteboardSession,
  by: string = over.updatedBy
): boolean {
  const st = useBoardSessionStore.getState();
  if (!st.boardId || !st.selfId || !owns(st)) return false;
  const mine = st.session ?? defaultSession(st.boardId, st.selfId);
  const runOnly: WhiteboardSession = {
    ...over,
    facilitators: mine.facilitators,
    settings: mine.settings,
  };
  const keepsRun =
    over.boardId === mine.boardId &&
    over.ownerId === mine.ownerId &&
    authoriseReceived(runOnly, mine, by, st.anchorOwnerId);
  const run = keepsRun
    ? (Object.fromEntries(LIVE_SLOTS.map((slot) => [slot, over[slot]])) as SessionChange)
    : {};
  const next = changeSession(
    { ...mine, epoch: Math.max(mine.epoch, over.epoch) },
    run,
    st.selfId,
    Date.now()
  );
  setSession(next, { localSeq: st.localSeq + 1 });
  return true;
}

/** Whether this client owns the open board. */
export function ownsBoardSession(): boolean {
  return owns(useBoardSessionStore.getState());
}

/**
 * The open record as the room sends it now (null with none): a running
 * timer's time left as this client has it (session-timer's
 * sessionForWire), so whoever takes it anchors where this client is.
 */
export function boardSessionForWire(now: number = Date.now()): WhiteboardSession | null {
  const st = useBoardSessionStore.getState();
  return st.session ? sessionForWire(st.session, st.timerAnchor, now) : null;
}
