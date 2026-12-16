"use client";

/**
 * "Save round", shared by the live room and the count entry: the tool gets
 * a round's totals once. If the tool hands back an undo, the kit offers
 * Undo in its toast, and after Undo the round can be saved again (a button
 * stuck on "Round saved" would make an undone round unsaveable, and the
 * room may already be gone). If the tool hands back `false`, it stored
 * nothing (every question withheld, say) and says why itself: the round
 * stays unsaved, so Save round stays available.
 *
 * Generic over the result: every kind of round (scale, pair, allocation)
 * saves the same way. A vote round's totals are frozen once shown, so its
 * `roundId` is all that is read here. A wall round keeps taking posts,
 * answers and upvotes after a save, so the wall passes `revision` (what the
 * round holds): a change since the save makes the round unsaved again, and
 * Save round then hands the tool the whole round again, which the tool
 * keeps once (it updates what it stored, or adds only what is new).
 */

import { useCallback, useRef, useState } from "react";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { AllocationRoundResult } from "@/lib/realtime/vote-room/allocation";
import type { ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import type { NumberRoundResult } from "@/lib/realtime/vote-room/number";
import type { PairRoundResult } from "@/lib/realtime/vote-room/pair";
import type { RankRoundResult } from "@/lib/realtime/vote-room/rank";
import { undoable } from "@/lib/utils/undoable";

/**
 * A tool's save: store the totals, and optionally return how to take them
 * out again. `false` means nothing was stored, and the tool has said why.
 */
export type SaveRound<R extends { roundId: string }> = (result: R) => void | false | (() => void);

/** Scale rounds (Health Check, Psych Safety, Mood Tracker). */
export type SaveVoteRound = SaveRound<VoteRoundResult>;
/** Pair rounds (Kano). */
export type SavePairRound = SaveRound<PairRoundResult>;
/** Allocation rounds (Buy-a-Feature, the $100 Test). */
export type SaveAllocationRound = SaveRound<AllocationRoundResult>;
/** Choice rounds (Quick Vote). */
export type SaveChoiceRound = SaveRound<ChoiceRoundResult>;
/** Rank rounds (Quick Vote). */
export type SaveRankRound = SaveRound<RankRoundResult>;
/** Number rounds (Quick Vote). */
export type SaveNumberRound = SaveRound<NumberRoundResult>;

export interface SaveRoundState<R extends { roundId: string } = VoteRoundResult> {
  /** Save `result` unless it is saved already, as it stands. */
  save: (result: R | null) => void;
  /** Whether the round with this id has a save that stands (not undone), maybe of an earlier state of it. */
  isSaved: (roundId: string | null | undefined) => boolean;
  /** Whether `result` is saved as it stands: its round, and its `revision`. */
  isSavedAsIs: (result: R | null | undefined) => boolean;
}

/** What a save marks: the round, and what it held then. */
interface Saved {
  roundId: string;
  revision: string;
}

const roundIdOf = (result: { roundId: string }) => result.roundId;

export function useSaveRound<R extends { roundId: string } = VoteRoundResult>(
  onSave: SaveRound<R>,
  /** What the round holds, to tell a change since its save (keep it stable). By default only its id. */
  revision: (result: R) => string = roundIdOf
): SaveRoundState<R> {
  const [saved, setSaved] = useState<Saved | null>(null);
  // A second click in the same tick sees the ref, not yet the state.
  const savedRef = useRef<Saved | null>(null);

  const save = useCallback(
    (result: R | null) => {
      if (!result) return;
      const id = result.roundId;
      const next: Saved = { roundId: id, revision: revision(result) };
      const before = savedRef.current;
      if (before?.roundId === id && before.revision === next.revision) return;
      const mark = (to: Saved | null) => {
        savedRef.current = to;
        setSaved(to);
      };
      const undo = onSave(result);
      // Refused: nothing new is marked, so the round can be saved later.
      if (undo === false) return;
      if (typeof undo !== "function") {
        mark(next);
        return;
      }
      // Undo puts the round back as it stood: saved as before, if it was.
      const prev = before?.roundId === id ? before : null;
      undoable({
        label: "Saved the round",
        apply: () => mark(next),
        revert: () => {
          undo();
          const now = savedRef.current;
          if (now === next) mark(prev);
          // An earlier save of the round taken back after a later one: what
          // it stored is gone, so the round isn't saved as it stands.
          else if (now?.roundId === id) mark(null);
        },
      });
    },
    [onSave, revision]
  );

  const isSaved = useCallback(
    (roundId: string | null | undefined) => roundId != null && saved?.roundId === roundId,
    [saved]
  );

  const isSavedAsIs = useCallback(
    (result: R | null | undefined) =>
      result != null && saved?.roundId === result.roundId && saved.revision === revision(result),
    [saved, revision]
  );

  return { save, isSaved, isSavedAsIs };
}
