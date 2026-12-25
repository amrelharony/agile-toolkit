"use client";

import { forwardRef, useState, type Ref } from "react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  HIRING_MAX,
  validateCompetency,
  type CompetencyDraft,
  type CompetencyValues,
} from "@/lib/hiring/model";
import type { HiringCompetency } from "@/lib/stores/workspace-types";

/** The weight choices: how much a competency counts. */
export const WEIGHT_OPTIONS = [
  { value: 1 as const, label: "1", description: "Nice to have" },
  { value: 2 as const, label: "2", description: "Important" },
  { value: 3 as const, label: "3", description: "Essential" },
];

const EMPTY: CompetencyDraft = { name: "", why: "", weight: 2, low: "", high: "" };

/** A competency's values as a draft. */
export const competencyDraft = (c: HiringCompetency): CompetencyDraft => ({
  name: c.name,
  why: c.why ?? "",
  weight: c.weight,
  low: c.low ?? "",
  high: c.high ?? "",
});

/**
 * Add or change a competency: its name, why it matters, and what weak and
 * strong answers look like, with its weight when it is new (a saved one's
 * weight is the card's toggle). On a locked plan only why it matters can
 * change, so only that field shows. A new competency's form empties once it
 * is added; `onSave` returning false (the write was refused) keeps the draft.
 */
export const CompetencyForm = forwardRef<
  HTMLInputElement | HTMLTextAreaElement,
  {
    /** The competency being changed; none for a new one. */
    current?: HiringCompetency;
    /** The plan's other competencies, for a name taken. */
    others: readonly HiringCompetency[];
    locked: boolean;
    submitLabel: string;
    /**
     * `opened` is the competency as the form opened on it. False when the
     * save was refused: the form keeps the draft.
     */
    onSave: (values: CompetencyValues, opened?: HiringCompetency) => boolean | void;
    onCancel?: () => void;
  }
>(function CompetencyForm({ current, others, locked, submitLabel, onSave, onCancel }, ref) {
  const [opened] = useState(current);
  const form = useItemForm<CompetencyDraft, CompetencyValues, keyof CompetencyDraft>({
    initial: current ? competencyDraft(current) : EMPTY,
    validate: (d) => validateCompetency(d, others),
    onSave: (values) => {
      if (onSave(values, opened) !== false && !current) form.reset();
    },
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm
      form={form}
      submitLabel={submitLabel}
      onCancel={onCancel}
      className="rounded-lg border border-border bg-surface p-3"
    >
      {!locked && (
        <Field label="Competency" error={errors.name} required className="min-w-0">
          {(props) => (
            <Input
              {...props}
              ref={ref as Ref<HTMLInputElement>}
              value={draft.name}
              maxLength={HIRING_MAX.competencyName}
              autoComplete="off"
              placeholder="e.g. Facilitation"
              onChange={(e) => update({ name: e.target.value })}
            />
          )}
        </Field>
      )}
      <Field label="Why it matters" error={errors.why} className="min-w-0">
        {(props) => (
          <Textarea
            {...props}
            ref={locked ? (ref as Ref<HTMLTextAreaElement>) : undefined}
            rows={2}
            value={draft.why}
            maxLength={HIRING_MAX.why}
            placeholder="e.g. The team's events need a steady hand"
            onChange={(e) => update({ why: e.target.value })}
          />
        )}
      </Field>
      {!locked && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="What a weak answer looks like" error={errors.low} className="min-w-0">
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={draft.low}
                maxLength={HIRING_MAX.line}
                placeholder="e.g. Sticks to the agenda"
                onChange={(e) => update({ low: e.target.value })}
              />
            )}
          </Field>
          <Field label="What a strong answer looks like" error={errors.high} className="min-w-0">
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={draft.high}
                maxLength={HIRING_MAX.line}
                placeholder="e.g. Changes the format to help the room"
                onChange={(e) => update({ high: e.target.value })}
              />
            )}
          </Field>
        </div>
      )}
      {!current && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm text-text">Weight</span>
          <ToggleGroup
            label="Weight"
            options={WEIGHT_OPTIONS}
            value={draft.weight}
            onValueChange={(weight) => update({ weight })}
          />
        </div>
      )}
    </ItemForm>
  );
});
