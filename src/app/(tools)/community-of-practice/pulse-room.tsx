"use client";

/**
 * The pulse round: the five statements as one scale round, run in Quick
 * Vote's own room (people join through /join and see Quick Vote there) or
 * counted on one screen from paper slips, never a show of hands, through
 * the vote kit's `VoteRoundPanel` (`paperOnly`). Anonymous, as the tab
 * promises, and totals only: the kit holds the results back until 3 people
 * have answered, and Save round keeps only the counts per statement, with
 * the kit's Undo. No AI touches the answers.
 *
 * The round's questionnaire id names the community it was opened on
 * (`pulseRound`), and the round is held from the moment the room opens, so a
 * rename, a sync or one of Amr's verbs never changes what the phones are
 * asked; Save round writes to the community the id names, and says why when
 * nothing was saved (that community is gone, or too big to save). The page doesn't tell Quick Vote about this room (no
 * `setQuickVoteRoom`), so Quick Vote's Amr verbs never drive it.
 *
 * Loaded with next/dynamic by the Pulse tab, so the vote kit comes down only
 * when someone presses Take the pulse.
 */

import { useMemo, useRef, useState } from "react";
import { VoteRoundPanel, type EndLiveRoomRef } from "@/components/collab/vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { newPartId } from "@/lib/community/model";
import { communityFromRoundId, pulseFromResult, pulseRound } from "@/lib/community/pulse";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { CommunityPulse, PracticeCommunity } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import type { PulseSave } from "./handle";

export { PULSE_COMMUNITY_GONE } from "./handle";

/** A time's local day, "YYYY-MM-DD"; today's for a time that doesn't read. */
function localDay(at: string): string {
  const d = new Date(at);
  const t = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

export interface PulseRoomProps {
  community: PracticeCommunity;
  /**
   * Save a pulse to the community `communityId` names: an Undo, or why
   * nothing was saved (that community is gone, or too big to save another
   * pulse; the room then says so and keeps Save round).
   */
  savePulse: (communityId: string, pulse: CommunityPulse) => PulseSave;
  onLiveChange: (room: LiveVoteRoom | null) => void;
  /** Whether the open room has ended (its ended panel shows until Close). */
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: EndLiveRoomRef;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

export function PulseRoom({
  community,
  savePulse,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
  crypto,
}: PulseRoomProps) {
  const [note, setNote] = useState("");
  // The round the room opened with, held while it's open (see above).
  const [held, setHeld] = useState<ReturnType<typeof pulseRound>>(null);
  const wasOpen = useRef(false);
  const shown = useMemo(
    () => pulseRound({ id: community.id, name: community.name }),
    [community.id, community.name]
  );
  const round = held ?? shown;

  const save = (result: VoteRoundResult): false | (() => void) => {
    const communityId = communityFromRoundId(result.questionnaireId) ?? community.id;
    const pulse = pulseFromResult(result, newPartId(), localDay(result.closedAt));
    if (!pulse) {
      setNote(
        `Fewer than ${result.minN} people answered, so the totals stay hidden and nothing was saved.`
      );
      return false;
    }
    const undo = savePulse(communityId, pulse);
    if (typeof undo === "string") {
      setNote(undo);
      return false;
    }
    setNote("");
    return undo;
  };

  return (
    <div className="space-y-3">
      <VoteRoundPanel
        tool="quick-vote"
        kind="scale"
        toolName="Community of Practice Kit"
        questionnaire={round?.questionnaire ?? null}
        minN={round?.minN}
        blockedReason={round ? null : "This community's id can't name a live round."}
        paperOnly
        onSave={save}
        onLiveChange={(room) => {
          const opened = room !== null && !wasOpen.current;
          wasOpen.current = room !== null;
          if (opened) setHeld(shown);
          if (room === null) setHeld(null);
          onLiveChange(room);
        }}
        onRoomEndedChange={onRoomEndedChange}
        endRoomRef={endRoomRef}
        {...(crypto !== undefined ? { crypto } : {})}
      />
      <p role="status" className={cn("text-sm", note ? "text-warning" : "sr-only")}>
        {note}
      </p>
    </div>
  );
}
