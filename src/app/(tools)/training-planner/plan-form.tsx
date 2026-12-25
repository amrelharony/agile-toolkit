"use client";

/**
 * A training plan's details, to start one or edit it: its title, who it's
 * for, the time you have, the next session's date and start time, up to six
 * objectives (each keeps its id, so the modules serving it still do after an
 * edit) and the community of practice it's for.
 */

import { useRef } from "react";
import { Plus, X } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TOOL_LIST_MAX, TRAINING_OBJECTIVE_MAX } from "@/lib/stores/workspace-types";
import {
  PLAN_MINUTES_MAX,
  PLAN_MINUTES_MIN,
  TRAINING_AUDIENCE_MAX,
  TRAINING_TITLE_MAX,
  newTrainingItemId,
  validateTrainingPlan,
  type TrainingPlanDraft,
  type TrainingPlanField,
  type TrainingPlanValues,
} from "@/lib/training/model";
import { followList, rowId } from "@/lib/utils/follow-list";
import { followUntouched } from "@/lib/utils/follow-untouched";
import { SELECT_CLASS } from "./fields";

export function PlanForm({
  initial,
  communities,
  submitLabel,
  onSave,
  onCancel,
  idPrefix,
}: {
  initial: TrainingPlanDraft;
  /** The real communities of practice, to say which one the plan is for. */
  communities: readonly { id: string; name: string }[];
  submitLabel: string;
  onSave: (values: TrainingPlanValues) => void;
  onCancel?: () => void;
  /** Keeps two forms' field ids apart. */
  idPrefix: string;
}) {
  /**
   * A community removed since counts as none, in the draft and in what's
   * saved, so the plan never keeps a dead id the select can't show or clear.
   */
  const live = (d: TrainingPlanDraft): TrainingPlanDraft =>
    d.communityId && !communities.some((c) => c.id === d.communityId)
      ? { ...d, communityId: "" }
      : d;
  const form = useItemForm<TrainingPlanDraft, TrainingPlanValues, TrainingPlanField>({
    initial: () => live({ ...initial, objectives: initial.objectives.map((o) => ({ ...o })) }),
    validate: (d) => validateTrainingPlan(live(d)),
    onSave,
    // Objective by objective: a save here must not take out one another device added.
    follow: (d, was, now) => ({
      ...followUntouched(d, was, now),
      objectives: followList(d.objectives, was.objectives, now.objectives, rowId),
    }),
  });
  const { draft, update, errors } = form;
  const listRef = useRef<HTMLOListElement>(null);
  const full = draft.objectives.length >= TOOL_LIST_MAX.trainingObjectives;
  const focusObjective = (index: number) =>
    setTimeout(() => {
      const inputs = listRef.current?.querySelectorAll<HTMLInputElement>("input");
      const target = inputs?.[Math.min(index, (inputs?.length ?? 1) - 1)];
      (target ?? document.getElementById(`${idPrefix}-add-objective`))?.focus();
    }, 0);

  const setObjective = (id: string, text: string) =>
    update({ objectives: draft.objectives.map((o) => (o.id === id ? { ...o, text } : o)) });
  const addObjective = () => {
    if (full) return;
    update({ objectives: [...draft.objectives, { id: newTrainingItemId(), text: "" }] });
    focusObjective(draft.objectives.length);
  };
  const removeObjective = (index: number) => {
    update({ objectives: draft.objectives.filter((_, i) => i !== index) });
    focusObjective(index);
  };

  return (
    <ItemForm form={form} submitLabel={submitLabel} onCancel={onCancel} className="space-y-4">
      <Field label="Title" error={errors.title} required>
        {(props) => (
          <Input
            {...props}
            value={draft.title}
            maxLength={TRAINING_TITLE_MAX}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="e.g. Scrum in a morning"
          />
        )}
      </Field>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Who it's for" error={errors.audience} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={draft.audience}
              maxLength={TRAINING_AUDIENCE_MAX}
              onChange={(e) => update({ audience: e.target.value })}
              placeholder="e.g. a new product team"
            />
          )}
        </Field>
        <Field
          label="The time you have (minutes)"
          hint={`${PLAN_MINUTES_MIN} to ${PLAN_MINUTES_MAX} minutes`}
          error={errors.minutes}
          className="min-w-0"
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={PLAN_MINUTES_MIN}
              max={PLAN_MINUTES_MAX}
              step={5}
              value={draft.minutes}
              onChange={(e) => update({ minutes: e.target.value })}
            />
          )}
        </Field>
        <Field label="Next session's date" error={errors.date} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              type="date"
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          )}
        </Field>
        <Field label="Start time" error={errors.startTime} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              type="time"
              value={draft.startTime}
              onChange={(e) => update({ startTime: e.target.value })}
            />
          )}
        </Field>
      </div>
      <fieldset className="min-w-0 space-y-2" data-invalid={errors.objectives ? "true" : undefined}>
        <legend className="text-sm font-medium text-text">
          Objectives ({draft.objectives.length} of {TOOL_LIST_MAX.trainingObjectives} at most)
        </legend>
        <p className="text-xs text-sub">What people can do by the end, one each.</p>
        {draft.objectives.length > 0 && (
          <ol ref={listRef} className="space-y-2">
            {draft.objectives.map((o, i) => (
              <li key={o.id} className="flex min-w-0 items-center gap-2">
                <Input
                  aria-label={`Objective ${i + 1}`}
                  value={o.text}
                  maxLength={TRAINING_OBJECTIVE_MAX}
                  onChange={(e) => setObjective(o.id, e.target.value)}
                  className="min-w-0 flex-1"
                  placeholder="e.g. Run a Daily Scrum on our own"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="min-touch-coarse shrink-0"
                  aria-label={`Remove objective ${i + 1}`}
                  onClick={() => removeObjective(i)}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ol>
        )}
        {errors.objectives && (
          <p role="alert" className="text-sm text-danger">
            {errors.objectives}
          </p>
        )}
        <Button
          id={`${idPrefix}-add-objective`}
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={full}
          onClick={addObjective}
        >
          <Plus aria-hidden="true" />
          Add an objective
        </Button>
      </fieldset>
      {communities.length > 0 && (
        <Field
          label="Community of practice"
          hint="Its open questions go to this community."
          className="max-w-md"
        >
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={live(draft).communityId}
              onChange={(e) => update({ communityId: e.target.value })}
            >
              <option value="">None</option>
              {communities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
    </ItemForm>
  );
}
