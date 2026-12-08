"use client";

import { forwardRef } from "react";
import { Plus } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  HIRING_MAX,
  HIRING_TEMPLATE_CHOICE,
  validateHiringPlan,
  type PlanDraft,
  type PlanValues,
} from "@/lib/hiring/model";
import { HIRING_ROLE_TEMPLATES } from "@/lib/stores/workspace-types";
import { SELECT_CLASS } from "./fields";

const EMPTY: PlanDraft = { role: "", template: "scrum-master", summary: "" };

/**
 * Start a plan: the role (required), a template (its competencies come in
 * at weight 2) or Start blank, and an optional summary.
 */
export const StartForm = forwardRef<
  HTMLInputElement,
  { onSave: (values: PlanValues) => void; onCancel?: () => void }
>(function StartForm({ onSave, onCancel }, ref) {
  const form = useItemForm<PlanDraft, PlanValues, keyof PlanDraft>({
    initial: EMPTY,
    validate: validateHiringPlan,
    onSave,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm
      form={form}
      submitLabel="Start the plan"
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="rounded-lg border border-border bg-card p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Role" error={errors.role} required className="min-w-0">
          {(props) => (
            <Input
              {...props}
              ref={ref}
              value={draft.role}
              maxLength={HIRING_MAX.role}
              autoComplete="off"
              placeholder="e.g. Scrum Master, payments team"
              onChange={(e) => update({ role: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Template"
          error={errors.template}
          hint="A template brings its competencies, each with why it matters and what weak and strong answers look like."
          className="min-w-0"
        >
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={draft.template}
              onChange={(e) => update({ template: e.target.value as PlanDraft["template"] })}
            >
              {HIRING_ROLE_TEMPLATES.map((t) => (
                <option key={t} value={t}>
                  {HIRING_TEMPLATE_CHOICE[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field
        label="Summary"
        error={errors.summary}
        hint="Optional: the team and what the role is for."
      >
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            value={draft.summary}
            maxLength={HIRING_MAX.summary}
            placeholder="e.g. A team of six shipping payments"
            onChange={(e) => update({ summary: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
});
