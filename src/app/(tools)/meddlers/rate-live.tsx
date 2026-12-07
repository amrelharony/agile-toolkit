"use client";

/**
 * Rate on phones: Quick Vote's scale round, run on Quick Vote's own room
 * (phones join through /join and see Quick Vote there) or counted on one
 * screen with Enter counts, through the vote kit's `VoteRoundPanel`. One
 * question per structure, on our own 1–5 scale, about one challenge.
 * Anonymous, totals only: the kit holds a structure's totals back until 3
 * people have answered it, and the game keeps only each structure's mean
 * and how many answered, on the host's Save round, with the kit's Undo. No
 * AI touches the answers.
 *
 * The page doesn't tell Quick Vote about this room, so Quick Vote's Amr
 * verbs never drive it. Loaded with next/dynamic on "Rate on phones", so
 * the vote kit comes down only then.
 */

import { VoteRoundPanel, type EndLiveRoomRef } from "@/components/collab/vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";

export interface RateLiveProps {
  /** The round: the challenge and the structures (the page holds it while a room is live). */
  questionnaire: Questionnaire | null;
  onSave: (result: VoteRoundResult) => false | (() => void);
  onLiveChange: (room: LiveVoteRoom | null) => void;
  /** Whether the open room has ended (its ended panel shows until Close). */
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: EndLiveRoomRef;
  /** Why no new round can start (the game or challenge has gone); a live room carries on. */
  blockedReason?: string | null;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

export function RateLive({
  questionnaire,
  onSave,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
  blockedReason,
  crypto,
}: RateLiveProps) {
  return (
    <VoteRoundPanel
      tool="quick-vote"
      kind="scale"
      toolName="Team Structure Game"
      questionnaire={questionnaire}
      minN={MIN_SAMPLE.anonymous}
      onSave={onSave}
      onLiveChange={onLiveChange}
      onRoomEndedChange={onRoomEndedChange}
      endRoomRef={endRoomRef}
      blockedReason={blockedReason ?? null}
      {...(crypto !== undefined ? { crypto } : {})}
    />
  );
}

export default RateLive;
