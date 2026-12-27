"use client";

import Link from "@/components/motion/transition-link";
import { forwardRef, useRef, useState } from "react";
import { ArrowLeft, ClipboardList, Pencil, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { debriefGate } from "@/lib/hiring/candidates/debrief";
import {
  CANDIDATE_STATUSES,
  CANDIDATE_STATUS_LABEL,
  SUBMITTED_SCORECARD_KEPT,
  answersDiffer,
  countText,
  dayText,
  newScorecardId,
  scorecardFromDraft,
  scorecardRemoveProblem,
  scorecardRoomProblem,
  scoredCount,
  stageQuestions,
  withCandidateChanged,
  withScorecard,
  withScorecardRestored,
  type CandidateOutcome,
  type CandidateStatus,
  type HiringCandidate,
  type HiringScorecard,
  type ScorecardDraft,
} from "@/lib/hiring/candidates/model";
import { writeCandidates } from "@/lib/hiring/candidates/store";
import { isLocked } from "@/lib/hiring/lock";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "../fields";
import type { HiringHandle } from "../hiring-handle";
import { DebriefPanel } from "./debrief-panel";
import { ScorecardForm, type ScorecardFormHandle } from "./scorecard-form";
import { undoRefused } from "./undo-refused";

const nowIso = () => new Date().toISOString();
const focusSoon = (find: () => HTMLElement | null | undefined) =>
  setTimeout(() => find()?.focus(), 0);
const editButton = (id: string) =>
  document.querySelector<HTMLElement>(`[data-scorecard-edit="${id}"]`);

/** "Sam's scorecard for Panel interview". */
const cardName = (card: HiringScorecard, stage: string) =>
  `${card.interviewer}'s scorecard for ${stage}`;

/**
 * One candidate: their status, their scorecards (stage, interviewer and
 * whether it's submitted, never the scores), Add a scorecard, and the
 * debrief with the decision. While a scorecard is open, only it shows, so
 * each interviewer scores alone. The first submitted scorecard of a real
 * candidate locks the plan (lib/hiring/lock), through the page's handle.
 * Once the debrief has opened, a submitted scorecard has no Remove
 * (scorecardRemoveProblem): it changes only through Edit, which the
 * debrief marks.
 */
export const CandidateView = forwardRef<
  HTMLHeadingElement,
  {
    plan: HiringPlan;
    candidate: HiringCandidate;
    handle: HiringHandle;
    onBack: () => void;
    onRemove: () => void;
    /** Whether an open scorecard holds unsaved work (ScorecardForm's onDirtyChange). */
    onScoringChange?: (unsaved: boolean) => void;
  }
>(function CandidateView(
  { plan, candidate, handle, onBack, onRemove, onScoringChange },
  headingRef
) {
  const announce = useAnnounce();
  const [editing, setEditing] = useState<{ card: HiringScorecard | null } | null>(null);
  // The card as it is now, not as it was when its form opened.
  const openCard = editing?.card
    ? (candidate.scorecards.find((s) => s.id === editing.card?.id) ?? editing.card)
    : null;
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<ScorecardFormHandle>(null);
  const debriefRef = useRef<HTMLHeadingElement>(null);
  const stageName = (id: string) =>
    plan.stages.find((s) => s.id === id)?.name ?? "a stage no longer in the plan";
  const room =
    plan.stages.length === 0
      ? "Add an interview stage on the Plan tab first: a scorecard is filled in for a stage."
      : scorecardRoomProblem(candidate);

  const change = (fn: (c: HiringCandidate) => HiringCandidate | string) =>
    writeCandidates((list) => withCandidateChanged(list, candidate.id, fn, nowIso()));

  const setStatus = (status: CandidateStatus) => {
    if (status === candidate.status) return;
    const out = change((c) => ({ ...c, status }));
    setProblem(out);
    if (!out)
      announce(`${candidate.label} is now ${CANDIDATE_STATUS_LABEL[status].toLowerCase()}.`);
  };

  const openForm = (card: HiringScorecard | null) => {
    setProblem(null);
    setNote(null);
    setEditing({ card });
    setTimeout(() => formRef.current?.focus(), 0);
  };

  const closeForm = (focusId: string | null) => {
    setEditing(null);
    focusSoon(() => (focusId ? editButton(focusId) : addRef.current));
  };

  const saveCard = (draft: ScorecardDraft, submit: boolean): string | null => {
    const prev = openCard;
    const now = nowIso();
    const questions = stageQuestions(plan, prev?.stageId ?? draft.stageId);
    const { card, dropped } = scorecardFromDraft(
      draft,
      questions,
      prev,
      prev?.id ?? newScorecardId(),
      now,
      submit
    );
    const firstSubmit = submit && !prev?.submittedAt;
    // A save that changes nothing writes nothing, so the candidate's "90
    // days after their last change" (HIRING_CANDIDATES_NOTICE) doesn't start
    // again.
    if (prev && !firstSubmit && dropped === 0 && !answersDiffer(prev, card, questions)) {
      const said = `Nothing changed in ${cardName(prev, stageName(prev.stageId))}.`;
      setNote(said);
      announce(said);
      closeForm(prev.id);
      return null;
    }
    let opened = false;
    const out = change((c) => {
      const next = withScorecard(c, card);
      if (typeof next === "string") return next;
      if (firstSubmit && !next.debriefOpenedAt && debriefGate(next, plan).open) {
        opened = true;
        return { ...next, debriefOpenedAt: now };
      }
      return next;
    });
    if (out) return out;
    const name = cardName(card, stageName(card.stageId));
    let lockedNow = false;
    if (firstSubmit) {
      // The first submitted scorecard of a real candidate locks the plan, so
      // every candidate gets the same competencies and questions.
      if (!isExampleId(candidate.id) && !isLocked(plan)) {
        let locking = false;
        const lock = handle.write(plan.id, (p) => {
          // Locked meanwhile (another tab): nothing to write or log.
          if (isLocked(p)) return null;
          locking = true;
          return { ...p, lockedAt: now };
        });
        if (!lock && locking) {
          lockedNow = true;
          handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_LOCKED, { planId: plan.id });
        }
      }
      handle.log(plan.id, HIRING_KIT_ACTIONS.SCORECARD_SUBMITTED, {
        planId: plan.id,
        stageId: card.stageId,
        scored: scoredCount(card),
      });
    }
    const said = [
      submit
        ? prev?.submittedAt
          ? `Saved the changes to ${name}.`
          : `Submitted ${name}.`
        : `Saved ${name} as a draft.`,
      dropped > 0
        ? `Dropped ${countText(dropped, "score")} for ${dropped === 1 ? "a question" : "questions"} this stage no longer asks.`
        : "",
      lockedNow ? "The plan is now locked for scoring." : "",
      opened ? "Everyone has submitted, so the debrief is open." : "",
    ]
      .filter(Boolean)
      .join(" ");
    setNote(said);
    announce(said);
    closeForm(card.id);
    return null;
  };

  const removeCard = (card: HiringScorecard) => {
    const index = candidate.scorecards.findIndex((s) => s.id === card.id);
    const name = cardName(card, stageName(card.stageId));
    const out = change((c) => {
      // Checked on the stored candidate: the debrief may have opened in another tab.
      const kept = scorecardRemoveProblem(c, card);
      return kept ?? { ...c, scorecards: c.scorecards.filter((s) => s.id !== card.id) };
    });
    if (out) {
      setProblem(out);
      return;
    }
    // Written above; the toast only offers to put it back.
    undoable({
      id: `hiring-scorecard-${card.id}-${Date.now()}`,
      label: `Removed ${name}`,
      apply: () => {},
      revert: () => {
        // The same checks as adding a scorecard: the candidate may have
        // changed since (6 at most, one per interviewer and stage, the byte guard).
        const back = writeCandidates((list) =>
          withCandidateChanged(
            list,
            candidate.id,
            (c) => withScorecardRestored(c, card, index, stageName(card.stageId)),
            nowIso()
          )
        );
        // A submitted scorecard came back: the plan may have been unlocked meanwhile.
        if (back) undoRefused(name, back);
        else handle.relock([candidate.planId]);
      },
    });
    const rest = candidate.scorecards.filter((s) => s.id !== card.id);
    const next = rest[index] ?? rest[index - 1];
    focusSoon(() => (next ? editButton(next.id) : addRef.current));
  };

  const openDebrief = () => {
    const out = change((c) => (c.debriefOpenedAt ? c : { ...c, debriefOpenedAt: nowIso() }));
    setProblem(out);
    if (!out) focusSoon(() => debriefRef.current);
  };

  const decide = (outcome: CandidateOutcome, reason: string): string | null => {
    const out = change((c) => ({ ...c, decision: { outcome, reason, at: nowIso() } }));
    if (out) return out;
    handle.log(plan.id, HIRING_KIT_ACTIONS.DECISION_RECORDED, { planId: plan.id });
    announce(`Recorded the decision for ${candidate.label}.`);
    return null;
  };

  return (
    <section aria-labelledby={`hiring-candidate-${candidate.id}`} className="min-w-0 space-y-4">
      <Button type="button" variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        All candidates
      </Button>
      <div className="flex flex-wrap items-start gap-2">
        <h3
          id={`hiring-candidate-${candidate.id}`}
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 flex-1 basis-40 font-display text-lg text-text outline-none"
        >
          {candidate.label}
        </h3>
        {!editing && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 aria-hidden="true" />
            Remove candidate
          </Button>
        )}
      </div>

      {editing ? (
        <ScorecardForm
          ref={formRef}
          plan={plan}
          candidate={candidate}
          card={openCard}
          onSave={saveCard}
          onCancel={() => closeForm(editing.card?.id ?? null)}
          onDirtyChange={onScoringChange}
        />
      ) : (
        <>
          <Field label="Status" className="min-w-0 sm:max-w-xs">
            {(props) => (
              <select
                {...props}
                className={SELECT_CLASS}
                value={candidate.status}
                onChange={(e) => setStatus(e.target.value as CandidateStatus)}
              >
                {CANDIDATE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CANDIDATE_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {candidate.status === "hired" && (
            <p className="text-sm text-text">
              <Link
                href="/onboarding-tracker"
                className="inline-flex items-center text-accent underline underline-offset-2 pointer-coarse:min-h-11"
              >
                Plan their first weeks in the Onboarding Speed Tracker
              </Link>
              <span className="text-sub"> Nothing from the Hiring Kit goes there.</span>
            </p>
          )}

          <section aria-labelledby={`hiring-scorecards-${candidate.id}`} className="space-y-2">
            <h4
              id={`hiring-scorecards-${candidate.id}`}
              className="font-display text-base text-text"
            >
              Scorecards
            </h4>
            {candidate.scorecards.length === 0 ? (
              <p className="text-sm text-sub">
                No scorecard yet. Each interviewer fills in their own, alone.
              </p>
            ) : (
              <ul className="space-y-2">
                {candidate.scorecards.map((card) => {
                  const stage = stageName(card.stageId);
                  const name = cardName(card, stage);
                  return (
                    <li
                      key={card.id}
                      className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3"
                    >
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="text-sm text-text">
                          {stage} · {card.interviewer}
                        </p>
                        <p className="text-xs text-sub">
                          {card.submittedAt
                            ? `Submitted ${dayText(card.submittedAt)}${card.editedAfterSubmit ? ", changed after" : ""}`
                            : "Draft, not submitted"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-scorecard-edit={card.id}
                        aria-label={`${card.submittedAt ? "Edit" : "Continue"} ${name}`}
                        onClick={() => openForm(card)}
                      >
                        <Pencil aria-hidden="true" />
                        {card.submittedAt ? "Edit" : "Continue"}
                      </Button>
                      {!scorecardRemoveProblem(candidate, card) && (
                        <IconButton
                          label={`Remove ${name}`}
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => removeCard(card)}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {candidate.scorecards.some((card) => scorecardRemoveProblem(candidate, card)) && (
              <p className="text-xs text-sub">{SUBMITTED_SCORECARD_KEPT}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                ref={addRef}
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={room ? true : undefined}
                aria-describedby={room ? `hiring-scorecard-room-${candidate.id}` : undefined}
                onClick={() => {
                  if (!room) openForm(null);
                }}
              >
                <Plus aria-hidden="true" />
                Add a scorecard
              </Button>
              {room && (
                <span id={`hiring-scorecard-room-${candidate.id}`} className="text-xs text-sub">
                  {room}
                </span>
              )}
            </div>
          </section>

          {note && (
            <p className="flex min-w-0 items-start gap-1.5 text-sm text-text">
              <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
              <span className="min-w-0">{note}</span>
            </p>
          )}
          {problem && (
            <p role="status" className="text-sm text-warning">
              {problem}
            </p>
          )}

          <DebriefPanel
            ref={debriefRef}
            plan={plan}
            candidate={candidate}
            onOpen={openDebrief}
            onDecide={decide}
          />
        </>
      )}
    </section>
  );
});
