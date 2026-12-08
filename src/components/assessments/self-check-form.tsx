"use client";

/**
 * A check someone answers alone (Scrum Master Growth, Levels of conflict,
 * Feedback Studio's own view): the vote kit's answer form, nothing picked
 * to start with, labelled "Save my answers". Saving hands the tool a round
 * of one (`audience: "self"`, `source: "self"`, `responses: 1`, `minN: 1`)
 * holding the statements answered; the tool adds its name and date, writes
 * it through its store and returns Undo, which the toast offers.
 *
 * The saving line is owner-aware and shows only once auth has settled, so
 * it is hydration-safe: "saved in this browser only" for a visitor, "saved
 * in this browser and synced to your own account" for the owner.
 */

import { VoteAnswerForm } from "@/components/collab/vote-room/vote-answer-form";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { addSheet } from "@/lib/assessments/counts";
import { questionnaireOf } from "@/lib/assessments/questionnaire";
import type { AssessmentRoundDraft } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AnswerDraft } from "@/lib/realtime/vote-room/protocol";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { SELF_CHECK_SAVED_OWNER, SELF_CHECK_SAVED_VISITOR } from "@/lib/site/assessment-disclosure";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import { sheetFromAnswers } from "./answers";

export const SELF_SAVE_LABEL = "Save my answers";

/** The Undo toast's id, so a self save never merges with another action's toast. */
export const SELF_SAVED_TOAST_ID = "assessment-self-saved";

export interface SelfCheckFormProps {
  instrument: AssessmentInstrument;
  /** Write the round (adding name and date) and return Undo, or false when nothing was stored (the tool says why). */
  onSave: (draft: AssessmentRoundDraft) => (() => void) | false;
  /** The tool's reason the answers can't be saved yet ("Name the situation first."): shown, and the button is disabled. */
  problem?: string | null;
  submitLabel?: string;
  /**
   * Whether a second save while "Saved your answers" is still open joins
   * the first one's Undo, so one Undo takes back both, newest first. Off by
   * default: each save is a round of its own, and the newer toast's Undo
   * takes back that save only.
   */
  chainUndo?: boolean;
  className?: string;
}

/** One person's answers as a self round's draft: the statements they answered, one count each. */
export function selfDraftOf(
  inst: AssessmentInstrument,
  answers: AnswerDraft
): AssessmentRoundDraft {
  return {
    instrumentId: inst.id,
    version: inst.version,
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts: addSheet({}, inst, sheetFromAnswers(inst, answers)),
  };
}

/** The owner-aware saving line, or null until auth has settled (or while the owner is unverified). */
export function SelfSavedLine({ className }: { className?: string }) {
  const { settled, isOwner, visitor } = useOwnerState();
  if (!settled) return null;
  const text = isOwner ? SELF_CHECK_SAVED_OWNER : visitor ? SELF_CHECK_SAVED_VISITOR : null;
  if (!text) return null;
  return <p className={cn("text-xs text-sub", className)}>{text}</p>;
}

export function SelfCheckForm({
  instrument,
  onSave,
  problem = null,
  submitLabel = SELF_SAVE_LABEL,
  chainUndo = false,
  className,
}: SelfCheckFormProps) {
  const submit = async (answers: AnswerDraft): Promise<VoteSubmitResult> => {
    const undo = onSave(selfDraftOf(instrument, answers));
    // Refused: the tool says why, and the answers stay on the form with no
    // line of the form's own (a self check sends nothing).
    if (undo === false) return "kept";
    // The tool has written the round; the toast only offers its Undo. A
    // second save while the toast is open replaces it, and its Undo takes
    // back that save only, unless the tool chains them (`chainUndo`).
    undoable({
      label: "Saved your answers",
      apply: () => {},
      revert: undo,
      id: SELF_SAVED_TOAST_ID,
      chain: chainUndo,
    });
    // "sent" clears the form, so nothing of these answers stays picked.
    return "sent";
  };
  return (
    <div className={cn("min-w-0 space-y-3", className)} data-testid="self-check-form">
      <VoteAnswerForm
        // Another check (or version) starts blank.
        key={`${instrument.id}:${instrument.version}`}
        questionnaire={questionnaireOf(instrument)}
        onSubmit={submit}
        disabledReason={problem}
        submitLabel={submitLabel}
      />
      <SelfSavedLine />
    </div>
  );
}
