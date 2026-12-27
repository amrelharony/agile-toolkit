"use client";

/** A quiz's title and about text: a new quiz, or an edit of one. */

import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { validateQuiz, type QuizDraft, type QuizValues } from "@/lib/quiz-tool/form";

export function QuizForm({
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial?: QuizDraft;
  submitLabel: string;
  onSave: (values: QuizValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<QuizDraft, QuizValues>({
    initial: initial ?? { title: "", about: "" },
    validate: validateQuiz,
    onSave: (values) => onSave(values),
    follow: initial !== undefined,
  });
  return (
    <ItemForm form={form} submitLabel={submitLabel} onCancel={onCancel}>
      <Field label="Title" error={form.errors.title} required>
        {(control) => (
          <Input
            {...control}
            value={form.draft.title}
            maxLength={QUIZ_CAPS.title}
            placeholder="e.g. Our Definition of Done"
            onChange={(e) => form.update({ title: e.target.value })}
          />
        )}
      </Field>
      <Field label="About (optional)" error={form.errors.about}>
        {(control) => (
          <Textarea
            {...control}
            value={form.draft.about}
            maxLength={QUIZ_CAPS.about}
            rows={2}
            placeholder="e.g. For new joiners"
            onChange={(e) => form.update({ about: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}
