"use client";

/**
 * "Pass one phone round": one shared device goes round the room. Each
 * person answers on a fresh form ("Done, hide my answers"); their sheet is
 * folded into the totals and dropped from memory at once, and focus moves
 * to the status line, which says only how many have answered. Running
 * totals never show. "Show results" turns on at the round's minimum; once
 * results show the form is gone, because any later sheet would show in the
 * difference. "Start over" (it asks first) is the only way on, and a
 * sensitive check never offers it once results have shown, so the same
 * people can't be asked twice.
 *
 * From its first answer on, the round keeps the check, audience, minimum
 * and title it started with, whatever the tool shows meanwhile (and says
 * which check it asks when the tool shows another); before that, and
 * after Start over, it follows the tool. Saving hands the tool the totals (`source: "device"`),
 * thin statements withheld; the tool writes them and returns Undo.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Check, Eye, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { VoteAnswerForm } from "@/components/collab/vote-room/vote-answer-form";
import { addSheet, withheldBelow, type AssessmentCounts } from "@/lib/assessments/counts";
import { questionnaireOf } from "@/lib/assessments/questionnaire";
import type { AssessmentRoundDraft } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AnswerDraft } from "@/lib/realtime/vote-room/protocol";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { passDeviceNote } from "@/lib/site/assessment-disclosure";
import type { AssessmentAudience } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import { unitAfter } from "@/lib/utils/unit-after";
import { sheetFromAnswers } from "./answers";
import { AssessmentResults } from "./results";

export const PASS_DEVICE_LABEL = "Pass one phone round";
export const PASS_DEVICE_DONE_LABEL = "Done, hide my answers";

/** The Undo toast's id, so this save never merges with another action's toast. */
export const DEVICE_SAVED_TOAST_ID = "assessment-device-saved";

export interface PassDeviceRoundProps {
  instrument: AssessmentInstrument;
  audience: AssessmentAudience;
  /** Answers before results can show (`minNFor`). */
  minN: number;
  /** The questionnaire's title (Feedback Studio's "Feedback for …"). */
  title?: string;
  /** Write the round and return Undo, or false when nothing was stored (the tool says why). */
  onSave: (draft: AssessmentRoundDraft) => (() => void) | false;
  /** The first time this round's results show. */
  onResultsShown?: () => void;
  /** Whether the round holds answers that aren't saved (so closing it would drop them). */
  onBusyChange?: (busy: boolean) => void;
  className?: string;
}

/** "3 people have answered. Hand it on." */
export function answeredSoFar(n: number): string {
  if (n === 0) return "Nobody has answered yet. Hand the phone to the first person.";
  return `${n} ${unitAfter(n, "people")} ${n === 1 ? "has" : "have"} answered. Hand it on.`;
}

interface Snapshot {
  instrument: AssessmentInstrument;
  audience: AssessmentAudience;
  minN: number;
  title?: string;
}

export function PassDeviceRound(props: PassDeviceRoundProps) {
  const { onSave, onResultsShown, onBusyChange, className } = props;
  const snapOf = (): Snapshot => ({
    instrument: props.instrument,
    audience: props.audience,
    minN: Math.max(1, Math.floor(props.minN) || 1),
    title: props.title,
  });
  const [snap, setSnap] = useState<Snapshot>(snapOf);
  const [counts, setCounts] = useState<AssessmentCounts>({});
  const [sheets, setSheets] = useState(0);
  const [shown, setShown] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const focusNext = useRef<"status" | "results" | null>(null);
  const needId = useId();

  // Until the first sheet is in, the round follows what the tool shows; from
  // then on it keeps what it started with.
  const fresh = sheets === 0 && !shown;
  const subject = fresh ? snapOf() : snap;
  const { instrument: inst, audience, minN, title } = subject;
  const sensitive = inst.sensitive === true;

  // Focus follows each step: the status line after a sheet or Start over,
  // the results' first line once they show.
  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "status") statusRef.current?.focus();
    if (target === "results") resultsRef.current?.focus();
  }, [sheets, shown]);

  const busy = sheets > 0 && !saved;
  const onBusyRef = useRef(onBusyChange);
  onBusyRef.current = onBusyChange;
  useEffect(() => {
    onBusyRef.current?.(busy);
  }, [busy]);
  useEffect(() => () => onBusyRef.current?.(false), []);

  const fold = async (answers: AnswerDraft): Promise<VoteSubmitResult> => {
    if (shown) return "closed";
    if (fresh) setSnap(subject);
    const sheet = sheetFromAnswers(inst, answers);
    setCounts((c) => addSheet(c, inst, sheet));
    focusNext.current = "status";
    setSheets((n) => n + 1);
    // "sent" clears the form; the next person gets a fresh one (keyed by the sheet number).
    return "sent";
  };

  const draft: AssessmentRoundDraft = {
    instrumentId: inst.id,
    version: inst.version,
    audience,
    source: "device",
    responses: sheets,
    minN,
    counts: withheldBelow(counts, minN),
  };
  const nothingToSave = Object.keys(draft.counts).length === 0;

  const showResults = () => {
    if (sheets < minN) return;
    focusNext.current = "results";
    setShown(true);
    onResultsShown?.();
  };

  const save = () => {
    if (saved || nothingToSave) return;
    const undo = onSave(draft);
    if (undo === false) return;
    setSaved(true);
    undoable({
      label: "Saved the round",
      apply: () => {},
      revert: () => {
        undo();
        setSaved(false);
      },
      id: DEVICE_SAVED_TOAST_ID,
    });
  };

  const startOver = () => {
    setCounts({});
    setShown(false);
    setSaved(false);
    focusNext.current = "status";
    setSheets(0);
  };

  const elsewhere =
    !fresh &&
    (props.instrument.id !== inst.id ||
      props.instrument.version !== inst.version ||
      props.audience !== audience);
  const canStartOver = shown ? !sensitive : sheets > 0;
  const score = shown
    ? scoreRound(inst, {
        instrumentId: inst.id,
        version: inst.version,
        responses: sheets,
        minN,
        counts,
      })
    : null;

  return (
    <div
      className={cn(
        "min-w-0 space-y-3 rounded-lg border border-border bg-surface-deep p-3",
        className
      )}
      data-testid="pass-device-round"
    >
      <p className="text-sm text-sub">{passDeviceNote(minN)}</p>
      {elsewhere && (
        <p className="text-sm text-text">
          This phone round asks {inst.name}. Start over to switch to the check shown now.
        </p>
      )}

      {!shown ? (
        <>
          <p ref={statusRef} tabIndex={-1} className="text-sm font-medium text-text outline-none">
            {answeredSoFar(sheets)}
          </p>
          <VoteAnswerForm
            key={sheets}
            questionnaire={questionnaireOf(inst, { title })}
            onSubmit={fold}
            submitLabel={PASS_DEVICE_DONE_LABEL}
          />
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              disabled={sheets < minN}
              aria-describedby={sheets < minN ? needId : undefined}
              onClick={showResults}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Show results
            </Button>
            {canStartOver && (
              <Button
                type="button"
                variant="ghost"
                className="gap-1.5"
                onClick={() => setConfirming(true)}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Start over
              </Button>
            )}
            {sheets < minN && (
              <p id={needId} className="min-w-0 basis-full text-xs text-sub">
                {minN - sheets} more before results can show.
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <p ref={resultsRef} tabIndex={-1} className="text-sm font-medium text-text outline-none">
            Results from this phone round. No more answers can join it.
          </p>
          {score && <AssessmentResults instrument={inst} score={score} />}
          {nothingToSave ? (
            <p className="text-sm text-sub" role="status">
              Every statement had fewer than {minN} answers, so there is nothing to save.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="toolkit"
                className="gap-1.5"
                disabled={saved}
                onClick={save}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {saved ? "Round saved" : "Save round"}
              </Button>
              {canStartOver && (
                <Button
                  type="button"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setConfirming(true)}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Start over
                </Button>
              )}
            </div>
          )}
          {nothingToSave && canStartOver && (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => setConfirming(true)}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Start over
            </Button>
          )}
          {sensitive && (
            <p className="text-xs text-sub">
              This check is asked only once, so it can&apos;t start over.
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Start over?"
        description={
          shown && !saved
            ? "These results aren't saved. Starting over drops them."
            : shown
              ? "The saved round stays. The phone round starts again with nobody answered."
              : "The answers so far are dropped, and the round starts again with nobody answered."
        }
        confirmLabel="Start over"
        onConfirm={startOver}
      />
    </div>
  );
}
