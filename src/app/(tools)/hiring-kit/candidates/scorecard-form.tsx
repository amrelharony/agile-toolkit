"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CANDIDATE_MAX,
  draftChanged,
  draftFromScorecard,
  hasScorecardErrors,
  questionNumbers,
  scorecardProblems,
  stageQuestions,
  type HiringCandidate,
  type HiringScorecard,
  type ScoreChoice,
  type ScorecardDraft,
  type ScorecardErrors,
} from "@/lib/hiring/candidates/model";
import { useFollowedDraft } from "@/hooks/use-followed-draft";
import { EVIDENCE_FLAG_TEXT, evidenceFlags } from "@/lib/hiring/flags";
import { HIRING_SCORE_LABELS } from "@/lib/hiring/model";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { focusFirstInvalid } from "@/lib/utils/form";
import { SELECT_CLASS } from "../fields";
import { SCORE_ART, STRONG_ANSWER, WEAK_ANSWER } from "../hiring-art";
import { ScoreChoicePicker } from "./score-choice";

const NO_ERRORS: ScorecardErrors = { scores: {}, evidence: {} };

export interface ScorecardFormHandle {
  focus: () => void;
}

/**
 * One interviewer's scorecard for one stage, filled in alone: the other
 * scorecards stay hidden while it's open. A new card picks its stage and
 * interviewer (typed, or one of the stage's interviewers); then each of the
 * stage's questions with what to listen for, the competency's anchors and
 * the follow-ups, a score from 1 to 4 or "Not asked", and the evidence,
 * with the evidence check's flags under it (advisory, never blocking).
 *
 * "Save draft" keeps it unsubmitted; "Submit" needs a score or Not asked
 * for every question and evidence for every score. A submitted card saves
 * with "Save changes" (when a score or a note changed, the debrief marks it
 * changed after submitting).
 * On a stage with no question, Submit (or Save changes) is off and points
 * to the one line that says so. `onSave` returns null once saved, or why
 * not, which shows here.
 */
export const ScorecardForm = forwardRef<
  ScorecardFormHandle,
  {
    plan: HiringPlan;
    candidate: HiringCandidate;
    card: HiringScorecard | null;
    onSave: (draft: ScorecardDraft, submit: boolean) => string | null;
    onCancel: () => void;
    /**
     * Whether the form holds unsaved work (draftChanged against how it
     * opened); false again once it closes, so the page can ask before a
     * tab, plan or New plan would throw it away.
     */
    onDirtyChange?: (dirty: boolean) => void;
  }
>(function ScorecardForm({ plan, candidate, card, onSave, onCancel, onDirtyChange }, ref) {
  const [blank] = useState<ScorecardDraft>(() => ({
    stageId: plan.stages[0]?.id ?? "",
    interviewer: "",
    choices: {},
    evidence: {},
  }));
  // A card open on the phone too: the questions not answered here follow it.
  const initial = card ? draftFromScorecard(card, stageQuestions(plan, card.stageId)) : blank;
  const [draft, setDraft] = useFollowedDraft<ScorecardDraft>(initial);
  const dirty = draftChanged(initial, draft);
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  useEffect(() => {
    dirtyRef.current?.(dirty);
  }, [dirty]);
  useEffect(() => () => dirtyRef.current?.(false), []);
  const [mode, setMode] = useState<"draft" | "submit" | null>(null);
  const [tick, setTick] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const formErrorRef = useRef<HTMLParagraphElement>(null);
  const firstRef = useRef<HTMLElement | null>(null);
  useImperativeHandle(ref, () => ({ focus: () => firstRef.current?.focus() }), []);

  const stage = plan.stages.find((s) => s.id === draft.stageId) ?? null;
  const questions = useMemo(() => stageQuestions(plan, draft.stageId), [plan, draft.stageId]);
  const numbers = useMemo(() => questionNumbers(plan), [plan]);
  const competencies = useMemo(
    () => new Map(plan.competencies.map((c) => [c.id, c])),
    [plan.competencies]
  );
  const others = candidate.scorecards.filter((s) => s.id !== card?.id);
  const submitted = Boolean(card?.submittedAt);
  const errors = mode
    ? scorecardProblems(draft, questions, others, stage?.name ?? "this stage", mode)
    : NO_ERRORS;

  useEffect(() => {
    if (tick === 0) return;
    const root = formRef.current;
    // A field to fix takes focus; a refusal of the whole card (nothing
    // scored) has no field, so its line takes focus and is read out.
    if (root?.querySelector('[aria-invalid="true"], [data-scale-invalid="true"]')) {
      focusFirstInvalid(root);
    } else {
      formErrorRef.current?.focus();
    }
  }, [tick]);

  const update = (patch: Partial<ScorecardDraft>) => {
    setProblem(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const setChoice = (id: string, value: ScoreChoice) =>
    update({ choices: { ...draft.choices, [id]: value } });
  const setNote = (id: string, value: string) =>
    update({ evidence: { ...draft.evidence, [id]: value } });

  // A stage with no question (or one gone from the plan) can't be
  // submitted: Submit and Save changes are off, and the line above the
  // questions, which they point to, already says why.
  const noQuestions = questions.length === 0;
  const noQuestionsId = `hiring-scorecard-none-${candidate.id}`;

  const save = (submit: boolean) => {
    const asked = submit || submitted ? "submit" : "draft";
    if (asked === "submit" && noQuestions) return;
    const found = scorecardProblems(draft, questions, others, stage?.name ?? "this stage", asked);
    setMode(asked);
    if (hasScorecardErrors(found)) {
      setTick((t) => t + 1);
      return;
    }
    setProblem(onSave(draft, submit || submitted));
  };

  const name = draft.interviewer.trim();

  return (
    <form
      ref={formRef}
      noValidate
      aria-label={card ? `${card.interviewer}'s scorecard` : "New scorecard"}
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
      className="min-w-0 space-y-4 rounded-lg border border-border bg-surface p-3"
    >
      <p className="text-sm text-sub">
        Scoring alone: {candidate.label}&apos;s other scorecards stay hidden until you close this
        one.
      </p>

      {card ? (
        <h4
          ref={(el) => {
            firstRef.current = el;
          }}
          tabIndex={-1}
          className="font-medium text-text outline-none"
        >
          {stage?.name ?? "A stage no longer in the plan"} · {card.interviewer}
        </h4>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Stage" error={errors.stageId} required className="min-w-0">
            {(props) => (
              <select
                {...props}
                ref={(el) => {
                  firstRef.current = el;
                }}
                className={SELECT_CLASS}
                value={draft.stageId}
                onChange={(e) => update({ stageId: e.target.value })}
              >
                {plan.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="min-w-0 space-y-2">
            <Field label="Interviewer" error={errors.interviewer} required className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  value={draft.interviewer}
                  maxLength={CANDIDATE_MAX.interviewer}
                  autoComplete="off"
                  placeholder="e.g. Sam"
                  onChange={(e) => update({ interviewer: e.target.value })}
                />
              )}
            </Field>
            {stage && stage.interviewers.length > 0 && (
              <div
                role="group"
                aria-label={`Interviewers on ${stage.name}`}
                className="flex min-w-0 flex-wrap gap-1"
              >
                {stage.interviewers.map((n) => (
                  <Button
                    key={n}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto"
                    aria-pressed={name.toLowerCase() === n.trim().toLowerCase()}
                    onClick={() => update({ interviewer: n })}
                  >
                    {n}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="rounded-md border border-border bg-card px-3 py-2 text-xs text-sub">
        <p className="font-semibold text-text">Scoring guide</p>
        <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">
          {HIRING_SCORE_LABELS.map((s) => (
            <li key={s.value} className="flex min-w-0 items-center gap-1.5">
              <InkArt
                drawing={SCORE_ART[String(s.value) as ScoreChoice]}
                still
                className="h-7 w-7 shrink-0"
              />
              <span className="min-w-0">
                <span className="font-mono text-text">{s.value}</span> {s.label}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {noQuestions && (
        <p id={noQuestionsId} className="text-sm text-sub">
          {stage
            ? "This stage asks no question yet. Add its questions on the Plan tab."
            : "This scorecard's stage is no longer in the plan."}
        </p>
      )}

      <ol className="space-y-3">
        {questions.map((q) => {
          const n = numbers.get(q.id) ?? 0;
          const c = competencies.get(q.competencyId);
          const note = draft.evidence[q.id] ?? "";
          const flagged = evidenceFlags(note);
          return (
            <li
              key={q.id}
              className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3"
            >
              <p className="text-xs font-semibold text-sub">
                Question {n}
                {c ? ` · ${c.name}` : ""}
              </p>
              <p className="text-sm text-text">{q.text}</p>
              {q.lookFor.length > 0 && (
                <div className="min-w-0 text-sm">
                  <p className="text-xs text-sub">Listen for</p>
                  <ul className="ink-points space-y-0.5 text-text">
                    {q.lookFor.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              )}
              {q.followUps && q.followUps.length > 0 && (
                <div className="min-w-0 text-sm">
                  <p className="text-xs text-sub">Follow-ups</p>
                  <ul className="ink-points space-y-0.5 text-text">
                    {q.followUps.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              {c && (c.low || c.high) && (
                <dl className="grid min-w-0 gap-x-3 gap-y-1 text-xs sm:grid-cols-2">
                  {c.low && (
                    <div className="min-w-0">
                      <dt className="mb-1 text-sub">A weak answer</dt>
                      <dd className={WEAK_ANSWER} data-tail="left">
                        {c.low}
                      </dd>
                    </div>
                  )}
                  {c.high && (
                    <div className="min-w-0">
                      <dt className="mb-1 text-sub">A strong answer</dt>
                      <dd className={STRONG_ANSWER} data-tail="right">
                        {c.high}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              <ScoreChoicePicker
                label={`Score for question ${n}`}
                value={draft.choices[q.id]}
                onChange={(v) => setChoice(q.id, v)}
                error={errors.scores[q.id]}
              />
              <Field
                label={`Evidence for question ${n}`}
                error={errors.evidence[q.id]}
                hint="What they said or did."
                className="min-w-0"
              >
                {(props) => (
                  <Textarea
                    {...props}
                    rows={2}
                    value={note}
                    maxLength={CANDIDATE_MAX.evidence}
                    placeholder="e.g. Paused the meeting and asked each person"
                    onChange={(e) => setNote(q.id, e.target.value)}
                  />
                )}
              </Field>
              {flagged.length > 0 && (
                <p className="flex min-w-0 items-start gap-1.5 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    {EVIDENCE_FLAG_TEXT} <span className="font-semibold">Flagged:</span>{" "}
                    {flagged.join(", ")}.
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {errors.form && !noQuestions && (
        <p ref={formErrorRef} tabIndex={-1} className="text-sm text-danger outline-none">
          {errors.form}
        </p>
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {submitted ? (
          <Button
            type="submit"
            aria-disabled={noQuestions ? true : undefined}
            aria-describedby={noQuestions ? noQuestionsId : undefined}
          >
            Save changes
          </Button>
        ) : (
          <>
            <Button
              type="button"
              aria-disabled={noQuestions ? true : undefined}
              aria-describedby={noQuestions ? noQuestionsId : undefined}
              onClick={() => save(true)}
            >
              Submit
            </Button>
            <Button type="submit" variant="outline">
              Save draft
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
});
