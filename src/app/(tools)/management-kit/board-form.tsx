"use client";

/**
 * A delegation board's form, for New board and Edit board: its title, what
 * it is for, and the leader's and the team's role labels (Manager and Team
 * unless named). Nothing saves until `validateBoard` passes; focus starts
 * in the title.
 */

import { useEffect, useState } from "react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { validateBoard, type BoardDraft, type BoardField } from "@/lib/management-kit/model";
import { MANAGEMENT_KIT_MAX, TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";

export function BoardForm({
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial: BoardDraft;
  submitLabel: string;
  /** `opened` is what the form started from. */
  onSave: (values: BoardDraft, opened: BoardDraft) => void;
  onCancel: () => void;
}) {
  const [opened] = useState(initial);
  const form = useItemForm<BoardDraft, BoardDraft, BoardField>({
    initial,
    validate: validateBoard,
    onSave: (values) => onSave(values, opened),
    resetOnSave: false,
  });
  useEffect(() => {
    form.formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [form.formRef]);
  return (
    <ItemForm form={form} submitLabel={submitLabel} onCancel={onCancel}>
      <div className="grid min-w-0 gap-3">
        <Field label="Title" error={form.errors.title} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={form.draft.title}
              maxLength={TOOL_TEXT_MAX.short}
              placeholder="e.g. Checkout squad and its manager"
              onChange={(e) => form.update({ title: e.target.value })}
            />
          )}
        </Field>
        <Field label="What this board is for" error={form.errors.note} className="min-w-0">
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={form.draft.note}
              maxLength={MANAGEMENT_KIT_MAX.boardNote}
              placeholder="e.g. who decides what now we own checkout"
              onChange={(e) => form.update({ note: e.target.value })}
            />
          )}
        </Field>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field
            label="Leader"
            hint="A role, such as Product Owner or team lead"
            error={form.errors.leader}
            className="min-w-0"
          >
            {(props) => (
              <Input
                {...props}
                value={form.draft.leader}
                maxLength={MANAGEMENT_KIT_MAX.party}
                onChange={(e) => form.update({ leader: e.target.value })}
              />
            )}
          </Field>
          <Field label="Team" error={form.errors.team} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={form.draft.team}
                maxLength={MANAGEMENT_KIT_MAX.party}
                onChange={(e) => form.update({ team: e.target.value })}
              />
            )}
          </Field>
        </div>
      </div>
    </ItemForm>
  );
}
