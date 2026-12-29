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
 * From its first answer on, the round keeps the check, audience, minimum,
 * title and the tool's subject key it started with, whatever the tool shows
 * meanwhile, and says what it asks when the tool shows something else;
 * before that, and after Start over, it follows the tool. The tool hears
 * when the round starts, whether it holds answers not saved, and when it
 * ends (`onRoundChange`), so it can hold its own subject and ask before
 * taking the round away, as it does for a live room.
 *
 * Saving hands the tool the totals (`source: "device"`), thin statements
 * withheld, with the subject key the round started with; the tool writes
 * them and returns Undo. While the tool shows another subject (another key,
 * or without keys another title), the round can't be saved: the tool would
 * file the totals under whoever it shows now.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Check, Eye, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { VoteAnswerForm } from "@/components/collab/vote-room/vote-answer-form";
import { addSheet, withheldBelow, type AssessmentCounts } from "@/lib/assessments/counts";
import { questionnaireOf } from "@/lib/assessments/questionnaire";
import type { AssessmentRoundDraft, AssessmentSaveMeta } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { PHONE_PASSED_ON } from "@/lib/ink/drawings/options/assessments";
import type { AnswerDraft } from "@/lib/realtime/vote-room/protocol";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { passDeviceNote } from "@/lib/site/assessment-disclosure";
import type { AssessmentAudience } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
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
  /** The tool's own key for who or what the round is about (Feedback Studio's ask id). */
  subjectKey?: string;
  /**
   * Write the round and return Undo, or false when nothing was stored (the
   * tool says why). `meta.subjectKey` is the key the round started with.
   */
  onSave: (draft: AssessmentRoundDraft, meta: AssessmentSaveMeta) => (() => void) | false;
  /** The first time this round's results show. */
  onResultsShown?: () => void;
  /**
   * The round started (its first answer) or changed: whether it holds
   * answers that aren't saved. Null once it ends (Start over, or closed).
   */
  onRoundChange?: (round: { unsaved: boolean } | null) => void;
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
  subjectKey?: string;
}

export function PassDeviceRound(props: PassDeviceRoundProps) {
  const { onSave, onResultsShown, onRoundChange, className } = props;
  const snapOf = (): Snapshot => ({
    instrument: props.instrument,
    audience: props.audience,
    minN: Math.max(1, Math.floor(props.minN) || 1),
    title: props.title,
    subjectKey: props.subjectKey,
  });
  const [snap, setSnap] = useState<Snapshot>(snapOf);
  const [counts, setCounts] = useState<AssessmentCounts>({});
  const [sheets, setSheets] = useState(0);
  const [shown, setShown] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"status" | "results" | null>(null);
  const needId = useId();
  const elsewhereId = useId();

  // Until the first sheet is in, the round follows what the tool shows; from
  // then on it keeps what it started with.
  const fresh = sheets === 0 && !shown;
  const subject = fresh ? snapOf() : snap;
  const { instrument: inst, audience, minN, title, subjectKey } = subject;
  const sensitive = inst.sensitive === true;

  // Focus follows each step: the status line after a sheet or Start over,
  // the results' first line once they show.
  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "status") statusRef.current?.focus();
    if (target === "results") resultsRef.current?.focus();
  }, [sheets, shown]);

  // The tool hears each change once: started (with whether it is saved),
  // then null when the round ends, so it can hold its subject meanwhile.
  const started = sheets > 0;
  const unsaved = started && !saved;
  const onRoundRef = useRef(onRoundChange);
  onRoundRef.current = onRoundChange;
  const reported = useRef<"none" | "saved" | "unsaved">("none");
  useEffect(() => {
    const next = !started ? "none" : unsaved ? "unsaved" : "saved";
    if (reported.current === next) return;
    reported.current = next;
    onRoundRef.current?.(next === "none" ? null : { unsaved: next === "unsaved" });
  }, [started, unsaved]);
  useEffect(
    () => () => {
      if (reported.current === "none") return;
      reported.current = "none";
      onRoundRef.current?.(null);
    },
    []
  );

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

  // What the tool shows now, against what this round asks. Who the round is
  // about is the tool's key when it gives one (a renamed title is the same
  // person), else the title.
  const otherCheck =
    !fresh &&
    (props.instrument.id !== inst.id ||
      props.instrument.version !== inst.version ||
      props.audience !== audience);
  const keyed = subjectKey !== undefined || props.subjectKey !== undefined;
  const otherSubject =
    !fresh && (keyed ? props.subjectKey !== subjectKey : (props.title ?? "") !== (title ?? ""));
  const otherTitle = !fresh && (props.title ?? "") !== (title ?? "");
  const asked = title ?? inst.name;
  const elsewhere = otherSubject
    ? saved
      ? `This phone round asks ${asked}.`
      : `This phone round asks ${asked}. Show that again to save it, or start over for the one shown now.`
    : otherCheck
      ? `This phone round asks ${inst.name}. Start over to switch to the check shown now.`
      : otherTitle
        ? `This phone round asks ${asked}.`
        : null;

  const showResults = () => {
    if (sheets < minN) return;
    focusNext.current = "results";
    setShown(true);
    onResultsShown?.();
  };

  const save = (byKeyboard: boolean) => {
    // Never filed under another subject than the one these people answered about.
    if (saved || nothingToSave || otherSubject) return;
    const undo = onSave(draft, subjectKey !== undefined ? { subjectKey } : {});
    if (undo === false) return;
    setSaved(true);
    // Save greys out: the keyboard goes on to Start over (or the results).
    if (byKeyboard) focusSoon(() => againRef.current ?? resultsRef.current);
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
        <p id={elsewhereId} className="text-sm text-text">
          {elsewhere}
        </p>
      )}

      {!shown ? (
        <>
          <div className="flex min-w-0 items-center gap-3">
            <InkArt drawing={PHONE_PASSED_ON} still rich className="ink-slot h-12 w-12 shrink-0" />
            <div className="min-w-0 space-y-1.5">
              <p
                ref={statusRef}
                tabIndex={-1}
                className="text-sm font-medium text-text outline-none"
              >
                {answeredSoFar(sheets)}
              </p>
              {/* How many have answered, and how many still have to before results can show. */}
              <Tally shape="head" count={sheets} of={Math.max(minN, sheets)} />
            </div>
          </div>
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
                disabled={saved || otherSubject}
                aria-describedby={otherSubject && !saved ? elsewhereId : undefined}
                onClick={(e) => save(e.detail === 0)}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {saved ? "Round saved" : "Save round"}
              </Button>
              {canStartOver && (
                <Button
                  ref={againRef}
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
