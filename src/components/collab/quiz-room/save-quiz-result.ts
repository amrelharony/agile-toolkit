"use client";

/**
 * "Save results" for a live quiz: the tool gets a game's result once per
 * run (`runId`, new with each start). If the tool hands back an undo, the
 * toast says "Saved the results" with Undo, under an id of its own for the
 * run, and after Undo the game can be saved again (the room may already be
 * gone, so a button stuck on "Results saved" would lose it). If the tool
 * hands back `false`, it stored nothing and says why itself: Save results
 * stays. The vote kit's `useSaveRound` does the same for rounds; the quiz
 * keeps its own so its toast names games' results, as the page does.
 */

import { useCallback, useRef, useState } from "react";
import type { QuizRoundResult } from "@/lib/quiz/result";
import { undoable } from "@/lib/utils/undoable";
import type { SaveQuizResult } from "./quiz-room-host";

/** The Undo toast's words once a game's results are saved. */
export const QUIZ_SAVED_TOAST = "Saved the results";

export interface SaveQuizResultState {
  /** Save run `runId`'s result unless that run is already saved (or the tool saves nothing). */
  save: (runId: string | null, result: QuizRoundResult | null) => void;
  /** Whether run `runId`'s result is saved (and not undone). */
  isSaved: (runId: string | null) => boolean;
}

export function useSaveQuizResult(onSave: SaveQuizResult | undefined): SaveQuizResultState {
  const [savedRun, setSavedRun] = useState<string | null>(null);
  // A second click in the same tick sees the ref, not yet the state.
  const savedRef = useRef<string | null>(null);

  const save = useCallback(
    (runId: string | null, result: QuizRoundResult | null) => {
      if (!onSave || !runId || !result || savedRef.current === runId) return;
      const mark = (next: string | null) => {
        savedRef.current = next;
        setSavedRun(next);
      };
      const undo = onSave(result);
      // Refused: nothing is marked, so the results can be saved later.
      if (undo === false) return;
      if (typeof undo !== "function") {
        mark(runId);
        return;
      }
      undoable({
        label: QUIZ_SAVED_TOAST,
        id: `quiz-save-${runId}`,
        apply: () => mark(runId),
        revert: () => {
          undo();
          if (savedRef.current === runId) mark(null);
        },
      });
    },
    [onSave]
  );

  const isSaved = useCallback(
    (runId: string | null) => runId !== null && savedRun === runId,
    [savedRun]
  );

  return { save, isSaved };
}
