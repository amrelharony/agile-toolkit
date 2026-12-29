"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { InkCircle } from "@/components/ink/ink-circle";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { focusBeside } from "@/lib/utils/focus-soon";
import type { Validation } from "@/lib/utils/form";
import { toast } from "@/lib/utils/toast";
import type { Criterion } from "./store";

interface CriterionDraft {
  label: string;
  description: string;
}

type CriterionField = "label";

const EMPTY: CriterionDraft = { label: "", description: "" };

/** A new criterion needs a label, and one the list doesn't have already. */
export function validateCriterion(
  draft: CriterionDraft,
  criteria: readonly Criterion[]
): Validation<{ label: string; description?: string }, CriterionField> {
  const label = draft.label.trim();
  if (!label) return { ok: false, errors: { label: "Enter the criterion." } };
  const key = label.toLowerCase();
  if (criteria.some((c) => c.label.trim().toLowerCase() === key)) {
    return { ok: false, errors: { label: "That criterion is already on the list." } };
  }
  const description = draft.description.trim();
  return { ok: true, values: { label, ...(description ? { description } : {}) } };
}

/**
 * The Definition of Ready: the one editable list of criteria. Each is
 * edited in place, deleted with Undo, and added through a form that saves
 * nothing until the criterion has a label (no "New criterion" rows).
 */
export function CriteriaList({
  criteria,
  onAdd,
  onEdit,
  onRemove,
}: {
  criteria: readonly Criterion[];
  onAdd: (label: string, description?: string) => void;
  onEdit: (id: string, label: string, description: string) => void;
  onRemove: (criterion: Criterion) => void;
}) {
  const form = useItemForm<CriterionDraft, { label: string; description?: string }, CriterionField>(
    {
      initial: EMPTY,
      validate: (d) => validateCriterion(d, criteria),
      onSave: (v) => onAdd(v.label, v.description),
    }
  );

  return (
    <div className="space-y-4">
      {criteria.length === 0 ? (
        <p className="text-sm text-sub">
          No criteria yet. Add the checks a story must pass before the team takes it into a sprint.
        </p>
      ) : (
        <ol
          aria-label="Definition of Ready criteria"
          className="taped mt-1.5 divide-y divide-rule rounded-[4px_7px_5px_8px] border-[1.5px] border-text/70 bg-card"
        >
          {criteria.map((c, i) => (
            <CriterionRow
              key={c.id}
              criterion={c}
              index={i}
              onEdit={(label, description) => {
                // A rename meets the add form's rule: no two criteria alike.
                // The editor closes on save, so a clash keeps the old name and says why.
                const check = validateCriterion(
                  { label, description },
                  criteria.filter((x) => x.id !== c.id)
                );
                if (!check.ok) {
                  toast.error(`“${label.trim()}” is already on the list.`, {
                    description: `The criterion keeps its name, “${c.label}”.`,
                  });
                  return;
                }
                onEdit(c.id, check.values.label, check.values.description ?? "");
              }}
              onRemove={(row) => {
                focusBeside(row, () => form.formRef.current?.querySelector<HTMLElement>("input"));
                onRemove(c);
              }}
            />
          ))}
        </ol>
      )}

      {/* Disabled until hydration: text typed earlier would be lost. */}
      <ReadyFieldset>
        <ItemForm
          form={form}
          submitLabel="Add criterion"
          submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          className="border-t border-border pt-4"
        >
          <Field label="New criterion" error={form.errors.label} required>
            {(props) => (
              <Input
                {...props}
                value={form.draft.label}
                onChange={(e) => form.update({ label: e.target.value })}
                placeholder="e.g. Test data identified"
              />
            )}
          </Field>
          <Field label="Description" hint="Optional: what counts as passing.">
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={form.draft.description}
                onChange={(e) => form.update({ description: e.target.value })}
                className="resize-none text-sm"
              />
            )}
          </Field>
        </ItemForm>
      </ReadyFieldset>
    </div>
  );
}

function CriterionRow({
  criterion,
  index,
  onEdit,
  onRemove,
}: {
  criterion: Criterion;
  index: number;
  onEdit: (label: string, description: string) => void;
  /** Gets the row that goes with it. */
  onRemove: (row: Element | null) => void;
}) {
  const edit = useInlineEdit();
  return (
    <li className="flex items-start gap-2 px-2 py-2 sm:gap-3 sm:px-3">
      <InkCircle seed={index + 1} decorative className="mt-1 font-data font-medium text-sub">
        {index + 1}
      </InkCircle>
      {edit.editing ? (
        <InlineItemEditor
          label={`Edit ${criterion.label}`}
          title={criterion.label}
          description={criterion.description}
          withDescription
          titleLabel="Criterion"
          descriptionLabel="Criterion description"
          className="flex-1"
          onDone={(next, opts) => {
            if (next) onEdit(next.title, next.description ?? "");
            edit.stop(opts);
          }}
        />
      ) : (
        <>
          <div className="min-w-0 flex-1 py-2">
            <p className="break-words text-sm text-text">{criterion.label}</p>
            {criterion.description && (
              <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-sub">
                {criterion.description}
              </p>
            )}
          </div>
          <span className="flex shrink-0 items-center">
            <IconButton
              ref={edit.triggerRef}
              label={`Edit ${criterion.label}`}
              icon={<Pencil className="h-4 w-4" />}
              className="text-sub hover:text-text"
              onClick={edit.start}
            />
            <IconButton
              label={`Delete ${criterion.label}`}
              icon={<Trash2 className="h-4 w-4" />}
              className="text-sub hover:text-danger"
              onClick={(e) => onRemove(e.currentTarget.closest("li"))}
            />
          </span>
        </>
      )}
    </li>
  );
}
