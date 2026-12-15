"use client";

import { create } from "zustand";
import {
  LIVE_SLOTS,
  authorise,
  authoriseReceived,
  changeSession,
  compareSessions,
  defaultSession,
  sessionOwner,
  type SessionChange,
  type WhiteboardSession,
} from "./session";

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
}

const CLOSED: BoardSessionState = {
  boardId: null,
  selfId: null,
  anchorOwnerId: null,
  session: null,
  localSeq: 0,
};

export const useBoardSessionStore = create<BoardSessionState>(() => ({ ...CLOSED }));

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
    useBoardSessionStore.setState({
      selfId,
      anchorOwnerId,
      session: keep ? st.session : start(),
    });
    return;
  }
  useBoardSessionStore.setState({
    boardId,
    selfId,
    anchorOwnerId,
    session: start(),
    localSeq: 0,
  });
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
  useBoardSessionStore.setState({ session: next, localSeq: st.localSeq + 1 });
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
  if (prev && compareSessions(next, prev) <= 0) return "stale";
  if (!authoriseReceived(next, prev, by, st.anchorOwnerId)) return "rejected";
  useBoardSessionStore.setState({ session: next });
  return "taken";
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
  const next: WhiteboardSession = { ...saved };
  for (const slot of LIVE_SLOTS) {
    const live = open?.[slot];
    if (live !== undefined) next[slot] = live;
  }
  useBoardSessionStore.setState({ session: next, localSeq: st.localSeq + 1 });
  return true;
}

/**
 * The owner wins the room back from a record it rejected (`over`): its
 * own again, one epoch past both. Only the owner does; returns whether
 * it did.
 */
export function reassertBoardSession(over: WhiteboardSession): boolean {
  const st = useBoardSessionStore.getState();
  if (!st.boardId || !st.selfId || !owns(st)) return false;
  const mine = st.session ?? defaultSession(st.boardId, st.selfId);
  const next = changeSession(
    { ...mine, epoch: Math.max(mine.epoch, over.epoch) },
    {},
    st.selfId,
    Date.now()
  );
  useBoardSessionStore.setState({ session: next, localSeq: st.localSeq + 1 });
  return true;
}

/** Whether this client owns the open board. */
export function ownsBoardSession(): boolean {
  return owns(useBoardSessionStore.getState());
}
