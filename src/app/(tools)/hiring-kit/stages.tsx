"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PeoplePicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { newStageId } from "@/lib/hiring/ids";
import {
  HIRING_MAX,
  plural,
  questionsOf,
  restoreStage,
  stageRoomProblem,
  stageWarnings,
  validateStage,
  withStage,
  withStageChanged,
  withoutStage,
  type RemovedStage,
  type StageDraft,
  type StageValues,
} from "@/lib/hiring/model";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import type { HiringPlan, HiringStage } from "@/lib/stores/workspace-types";
import { InterviewerBadges, MinutesMark, StageStop } from "./hiring-art";
import type { HiringHandle } from "./hiring-handle";

const focusSoon = (find: () => HTMLElement | null | undefined) =>
  setTimeout(() => find()?.focus(), 0);

/**
 * The interview stages: each with its minutes, interviewers (teammates,
 * picked from the team list without adding anyone to it) and the questions
 * it asks (12 at most), with the warnings: a competency no stage asks
 * about, under 3 minutes a question, a stage with nobody. On a locked plan
 * a stage's name, minutes and interviewers still change; which stages
 * there are and their questions don't.
 */
export function StagesSection({
  plan,
  locked,
  handle,
}: {
  plan: HiringPlan;
  locked: boolean;
  handle: HiringHandle;
}) {
  const announce = useAnnounce();
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const warnings = stageWarnings(plan);
  const room = stageRoomProblem(plan);

  return (
    <section ref={sectionRef} aria-labelledby="hiring-stages" className="space-y-3">
      <h3 id="hiring-stages" className="font-display text-base text-text">
        Interview stages
      </h3>
      {plan.stages.length === 0 && (
        <p className="text-sm text-sub">
          No stage yet. Add one for each interview, with its interviewers and questions.
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="space-y-1" aria-label="Stage warnings">
          {warnings.map((w) => (
            <li key={w} className="flex min-w-0 items-start gap-1.5 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{w}</span>
            </li>
          ))}
        </ul>
      )}
      {/* One way through, a stop for each interview. */}
      <ul className="space-y-5 pl-3.5">
        {plan.stages.map((s, i) => (
          <StageCard
            key={s.id}
            index={i}
            last={i === plan.stages.length - 1}
            plan={plan}
            stage={s}
            locked={locked}
            handle={handle}
            onRemoved={() =>
              focusSoon(() => {
                const next = plan.stages[i + 1] ?? plan.stages[i - 1];
                return next
                  ? document.querySelector<HTMLElement>(`[data-stage-edit="${next.id}"]`)
                  : addRef.current;
              })
            }
          />
        ))}
      </ul>
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
      {!locked &&
        (adding && !room ? (
          <div data-new-stage="">
            <StageForm
              plan={plan}
              locked={false}
              submitLabel="Add stage"
              onSave={(values) => {
                const out = handle.write(plan.id, (p) => withStage(p, values, newStageId()));
                setProblem(out);
                if (out) return;
                handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
                announce(`Added ${values.name}.`);
                setAdding(false);
                focusSoon(() => addRef.current);
              }}
              onCancel={() => {
                setAdding(false);
                focusSoon(() => addRef.current);
              }}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              ref={addRef}
              type="button"
              variant="outline"
              size="sm"
              aria-disabled={room ? true : undefined}
              aria-describedby={room ? "hiring-stage-room" : undefined}
              onClick={() => {
                if (room) return;
                setAdding(true);
                focusSoon(() => sectionRef.current?.querySelector("[data-new-stage] input"));
              }}
            >
              <Plus aria-hidden="true" />
              Add a stage
            </Button>
            {room && (
              <span id="hiring-stage-room" className="text-xs text-sub">
                {room}
              </span>
            )}
          </div>
        ))}
    </section>
  );
}

function StageCard({
  index,
  last,
  plan,
  stage: s,
  locked,
  handle,
  onRemoved,
}: {
  index: number;
  last: boolean;
  plan: HiringPlan;
  stage: HiringStage;
  locked: boolean;
  handle: HiringHandle;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const numbers = new Map(plan.questions.map((q, i) => [q.id, i + 1]));

  const remove = () => {
    let removed: RemovedStage | null = null;
    const out = handle.undoable({
      planId: plan.id,
      id: `hiring-stage-${s.id}-${Date.now()}`,
      label: `Removed ${s.name}`,
      change: (p) => {
        const r = withoutStage(p, s.id);
        if (!r) return null;
        removed = r.removed;
        return r.plan;
      },
      revert: (p) => (removed ? restoreStage(p, removed) : p),
    });
    if (out) {
      setProblem(out);
      return;
    }
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    onRemoved();
  };

  return (
    <li className="ink-box relative min-w-0 space-y-2 p-3 pl-6">
      <StageStop index={index} last={last} />
      <div className="flex flex-wrap items-center gap-2">
        <h4
          // On a phone the dial took the pencil's place on this line.
          className={`min-w-0 flex-1 font-medium text-text ${locked ? "basis-28" : "basis-40"}`}
        >
          {s.name}
        </h4>
        <span className="flex items-center gap-1.5 text-xs text-sub">
          <MinutesMark minutes={s.minutes} />
          {plural(s.minutes, "minute")}
        </span>
        <span className="flex items-center">
          <IconButton
            ref={editRef}
            data-stage-edit={s.id}
            label={`Edit ${s.name}`}
            icon={<Pencil aria-hidden="true" />}
            onClick={() => setEditing((v) => !v)}
          />
          {!locked && (
            <IconButton
              label={`Remove ${s.name}`}
              icon={<Trash2 aria-hidden="true" />}
              onClick={remove}
            />
          )}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <InterviewerBadges names={s.interviewers} />
        <p className="min-w-0 text-sm text-text">
          <span className="text-sub">Interviewers: </span>
          {s.interviewers.length > 0 ? s.interviewers.join(", ") : "none yet"}
        </p>
      </div>
      <p className="text-sm text-text">
        <span className="text-sub">Questions: </span>
        {s.questionIds.length > 0
          ? s.questionIds.map((id, i) => (
              <span key={id}>
                {i > 0 && <span className="sr-only">, </span>}
                <span className="mr-1 inline-block min-w-6 rounded-t-md border border-b-2 border-text/70 bg-surface px-1 text-center text-xs font-semibold leading-5">
                  {numbers.get(id)}
                </span>
              </span>
            ))
          : "none yet"}
      </p>
      {editing && (
        <StageForm
          plan={plan}
          current={s}
          locked={locked}
          submitLabel="Save"
          onSave={(values) => {
            const out = handle.write(plan.id, (p) => withStageChanged(p, s.id, values, s));
            setProblem(out);
            if (out) return;
            handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
            setEditing(false);
            focusSoon(() => editRef.current);
          }}
          onCancel={() => {
            setEditing(false);
            focusSoon(() => editRef.current);
          }}
        />
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </li>
  );
}

const draftOf = (s?: HiringStage): StageDraft => ({
  name: s?.name ?? "",
  minutes: String(s?.minutes ?? 60),
  interviewers: [...(s?.interviewers ?? [])],
  questionIds: [...(s?.questionIds ?? [])],
});

function StageForm({
  plan,
  current,
  locked,
  submitLabel,
  onSave,
  onCancel,
}: {
  plan: HiringPlan;
  current?: HiringStage;
  locked: boolean;
  submitLabel: string;
  onSave: (values: StageValues) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<StageDraft, StageValues, keyof StageDraft>({
    initial: () => draftOf(current),
    validate: (d) => validateStage(d, plan),
    onSave,
    resetOnSave: !current,
  });
  const { draft, update, errors } = form;
  const picked = new Set(draft.questionIds);
  const full = picked.size >= HIRING_MAX.stageQuestions;
  const numbers = new Map(plan.questions.map((q, i) => [q.id, i + 1]));
  const toggle = (id: string) =>
    update({
      questionIds: picked.has(id)
        ? draft.questionIds.filter((q) => q !== id)
        : [...draft.questionIds, id],
    });
  return (
    <ItemForm
      form={form}
      submitLabel={submitLabel}
      onCancel={onCancel}
      className="rounded-lg border border-border bg-surface p-3"
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <Field label="Stage" error={errors.name} required className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={draft.name}
              maxLength={HIRING_MAX.stageName}
              autoComplete="off"
              placeholder="e.g. Panel interview"
              onChange={(e) => update({ name: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Minutes"
          error={errors.minutes}
          required
          hint={`${HIRING_MAX.minutesMin} to ${HIRING_MAX.minutesMax}.`}
          className="min-w-0"
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={HIRING_MAX.minutesMin}
              max={HIRING_MAX.minutesMax}
              value={draft.minutes}
              onChange={(e) => update({ minutes: e.target.value })}
            />
          )}
        </Field>
      </div>
      <PeoplePicker
        label="Interviewers"
        values={draft.interviewers}
        onChange={(names) =>
          update({
            interviewers: names
              .map((n) => n.slice(0, HIRING_MAX.interviewer))
              .slice(0, HIRING_MAX.interviewers),
          })
        }
        error={errors.interviewers}
        hint={`Up to ${HIRING_MAX.interviewers} teammates.`}
        placeholder="e.g. Sam"
        offerAddToRoster={false}
        hideExamples
      />
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm text-text">Questions this stage asks</legend>
        <p className="text-xs text-sub">
          {locked
            ? "Fixed while the plan has scores."
            : `Up to ${HIRING_MAX.stageQuestions}; ${picked.size} picked.`}
        </p>
        {plan.questions.length === 0 && (
          <p className="text-sm text-sub">The plan has no questions yet.</p>
        )}
        {plan.competencies.map((c) => {
          const qs = questionsOf(plan, c.id);
          if (qs.length === 0) return null;
          return (
            <div key={c.id} className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-sub">{c.name}</p>
              {qs.map((q) => {
                const checked = picked.has(q.id);
                return (
                  <label
                    key={q.id}
                    className="flex min-w-0 cursor-pointer items-start gap-2 text-sm pointer-coarse:min-h-11"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-accent"
                      checked={checked}
                      disabled={locked || (!checked && full)}
                      onChange={() => toggle(q.id)}
                    />
                    <span className="min-w-0">
                      <span className="font-semibold">Question {numbers.get(q.id)}:</span> {q.text}
                    </span>
                  </label>
                );
              })}
            </div>
          );
        })}
        {errors.questionIds && <p className="text-xs text-destructive">{errors.questionIds}</p>}
      </fieldset>
    </ItemForm>
  );
}
