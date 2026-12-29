"use client";

/**
 * A question's form, for all five kinds: one right answer, several right
 * answers, true or false, put in order (written in the right order; players
 * see it shuffled) and a poll (no right answer; it plays only live). The
 * right answer is marked beside each option. Nothing is saved until the
 * engine's rules pass, each worded on the field it is about.
 */

import { useId, useRef } from "react";
import { Plus, X } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TRUE_FALSE_OPTIONS } from "@/lib/quiz/bank";
import { optionLetter } from "@/lib/quiz/game";
import { QUIZ_CAPS, type QuizItemKind } from "@/lib/quiz/limits";
import {
  QUIZ_FORM_KINDS,
  QUIZ_KIND_LABEL,
  blankQuestion,
  validateQuizQuestion,
  type QuestionDraft,
  type QuestionField,
  type QuestionValues,
} from "@/lib/quiz-tool/form";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { KIND_PICTURES, PickedPicture } from "./pictures";
import { SELECT_CLASS } from "./select-class";

/** The draft after a change of kind: true or false brings its two options, leaving it brings blanks. */
export function withKind(d: QuestionDraft, kind: QuizItemKind): QuestionDraft {
  if (kind === d.kind) return d;
  if (kind === "truefalse") return { ...d, kind, options: [...TRUE_FALSE_OPTIONS], answer: [] };
  const options = d.kind === "truefalse" ? ["", "", ""] : d.options;
  const answer =
    kind === "single" ? d.answer.slice(0, 1) : kind === "multi" ? d.answer.slice() : [];
  return { ...d, kind, options, answer };
}

/** The draft without option `i`: later options move up, and so do their marks. */
export function withoutOption(d: QuestionDraft, i: number): QuestionDraft {
  return {
    ...d,
    options: d.options.filter((_, j) => j !== i),
    answer: d.answer.filter((a) => a !== i).map((a) => (a > i ? a - 1 : a)),
  };
}

export function QuestionForm({
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial?: QuestionDraft;
  submitLabel: string;
  onSave: (values: QuestionValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<QuestionDraft, QuestionValues, QuestionField>({
    initial: initial ?? blankQuestion(),
    validate: validateQuizQuestion,
    onSave: (values) => onSave(values),
    follow: initial !== undefined,
  });
  const { draft, errors, update } = form;
  const id = useId();
  const optionsRef = useRef<HTMLOListElement>(null);
  const addOptionRef = useRef<HTMLButtonElement>(null);
  const graded = draft.kind === "single" || draft.kind === "multi" || draft.kind === "truefalse";
  const fixed = draft.kind === "truefalse";
  const shown = fixed ? [...TRUE_FALSE_OPTIONS] : draft.options;

  const mark = (i: number, on: boolean) => {
    if (draft.kind === "multi") {
      const set = new Set(draft.answer);
      if (on) set.add(i);
      else set.delete(i);
      update({ answer: Array.from(set).sort((a, b) => a - b) });
    } else {
      update({ answer: on ? [i] : [] });
    }
  };

  return (
    <ItemForm form={form} submitLabel={submitLabel} onCancel={onCancel}>
      <PickedPicture drawing={KIND_PICTURES[draft.kind]}>
        <Field label="Kind of question" error={errors.kind}>
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={draft.kind}
              onChange={(e) => form.update(withKind(draft, e.target.value as QuizItemKind))}
            >
              {QUIZ_FORM_KINDS.map((k) => (
                <option key={k} value={k}>
                  {QUIZ_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </PickedPicture>
      <Field label="Question" error={errors.prompt} required>
        {(control) => (
          <Textarea
            {...control}
            value={draft.prompt}
            rows={2}
            maxLength={QUIZ_CAPS.prompt}
            placeholder="e.g. Who reviews our code?"
            onChange={(e) => update({ prompt: e.target.value })}
          />
        )}
      </Field>

      <fieldset
        className="min-w-0 space-y-2"
        aria-describedby={errors.options || errors.answer ? `${id}-error` : `${id}-hint`}
      >
        <legend className="text-sm text-text">Options</legend>
        <p id={`${id}-hint`} className="text-xs text-sub">
          {draft.kind === "single" && "Mark the one right answer."}
          {draft.kind === "multi" && "Mark every right answer, and leave at least one wrong."}
          {draft.kind === "truefalse" && "Mark whether the statement is true or false."}
          {draft.kind === "order" &&
            "Write the options in the right order, first to last. Players see them shuffled."}
          {draft.kind === "poll" && "A poll has no right answer. Polls play only in a live quiz."}
        </p>
        <ol ref={optionsRef} className="min-w-0 space-y-2">
          {shown.map((text, i) => {
            const letter = optionLetter(i);
            const right = draft.answer.includes(i);
            return (
              <li key={i} className="flex min-w-0 flex-wrap items-center gap-2">
                {graded && (
                  <label
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 text-sm text-text pointer-coarse:min-h-11 pointer-coarse:min-w-11",
                      right && "font-medium"
                    )}
                  >
                    <input
                      type={draft.kind === "multi" ? "checkbox" : "radio"}
                      name={`${id}-right`}
                      checked={right}
                      onChange={(e) => mark(i, e.target.checked)}
                      aria-label={`Right answer: option ${letter}${text.trim() ? `, ${text.trim()}` : ""}`}
                      aria-invalid={errors.answer && i === 0 ? true : undefined}
                      className="h-4 w-4 accent-accent"
                    />
                    <span aria-hidden="true">Right</span>
                  </label>
                )}
                {fixed ? (
                  <span className="min-w-0 flex-1 basis-40 text-sm text-text">
                    {letter}. {text}
                  </span>
                ) : (
                  <Input
                    value={text}
                    maxLength={QUIZ_CAPS.option}
                    aria-label={`Option ${letter}`}
                    aria-invalid={errors.options ? true : undefined}
                    placeholder={i === 0 ? "e.g. Someone who didn't write it" : undefined}
                    className="min-w-0 flex-1 basis-40"
                    onChange={(e) =>
                      update({
                        options: draft.options.map((o, j) => (j === i ? e.target.value : o)),
                      })
                    }
                  />
                )}
                {!fixed && draft.options.length > QUIZ_CAPS.minOptions && (
                  <Button
                    type="button"
                    variant="danger-ghost"
                    size="icon"
                    aria-label={`Remove option ${letter}`}
                    data-remove-row
                    onClick={(e) =>
                      removeFocusedRow(
                        e.currentTarget,
                        () => update(withoutOption(draft, i)),
                        () => addOptionRef.current
                      )
                    }
                  >
                    <X aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
        {!fixed && draft.options.length < QUIZ_CAPS.maxOptions && (
          <Button
            ref={addOptionRef}
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              update({ options: [...draft.options, ""] });
              // The button goes with the last option there is room for: on to its box.
              focusSoon(
                () =>
                  addOptionRef.current ??
                  optionsRef.current?.querySelector<HTMLElement>("li:last-child input:not([type])")
              );
            }}
          >
            <Plus aria-hidden="true" />
            Add an option
          </Button>
        )}
        {(errors.options || errors.answer) && (
          <p id={`${id}-error`} className="text-xs text-danger" role="alert">
            {errors.options ?? errors.answer}
          </p>
        )}
      </fieldset>

      <Field label="Why it's right (optional)" error={errors.explain}>
        {(control) => (
          <Textarea
            {...control}
            value={draft.explain}
            rows={2}
            maxLength={QUIZ_CAPS.explain}
            placeholder="e.g. It catches what the writer can't see"
            onChange={(e) => update({ explain: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Topics (optional)"
        hint={`Separate them with commas, up to ${QUIZ_CAPS.tags}. Practice can pick questions by topic.`}
        error={errors.tags}
      >
        {(control) => (
          <Input
            {...control}
            value={draft.tags}
            placeholder="e.g. Reviews, Quality"
            onChange={(e) => update({ tags: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}
