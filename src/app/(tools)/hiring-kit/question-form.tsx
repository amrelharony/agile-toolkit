"use client";

import { forwardRef, useState, type Ref } from "react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { questionFlags } from "@/lib/hiring/flags";
import {
  HIRING_KIND_LABEL,
  HIRING_MAX,
  validateQuestion,
  type QuestionDraft,
  type QuestionValues,
} from "@/lib/hiring/model";
import { HIRING_QUESTION_KINDS, type HiringQuestion } from "@/lib/stores/workspace-types";
import { SELECT_CLASS } from "./fields";
import { FlagList } from "./flag-list";

const EMPTY: QuestionDraft = { text: "", kind: "past", lookFor: "", followUps: "" };

const draftOf = (q: HiringQuestion): QuestionDraft => ({
  text: q.text,
  kind: q.kind,
  lookFor: q.lookFor.join("\n"),
  followUps: (q.followUps ?? []).join("\n"),
});

/**
 * Write or change a question: its words (with the question checks shown as
 * they're typed), its kind, what to listen for and the follow-ups. On a
 * locked plan only the follow-ups can change, so only they show. A new
 * question's form empties once it is added; `onSave` returning false (the
 * write was refused) keeps what was typed.
 */
export const QuestionForm = forwardRef<
  HTMLTextAreaElement,
  {
    current?: HiringQuestion;
    locked: boolean;
    submitLabel: string;
    /**
     * `opened` is the question as the form opened on it. False when the save
     * was refused: the form keeps the draft.
     */
    onSave: (values: QuestionValues, opened?: HiringQuestion) => boolean | void;
    onCancel?: () => void;
  }
>(function QuestionForm({ current, locked, submitLabel, onSave, onCancel }, ref) {
  const [opened] = useState(current);
  const form = useItemForm<QuestionDraft, QuestionValues, keyof QuestionDraft>({
    initial: current ? draftOf(current) : EMPTY,
    validate: validateQuestion,
    onSave: (values) => {
      if (onSave(values, opened) !== false && !current) form.reset();
    },
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  const flags = draft.text.trim() ? questionFlags(draft.text) : [];
  return (
    <ItemForm
      form={form}
      submitLabel={submitLabel}
      onCancel={onCancel}
      className="rounded-lg border border-border bg-surface p-3"
    >
      {!locked && (
        <>
          <Field label="Question" error={errors.text} required className="min-w-0">
            {(props) => (
              <Textarea
                {...props}
                ref={ref as Ref<HTMLTextAreaElement>}
                rows={2}
                value={draft.text}
                maxLength={HIRING_MAX.question}
                placeholder="e.g. Tell me about a time…"
                onChange={(e) => update({ text: e.target.value })}
              />
            )}
          </Field>
          {flags.length > 0 && <FlagList flags={flags} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Kind" error={errors.kind} className="min-w-0">
              {(props) => (
                <select
                  {...props}
                  className={SELECT_CLASS}
                  value={draft.kind}
                  onChange={(e) => update({ kind: e.target.value as QuestionDraft["kind"] })}
                >
                  {HIRING_QUESTION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {HIRING_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field
              label="What to listen for"
              error={errors.lookFor}
              required
              hint={`One per line, up to ${HIRING_MAX.lookFors}.`}
              className="min-w-0"
            >
              {(props) => (
                <Textarea
                  {...props}
                  rows={3}
                  value={draft.lookFor}
                  placeholder="e.g. Changed the format"
                  onChange={(e) => update({ lookFor: e.target.value })}
                />
              )}
            </Field>
          </div>
        </>
      )}
      <Field
        label="Follow-ups"
        error={errors.followUps}
        hint={`Optional, one per line, up to ${HIRING_MAX.followUps}.`}
        className="min-w-0"
      >
        {(props) => (
          <Textarea
            {...props}
            ref={locked ? (ref as Ref<HTMLTextAreaElement>) : undefined}
            rows={2}
            value={draft.followUps}
            placeholder="e.g. How did you know it helped?"
            onChange={(e) => update({ followUps: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
});
