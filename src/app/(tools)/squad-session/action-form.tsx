"use client";

import { useEffect, useState } from "react";
import { ItemForm, useItemForm, type ItemFormState } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { validateAction, type ActionDraft, type SquadAction } from "./store";

/** The two boxes of an action, the same when it's added and when it's put right. */
export function ActionFields({ form }: { form: ItemFormState<ActionDraft, keyof ActionDraft> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
      <Field label="What will the team do?" error={form.errors.title} required>
        {(control) => (
          <Input
            {...control}
            value={form.draft.title}
            onChange={(e) => form.update({ title: e.target.value })}
          />
        )}
      </Field>
      <Field label="Who owns it?" error={form.errors.owner}>
        {(control) => (
          <Input
            {...control}
            value={form.draft.owner}
            onChange={(e) => form.update({ owner: e.target.value })}
          />
        )}
      </Field>
    </div>
  );
}

/** An agreed action put right in its own row: Enter saves, Escape cancels. */
export function ActionEditForm({
  action,
  onSave,
  onCancel,
}: {
  action: SquadAction;
  /** `opened` is what the form started from, so only what changed is written. */
  onSave: (values: ActionDraft, opened: ActionDraft) => void;
  onCancel: () => void;
}) {
  const [opened] = useState<ActionDraft>({ title: action.title, owner: action.owner });
  const form = useItemForm<ActionDraft, ActionDraft, keyof ActionDraft>({
    initial: opened,
    validate: validateAction,
    onSave: (values) => onSave(values, opened),
    resetOnSave: false,
  });
  useEffect(() => {
    form.formRef.current?.querySelector<HTMLElement>("input")?.focus();
  }, [form.formRef]);
  return (
    <div role="group" aria-label={`Edit ${action.title}`} className="w-full min-w-0">
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <ActionFields form={form} />
      </ItemForm>
    </div>
  );
}
