"use client";

/**
 * "Ask the group": one card above the initiatives, never inside a tab, so
 * the round stays up whatever tab or card changes. People pick where they
 * are on the change curve on their own phones, in Quick Vote's room (they
 * see Quick Vote on /join), or the host counts paper slips here. Totals
 * only, shown from 5 answers (feelings data); nothing per person is kept.
 *
 * The page holds the subject (the initiative and group asked) and saves the
 * totals to the stored document, never the example. Loaded with
 * next/dynamic when the host first presses Ask the group, so the vote kit
 * isn't on the page before.
 */

import { useState, type MutableRefObject } from "react";
import { Calculator, Radio, X } from "lucide-react";
import { VoteRoundPanel } from "@/components/collab/vote-room";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import type { ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import { useVoteRoomsAvailable } from "@/lib/realtime/vote-room/use-vote-room";
import { curveSheet } from "@/lib/adkar/curve";
import { ADKAR_CURVE_ROOM_NOTE } from "@/lib/site/org-disclosure";
import { CountHands } from "../../quick-vote/count-hands";

/** Feelings about a change: totals only, from 5 answers (the base's sensitive floor). */
export const CURVE_MIN_N = MIN_SAMPLE.psychSafety;

/** The slips' way: the run-mode card's "One screen", and the only way when rooms are off. */
const SLIPS_TEXT =
  "Collect paper slips, so nobody's answer is seen, count them, then type the totals here.";

export interface CurveSubject {
  initiativeId: string;
  groupId: string;
  groupName: string;
  change: string;
}

export function CurveRound({
  subject,
  onSave,
  onSaveCounts,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
  onClose,
  note,
  blockedReason = null,
}: {
  subject: CurveSubject;
  /** The kit's Save round: an undo, or false when nothing was saved (the page says why). */
  onSave: (result: ChoiceRoundResult) => false | (() => void);
  /** Counted slips' Save round: true when saved; `onUndone` runs on its Undo. */
  onSaveCounts: (result: ChoiceRoundResult, onUndone: () => void) => boolean;
  onLiveChange: (room: { minN: number; unsaved: boolean } | null) => void;
  /** Whether the open room has ended (its ended panel shows until Close). */
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: MutableRefObject<(() => Promise<void>) | null>;
  /** Close the card (the page asks first while a room is open). */
  onClose: () => void;
  /** Why the last save didn't happen, or "". */
  note: string;
  /**
   * Why no round can start (its group was removed), or null: shown in
   * place of the ways to answer. A room already open stays.
   */
  blockedReason?: string | null;
}) {
  const availability = useVoteRoomsAvailable();
  const [counting, setCounting] = useState(false);
  // While the card hosts a room, the room is the one way to answer: the
  // slips go away (as the kit's own count entry does), so one session
  // can't be saved twice, once from slips and once from the room.
  const [hosting, setHosting] = useState(false);
  const liveOff = !availability.available && availability.reason !== "auth-pending";
  // Held back only between rooms: an open room runs on (the kit's contract).
  const blocked = hosting ? null : blockedReason;
  const sheet = curveSheet(subject.change);
  const liveChange = (room: { minN: number; unsaved: boolean } | null) => {
    if (room) setCounting(false);
    setHosting(room !== null);
    onLiveChange(room);
  };

  return (
    <Card className="border-accent/40 bg-surface" data-curve-round>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-text">
              <Radio className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Ask the group: {subject.groupName}
            </h2>
            <p className="break-words text-sm text-sub">
              Where they are now with “{subject.change}”, on the change curve.
            </p>
          </div>
          <IconButton
            label="Close Ask the group"
            icon={<X className="h-4 w-4" />}
            className="text-sub hover:text-text"
            onClick={onClose}
          />
        </div>
        {/* The phones' line only where phones can answer: with rooms off,
            the kit says so and the slips are the one way. */}
        {!liveOff && !blocked && <p className="text-sm text-text">{ADKAR_CURVE_ROOM_NOTE}</p>}
        <VoteRoundPanel
          tool="quick-vote"
          kind="choice"
          toolName="ADKAR Change Tracker"
          sheet={sheet}
          minN={CURVE_MIN_N}
          blockedReason={blocked}
          onLiveChange={liveChange}
          onRoomEndedChange={onRoomEndedChange}
          endRoomRef={endRoomRef}
          onSave={onSave}
          oneScreen={{
            description: SLIPS_TEXT,
            action: (
              <Button
                type="button"
                variant="outline"
                className="gap-1.5"
                aria-expanded={counting}
                onClick={() => setCounting((c) => !c)}
              >
                <Calculator aria-hidden="true" />
                {counting ? "Hide count entry" : "Count the slips"}
              </Button>
            ),
          }}
        />
        {liveOff && !blocked && <p className="text-sm text-sub">{SLIPS_TEXT}</p>}
        {!hosting && !blocked && (counting || liveOff) && (
          <CountHands
            key={`${subject.initiativeId}:${subject.groupId}`}
            sheet={sheet}
            minN={CURVE_MIN_N}
            slips
            onSave={onSaveCounts}
          />
        )}
        <p role="status" className={note ? "text-sm text-warning" : "sr-only"}>
          {note}
        </p>
      </CardContent>
    </Card>
  );
}
