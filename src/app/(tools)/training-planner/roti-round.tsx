"use client";

/**
 * Ask the room for a ROTI: Quick Vote's ROTI format (0 to 4), run on Quick
 * Vote's own room (phones join through /join and see Quick Vote there) or
 * counted on one screen with Enter counts, through the vote kit's
 * `VoteRoundPanel`. Anonymous, totals only: the kit holds the results back
 * until 3 people have answered, and the page keeps only the five counts, on
 * the host's Save round, as a new session of the plan the round was opened
 * on (its questionnaire id names it), with the kit's Undo. No AI touches
 * the answers.
 *
 * The page doesn't tell Quick Vote about this room (no `setQuickVoteRoom`),
 * so Quick Vote's Amr verbs never drive it. Loaded with next/dynamic on
 * "Ask the room for a ROTI", so the vote kit comes down only then.
 */

import { useMemo } from "react";
import { VoteRoundPanel, type EndLiveRoomRef } from "@/components/collab/vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { rotiRound } from "@/lib/training/roti";

export interface RotiRoundProps {
  /** The plan the round asks about (the page holds it while a room is live). */
  planId: string;
  onSave: (result: VoteRoundResult) => false | (() => void);
  onLiveChange: (room: LiveVoteRoom | null) => void;
  /** Whether the open room has ended (its ended panel shows until Close). */
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: EndLiveRoomRef;
  /** Why no new round can start (the plan has gone); a live room carries on. */
  blockedReason?: string | null;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

export function RotiRound({
  planId,
  onSave,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
  blockedReason,
  crypto,
}: RotiRoundProps) {
  const round = useMemo(() => rotiRound(planId), [planId]);
  return (
    <VoteRoundPanel
      tool="quick-vote"
      kind="scale"
      toolName="Training Planner"
      questionnaire={round?.questionnaire ?? null}
      minN={round?.minN}
      onSave={onSave}
      onLiveChange={onLiveChange}
      onRoomEndedChange={onRoomEndedChange}
      endRoomRef={endRoomRef}
      blockedReason={blockedReason || (round ? null : "This plan's id is too long for a round.")}
      {...(crypto !== undefined ? { crypto } : {})}
    />
  );
}

export default RotiRound;
