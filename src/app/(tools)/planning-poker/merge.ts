/**
 * Pure merge primitives for Planning Poker realtime sync.
 *
 * Extracted from the hook so they can be unit-tested without pulling in
 * React, useRoom, or jsdom-only contexts. The hook in `use-poker-session.ts`
 * is a thin wrapper that wires presence + broadcasts to these functions.
 */

import type { Session, Participant } from "./types";

export const REDACTED_VOTE = "•";

export interface PresenceLike {
  id: string;
  joinedAt: string;
  name: string;
}

export function clampVote(vote: string | null, scale: Set<string>): string | null {
  if (vote === null) return null;
  if (vote === REDACTED_VOTE) return REDACTED_VOTE;
  if (scale.has(vote)) return vote;
  return null;
}

export function preserveHostOnlyFields(prev: Session, next: Session): Session {
  return {
    ...next,
    stories: prev.stories,
    revealed: prev.revealed,
    currentStoryIdx: prev.currentStoryIdx,
    hostId: prev.hostId,
    host: prev.host,
    scale: prev.scale,
    scaleType: prev.scaleType,
    sessionName: prev.sessionName,
    roomCode: prev.roomCode,
  };
}

export function clampCurrentStoryIdx(s: Session): Session {
  if (s.stories.length === 0) {
    return s.currentStoryIdx === 0 ? s : { ...s, currentStoryIdx: 0 };
  }
  if (s.currentStoryIdx < 0 || s.currentStoryIdx >= s.stories.length) {
    return { ...s, currentStoryIdx: 0 };
  }
  return s;
}

/** A card this client knows: not an empty seat, nor the dot that stands for someone else's. */
function isRealVote(vote: string | null | undefined): vote is string {
  return vote !== null && vote !== undefined && vote !== REDACTED_VOTE;
}

/**
 * Whether two copies are on the same round: the same current story, with the
 * same number of finished rounds. `revealed` isn't part of it: a card that
 * arrives just after Reveal still counts.
 */
export function sameRound(a: Session, b: Session): boolean {
  const sa = a.stories[a.currentStoryIdx];
  const sb = b.stories[b.currentStoryIdx];
  return sa?.id === sb?.id && (sa?.rounds?.length ?? 0) === (sb?.rounds?.length ?? 0);
}

/**
 * Whether the host's copy lacks the card this client holds (`merged` is that
 * copy as merged here): the host sent it before the vote arrived, or no longer
 * knows it. The client then sends its own row again.
 */
export function hostMissesOwnVote(fromHost: Session, merged: Session, ownId: string): boolean {
  const vote = (s: Session) => s.participants.find((p) => p.id === ownId)?.vote ?? null;
  if (!isRealVote(vote(merged))) return false;
  const theirs = vote(fromHost);
  return theirs === null || (fromHost.revealed && theirs === REDACTED_VOTE);
}

/**
 * Pre-reveal vote-leak defence (H7).
 *
 * Map every participant's non-null vote to `REDACTED_VOTE` in the
 * broadcast payload, EXCEPT the sender's own row — the sender's vote
 * has to traverse the wire for the host to learn it. Other peers' votes
 * carried by the snapshot (notably in the host's heartbeat) are
 * redacted, so the 5 s repeating heartbeat doesn't leak everyone.
 */
export function redactVotesForBroadcast(s: Session, senderId: string): Session {
  if (s.revealed) return s;
  if (!s.participants.some((p) => p.id !== senderId && p.vote !== null && p.vote !== REDACTED_VOTE))
    return s;
  return {
    ...s,
    participants: s.participants.map((p) =>
      p.id === senderId || p.vote === null ? p : { ...p, vote: REDACTED_VOTE }
    ),
  };
}

/**
 * The session as someone who just became host starts from it: the dots that
 * stood for the others' cards are no votes it could reveal, so those seats are
 * empty until their owners send their cards again (`hostMissesOwnVote`).
 */
export function withoutUnknownVotes(s: Session): Session {
  if (!s.participants.some((p) => p.vote === REDACTED_VOTE)) return s;
  return {
    ...s,
    participants: s.participants.map((p) => (p.vote === REDACTED_VOTE ? { ...p, vote: null } : p)),
  };
}

export interface MergeInputs {
  prev: Session | null;
  next: Session;
  envBy: string | null;
  trustedHostId: string | null;
  presentMemberIds: Set<string>;
  receiverId: string;
  /** Used during host migration: the locally-elected new host id (only
   *  set when the original host has been absent for >10s). The merge
   *  will accept hostId changes from this peer. */
  electedHostId?: string | null;
  /**
   * Visitor rooms: whether the sender may change anything at all. False
   * for a member the host removed (its blocklist) or one past the member
   * cap, so their rows are ignored even while they stay connected. Owner
   * and guest rooms leave it unset: every present sender is admitted.
   */
  admit?: (id: string) => boolean;
}

/**
 * Pure merge for incoming `poker:state` payloads.
 *
 * Trust model:
 *   - With no `prev`, only the snapshot whose `by` matches its own claimed
 *     `hostId` AND is present in members can bootstrap local state.
 *   - With `prev`, only the trusted hostId (= `trustedHostId`, or the
 *     elected migration target) can mutate host-only fields. Other peers
 *     are bounded to their own participant row.
 *   - Votes outside the locally-known scale are dropped to null.
 *   - The redacted sentinel `"•"` is preserved (pre-reveal heartbeats).
 *     The receiver's own row keeps its locally-known real vote when the
 *     incoming says `"•"` — heartbeat redactions never wipe own vote UI.
 *     In the same round it also keeps it when the host has none for it yet
 *     (the two crossed on the way), or lost its row to a short drop.
 *   - A peer's vote counts only for the round this client is on: a card for
 *     a story the host has just left changes nothing.
 *   - With `admit`, a sender it refuses changes nothing (`prev` comes back
 *     unchanged), whatever role it claims.
 */
export function mergePokerState(inp: MergeInputs): Session | null {
  const { prev, next, envBy, trustedHostId, presentMemberIds, receiverId, electedHostId, admit } =
    inp;

  if (admit && (typeof envBy !== "string" || !admit(envBy))) return prev;

  if (!prev) {
    if (typeof envBy !== "string" || envBy.length === 0) return null;
    if (envBy !== next.hostId) return null;
    if (!presentMemberIds.has(envBy)) return null;
    const scaleSet = new Set(next.scale);
    return clampCurrentStoryIdx({
      ...next,
      participants: next.participants.map((p) => ({ ...p, vote: clampVote(p.vote, scaleSet) })),
    });
  }

  const trusted = trustedHostId ?? prev.hostId;
  const elected = electedHostId ?? null;
  const senderTrusted =
    typeof envBy === "string" &&
    envBy.length > 0 &&
    presentMemberIds.has(envBy) &&
    // The one next in line counts as host once their copy says so: until then
    // it is an ordinary vote, from someone who may know less than this client.
    (envBy === trusted || (elected !== null && envBy === elected && next.hostId === elected));

  if (senderTrusted) {
    const scaleSet = new Set(next.scale);
    const own = prev.participants.find((p) => p.id === receiverId);
    // This client's card for the round the host is on. Vote Again and Next
    // story still clear it: they end the round.
    const inPlay =
      own && isRealVote(own.vote) && sameRound(prev, next) && !(prev.revealed && !next.revealed)
        ? own
        : null;
    const participants = next.participants.map((p) => {
      let vote = clampVote(p.vote, scaleSet);
      if (p.id === receiverId && own && isRealVote(own.vote)) {
        if (vote === REDACTED_VOTE || (vote === null && inPlay)) vote = own.vote;
      }
      return { ...p, vote };
    });
    if (inPlay && !participants.some((p) => p.id === receiverId)) participants.push(inPlay);
    return clampCurrentStoryIdx({ ...next, participants });
  }

  if (typeof envBy !== "string" || envBy.length === 0) return prev;
  if (!presentMemberIds.has(envBy)) return prev;
  if (envBy === receiverId) return prev;
  const scaleSet = new Set(prev.scale);
  const ours = new Map<string, Participant>(prev.participants.map((p) => [p.id, p]));
  const thisRound = sameRound(prev, next);
  for (const p of next.participants) {
    if (p.id !== envBy) continue;
    // A card for a story the host has left: keep the vote already here.
    const vote = thisRound ? clampVote(p.vote, scaleSet) : (ours.get(p.id)?.vote ?? null);
    ours.set(p.id, { ...p, vote });
  }
  return { ...prev, participants: Array.from(ours.values()) };
}

// Host election is shared with the visitor Retro room; re-exported so the
// poker hook and its tests keep importing it from here.
export { electNewHost } from "@/lib/realtime/host-election";
