"use client";

import { forwardRef, useMemo, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { AmrBeside } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { apartText, debriefGate, debriefOf, meanText } from "@/lib/hiring/candidates/debrief";
import {
  CANDIDATE_MAX,
  CANDIDATE_OUTCOMES,
  CANDIDATE_OUTCOME_LABEL,
  NOT_ASKED,
  countText,
  dayText,
  interviewerKey,
  validateDecision,
  type CandidateOutcome,
  type DecisionDraft,
  type HiringCandidate,
} from "@/lib/hiring/candidates/model";
import { HIRING_DEBRIEF_REMINDERS } from "@/lib/hiring/model";
import { TALK_FIRST } from "@/lib/ink/drawings/options/hiring-kit";
import { AMR_HIDDEN_UNTIL_REVEAL } from "@/lib/mascot/pictures/hidden-until-reveal";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { Weights } from "../hiring-art";
import { PanelScale, PivotMark } from "./panel-scale";

const OUTCOME_OPTIONS = CANDIDATE_OUTCOMES.map((o) => ({
  value: o,
  label: CANDIDATE_OUTCOME_LABEL[o],
}));

/** "Sam (Panel interview) and Priya (Team chat)". */
function waitingFor(missing: { interviewer: string; stage: string }[]): string {
  const names = missing.map((m) => `${m.interviewer} (${m.stage})`);
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * A candidate's debrief. Until it opens it says who hasn't submitted, with
 * "Open the debrief anyway"; it opens by itself once everyone on the
 * stages the candidate went through has submitted. Open, it shows the
 * three reminders, the weighted evidence (a summary, never a verdict), and
 * per competency each interviewer's mean, the panel mean and the evidence
 * notes, the furthest apart first ("Talk about this first" at more than a
 * point, a quieter line at one); then the decision, hire or no hire, with why.
 */
export const DebriefPanel = forwardRef<
  HTMLHeadingElement,
  {
    plan: HiringPlan;
    candidate: HiringCandidate;
    onOpen: () => void;
    onDecide: (outcome: CandidateOutcome, reason: string) => string | null;
  }
>(function DebriefPanel({ plan, candidate, onOpen, onDecide }, headingRef) {
  const gate = useMemo(() => debriefGate(candidate, plan), [candidate, plan]);
  const opened = Boolean(candidate.debriefOpenedAt);
  const id = `hiring-debrief-${candidate.id}`;

  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3 border-t border-border pt-4">
      <h4
        id={id}
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-base text-text outline-none"
      >
        Debrief
      </h4>
      {!opened && gate.submitted === 0 && (
        <AmrBeside picture={AMR_HIDDEN_UNTIL_REVEAL}>
          <p className="text-sm text-sub">
            No scorecard is submitted yet. The debrief opens once every interviewer has submitted.
          </p>
        </AmrBeside>
      )}
      {!opened && gate.submitted > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <AmrBeside picture={AMR_HIDDEN_UNTIL_REVEAL} className="min-w-0 flex-1 basis-56">
            {gate.open ? (
              <p className="text-sm text-text">Everyone has submitted.</p>
            ) : (
              <p className="text-sm text-text">Waiting for {waitingFor(gate.missing)}.</p>
            )}
          </AmrBeside>
          <Button type="button" variant="outline" size="sm" onClick={onOpen}>
            <MessagesSquare aria-hidden="true" />
            {gate.open ? "Open the debrief" : "Open the debrief anyway"}
          </Button>
        </div>
      )}
      {opened && (
        <DebriefBody plan={plan} candidate={candidate} missing={gate.missing} onDecide={onDecide} />
      )}
    </section>
  );
});

function DebriefBody({
  plan,
  candidate,
  missing,
  onDecide,
}: {
  plan: HiringPlan;
  candidate: HiringCandidate;
  missing: { interviewer: string; stage: string }[];
  onDecide: (outcome: CandidateOutcome, reason: string) => string | null;
}) {
  const debrief = useMemo(() => debriefOf(candidate, plan), [candidate, plan]);
  const { weighted } = debrief;
  return (
    <div className="space-y-4">
      {missing.length > 0 && (
        <p className="text-sm text-warning">
          Still waiting for {waitingFor(missing)}: their scores aren&apos;t in yet.
        </p>
      )}
      <ul className="ink-points space-y-1 text-sm text-text">
        {HIRING_DEBRIEF_REMINDERS.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="text-sm text-text">
        {weighted.value === null ? (
          "Nothing is scored yet."
        ) : (
          <>
            <span className="font-semibold">
              Weighted evidence: {meanText(weighted.value)} of 4
            </span>
            <span className="text-sub">
              {" "}
              · {weighted.scored} of {countText(weighted.of, "competency", "competencies")} scored.
              A summary of the scores, not a verdict.
            </span>
          </>
        )}
      </p>
      {weighted.value !== null && (
        <Meter value={weighted.value} max={4} places={4} fill="bg-info" className="max-w-xs" />
      )}
      {debrief.competencies.some((row) => row.spread > 0) && (
        <p className="text-sm text-sub">The ones you&apos;re furthest apart on come first.</p>
      )}
      <ul className="space-y-3">
        {debrief.competencies.map((row) => (
          <li
            key={row.competency.id}
            className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h5 className="min-w-0 flex-1 basis-40 font-medium text-text">
                {row.competency.name}
              </h5>
              <span className="flex items-center gap-1.5 text-xs text-sub">
                <Weights count={row.competency.weight} />
                weight {row.competency.weight} of 3
              </span>
              {row.talkFirst && <InkArt drawing={TALK_FIRST} still className="h-7 w-7 shrink-0" />}
              {row.talkFirst && (
                <span className="rounded border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs text-text">
                  Talk about this first: {meanText(row.spread)} points apart
                </span>
              )}
              {apartText(row) && <span className="text-xs text-text">{apartText(row)}</span>}
            </div>
            {row.panel === null ? (
              <p className="text-sm text-sub">Nobody scored this.</p>
            ) : (
              <div className="text-sm text-text">
                <PanelScale scores={row.interviewers} panel={row.panel} />
                <p className="mt-1">
                  <PivotMark className="mr-1.5 inline-block align-[-0.05em]" />
                  <span className="text-sub">Panel: </span>
                  {meanText(row.panel)}
                </p>
                <ul className="mt-1 flex min-w-0 flex-wrap gap-x-4 gap-y-1">
                  {row.interviewers.map((i) => (
                    <li key={i.interviewer} className="min-w-0">
                      {i.interviewer}: {meanText(i.mean)}
                      {i.edited ? " (changed after submitting)" : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {row.notes.length > 0 && (
              <ul aria-label={`Evidence for ${row.competency.name}`} className="space-y-1 text-sm">
                {row.notes.map((n) => {
                  // The same interviewer on the same question in two stages:
                  // name the stage, so the two notes can be told apart.
                  const twice = row.notes.some(
                    (o) =>
                      o !== n &&
                      o.questionId === n.questionId &&
                      interviewerKey(o.interviewer) === interviewerKey(n.interviewer)
                  );
                  const stage = twice
                    ? (plan.stages.find((s) => s.id === n.stageId)?.name ?? null)
                    : null;
                  return (
                    <li key={`${n.cardId}-${n.questionId}`} className="min-w-0 text-text">
                      <span className="text-sub">
                        {n.interviewer}
                        {stage ? ` (${stage})` : ""}, question {n.number},{" "}
                        {n.score !== null ? `scored ${n.score}` : NOT_ASKED.toLowerCase()}:
                      </span>{" "}
                      {n.note}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <Decision candidate={candidate} onDecide={onDecide} />
    </div>
  );
}

function Decision({
  candidate,
  onDecide,
}: {
  candidate: HiringCandidate;
  onDecide: (outcome: CandidateOutcome, reason: string) => string | null;
}) {
  const decision = candidate.decision;
  const [changing, setChanging] = useState(false);

  if (decision && !changing) {
    return (
      <div className="ink-box min-w-0 space-y-2 p-3">
        <p className="border-b border-border pb-2 text-sm text-text">
          {/* The same ink whichever way it went. */}
          <span className="ink-stamp mr-2 text-text">
            Decision: {CANDIDATE_OUTCOME_LABEL[decision.outcome]}
          </span>
          <span className="text-sub">, recorded {dayText(decision.at)}.</span>
        </p>
        <p className="whitespace-pre-line text-sm text-text">{decision.reason}</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-decision-change={candidate.id}
          onClick={() => {
            setChanging(true);
            setTimeout(
              () =>
                (
                  document.querySelector<HTMLElement>(
                    '[data-decision-form] [role="radio"][aria-checked="true"]'
                  ) ?? document.querySelector<HTMLElement>('[data-decision-form] [role="radio"]')
                )?.focus(),
              0
            );
          }}
        >
          Change decision
        </Button>
      </div>
    );
  }
  return (
    <DecisionForm
      key={changing ? "change" : "new"}
      initial={decision ? { outcome: decision.outcome, reason: decision.reason } : null}
      onCancel={
        decision
          ? () => {
              setChanging(false);
              setTimeout(
                () =>
                  document
                    .querySelector<HTMLElement>(`[data-decision-change="${candidate.id}"]`)
                    ?.focus(),
                0
              );
            }
          : undefined
      }
      onSave={(outcome, reason) => {
        const out = onDecide(outcome, reason);
        if (out) return out;
        setChanging(false);
        setTimeout(
          () =>
            document
              .querySelector<HTMLElement>(`[data-decision-change="${candidate.id}"]`)
              ?.focus(),
          0
        );
        return null;
      }}
    />
  );
}

function DecisionForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: DecisionDraft | null;
  onSave: (outcome: CandidateOutcome, reason: string) => string | null;
  onCancel?: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const form = useItemForm<
    DecisionDraft,
    { outcome: CandidateOutcome; reason: string },
    keyof DecisionDraft
  >({
    initial: () => initial ?? { outcome: null, reason: "" },
    validate: validateDecision,
    onSave: (values) => setProblem(onSave(values.outcome, values.reason)),
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm
      form={form}
      submitLabel="Record decision"
      onCancel={onCancel}
      className="rounded-lg border border-border bg-surface p-3"
    >
      <div
        className="flex min-w-0 flex-col gap-1.5"
        data-decision-form=""
        data-scale-invalid={errors.outcome ? "true" : undefined}
      >
        <span className="text-sm text-text" aria-hidden="true">
          Decision
        </span>
        <ToggleGroup
          label="Decision"
          options={OUTCOME_OPTIONS}
          value={draft.outcome}
          onValueChange={(outcome) => update({ outcome })}
          aria-describedby={errors.outcome ? "hiring-decision-error" : undefined}
        />
        {errors.outcome && (
          <p id="hiring-decision-error" className="text-xs text-danger">
            {errors.outcome}
          </p>
        )}
      </div>
      <Field
        label="Why, in terms of the competencies"
        error={errors.reason}
        required
        hint={`Up to ${CANDIDATE_MAX.reason} characters.`}
        className="min-w-0"
      >
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            value={draft.reason}
            maxLength={CANDIDATE_MAX.reason}
            placeholder="e.g. Strong on facilitation and coaching"
            onChange={(e) => update({ reason: e.target.value })}
          />
        )}
      </Field>
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </ItemForm>
  );
}
