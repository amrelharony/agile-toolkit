"use client";

/**
 * Ask the team: an anonymous dot round, "Where does our Scrum Master's time
 * go?", where each person spreads up to 10 dots over the twelve stances. It
 * runs on Quick Vote's room (phones see "Quick Vote" on /join), through the
 * vote kit's `VoteRoundPanel` as a choice round, or on one screen from
 * paper slips through Quick Vote's `CountHands`. Results show from 5
 * answers, since the round is feedback about one person, the host. Only
 * the totals are kept, as a team reading, on the host's Save round, with
 * Undo. No AI touches the answers, and this page doesn't tell Quick Vote
 * about the room (no `setQuickVoteRoom`), so Quick Vote's Amr verbs never
 * drive it.
 *
 * The sheet is the fixed stance list, so nothing on the page changes what
 * an open room asks. The tab loads this with next/dynamic on Ask the team,
 * and the page keeps the tab mounted while the room is open.
 */

import { useState } from "react";
import { Calculator } from "lucide-react";
import { VoteRoundPanel } from "@/components/collab/vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { Button } from "@/components/ui/button";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { fitsRow, newReadingId } from "@/lib/coaching/model";
import { STANCE_SHEET_ID, TEAM_READING_MAX, teamPointsFrom } from "@/lib/coaching/stances";
import { stanceSheet } from "@/lib/coaching/stance-sheet";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import type { ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { useVoteRoomsAvailable } from "@/lib/realtime/vote-room/use-vote-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { StanceReading } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { CountHands } from "../quick-vote/count-hands";
import type { CoachingLog } from "./coaching-handle";

/** Answers before results show: the floor for feedback about one person. */
export const TEAM_ROUND_MIN_N = MIN_SAMPLE.psychSafety;

const SHEET = stanceSheet();

const ws = () => useWorkspaceStore.getState();

/**
 * The team reading a round's totals make, or why there is none: a round
 * that isn't the stances round, fewer answers than the floor, totals the
 * reading can't keep, or no dots at all.
 */
export function teamReadingFrom(
  result: ChoiceRoundResult,
  id: string,
  now: Date
): { ok: true; reading: StanceReading } | { ok: false; why: string } {
  if (result.sheetId !== STANCE_SHEET_ID) {
    return { ok: false, why: "This isn't the stances round, so nothing was saved." };
  }
  if (result.ballots < TEAM_ROUND_MIN_N) {
    return {
      ok: false,
      why: `Fewer than ${TEAM_ROUND_MIN_N} people answered, so the totals stay hidden and nothing was saved.`,
    };
  }
  if (result.ballots > TEAM_READING_MAX) {
    return { ok: false, why: "That's more answers than a reading keeps, so nothing was saved." };
  }
  const points = teamPointsFrom(result.options);
  if (!points) {
    return {
      ok: false,
      why: "Nobody put a dot on a stance, or a total is too big to keep, so nothing was saved.",
    };
  }
  const closed = Date.parse(result.closedAt);
  const at = Number.isNaN(closed) ? now : new Date(closed);
  return {
    ok: true,
    reading: {
      id,
      date: todayLocalISO(at),
      source: "team",
      points,
      answers: result.ballots,
      createdAt: now.toISOString(),
    },
  };
}

export interface TeamRoundProps {
  /** The page's history log. */
  log: CoachingLog;
  /** The room opened, changed (results shown, saved) or was closed (null). */
  onLiveChange: (room: LiveVoteRoom | null) => void;
  /** A team reading was saved (its Undo takes it back out). */
  onSaved?: (reading: StanceReading) => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

export function TeamRound({ log, onLiveChange, onSaved, crypto }: TeamRoundProps) {
  const availability = useVoteRoomsAvailable(crypto);
  const liveOff = !availability.available && availability.reason !== "auth-pending";
  const [counting, setCounting] = useState(false);
  const [live, setLive] = useState(false);
  const [note, setNote] = useState("");

  const liveChange = (room: LiveVoteRoom | null) => {
    // A room took over: the slips' count entry steps aside until it closes.
    if (room) setCounting(false);
    setLive(room !== null);
    onLiveChange(room);
  };

  /** Write the team reading; the undo takes it out, or false (and why) when nothing was kept. */
  const keep = (result: ChoiceRoundResult): false | (() => void) => {
    const made = teamReadingFrom(result, newReadingId(), new Date());
    if (!made.ok || !fitsRow(made.reading)) {
      setNote(made.ok ? "This reading is too big to save. Nothing was saved." : made.why);
      return false;
    }
    const { reading } = made;
    ws().upsertStanceReading(reading);
    setNote("");
    log(COACHING_STUDIO_ACTIONS.STANCES_LOGGED, {
      readingId: reading.id,
      source: "team",
      answers: reading.answers,
    });
    onSaved?.(reading);
    return () => ws().removeStanceReading(reading.id);
  };

  /** Count the slips' Save round: the same reading, with its own Undo toast. */
  const keepCounted = (result: ChoiceRoundResult, onUndone: () => void): boolean => {
    const undo = keep(result);
    if (!undo) return false;
    undoable({
      id: `coaching-team-reading-${result.roundId}`,
      label: "Saved the round",
      kind: "success",
      // Written just above, with its history line.
      apply: () => {},
      revert: () => {
        undo();
        onUndone();
      },
    });
    return true;
  };

  return (
    <div className="space-y-3">
      <VoteRoundPanel
        tool="quick-vote"
        kind="choice"
        toolName="Coaching Studio"
        sheet={SHEET}
        minN={TEAM_ROUND_MIN_N}
        onSave={keep}
        onLiveChange={liveChange}
        oneScreen={{
          description:
            "Collect paper slips, so nobody's answer is seen, count them, then type the totals here.",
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
        {...(crypto !== undefined ? { crypto } : {})}
      />
      {!live && (counting || liveOff) && (
        <CountHands sheet={SHEET} minN={TEAM_ROUND_MIN_N} slips onSave={keepCounted} />
      )}
      <p role="status" className={cn("text-sm", note ? "text-warning" : "sr-only")}>
        {note}
      </p>
    </div>
  );
}
