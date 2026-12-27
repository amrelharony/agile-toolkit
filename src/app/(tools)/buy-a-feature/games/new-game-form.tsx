"use client";

import { useEffect } from "react";
import { Plus } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useClientToday } from "@/hooks/use-client-today";
import { useDraftDay } from "@/hooks/use-today";
import {
  PRODUCT_GAME_ONE,
  PRODUCT_QUESTION_MAX,
  PRODUCT_TITLE_MAX,
  aYearOn,
  isCalendarDay,
  lookBackQuestion,
} from "@/lib/buy-a-feature/product-games";
import type { ProductGameKind } from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";

export interface NewGameDraft {
  title: string;
  date: string;
  question: string;
  /** The question was typed, so a change of product or day leaves it alone. */
  questionTyped: boolean;
}

export interface NewGameValues {
  title: string;
  date?: string;
  question?: string;
}

type Key = "title" | "date" | "question";

/**
 * A new game needs its product (the title); a look-back also needs a day
 * after today to look back from, and a question (the template's unless
 * typed). Nothing is started until it passes.
 */
export function validateNewGame(
  kind: ProductGameKind,
  d: NewGameDraft,
  today: string
): Validation<NewGameValues, Key> {
  const errors: Partial<Record<Key, string>> = {};
  const title = d.title.replace(/\s+/g, " ").trim();
  if (!title) errors.title = "Name the product.";
  else if (title.length > PRODUCT_TITLE_MAX) {
    errors.title = `Keep it to ${PRODUCT_TITLE_MAX} characters or fewer.`;
  }
  if (kind !== "future") {
    return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: { title } };
  }
  if (!isCalendarDay(d.date)) errors.date = "Pick the day to look back from.";
  else if (today && d.date <= today) errors.date = "Pick a day after today.";
  const question = d.question.replace(/\s+/g, " ").trim();
  if (question.length > PRODUCT_QUESTION_MAX) {
    errors.question = `Keep it to ${PRODUCT_QUESTION_MAX} characters or fewer.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: { title, date: d.date, question: question || lookBackQuestion(title, d.date) },
  };
}

/** "New feature tree" and the like: the product, and for a look-back its day and question. */
export function NewGameForm({
  kind,
  onStart,
  onCancel,
}: {
  kind: ProductGameKind;
  onStart: (values: NewGameValues) => void;
  onCancel?: () => void;
}) {
  const today = useClientToday();
  // A look-back starts a year on from today (empty while the page prerenders).
  const yearOn = today ? aYearOn(today) : "";
  const form = useItemForm<NewGameDraft, NewGameValues, Key>({
    initial: () => ({ title: "", date: yearOn, question: "", questionTyped: false }),
    validate: (d) => validateNewGame(kind, d, today),
    onSave: (v) => onStart(v),
  });
  const { draft, update, errors } = form;

  // Filled once today is known, never refilled whenever the box is empty: it
  // reads empty while a part is half typed, and the rest of the day would
  // land in the wrong parts.
  useDraftDay(form, "date", yearOn);
  // The template's question follows the product and the day until it is typed.
  useEffect(() => {
    if (kind !== "future" || draft.questionTyped) return;
    const next = draft.title.trim() ? lookBackQuestion(draft.title, draft.date) : "";
    if (next !== draft.question) update({ question: next });
  }, [kind, draft.title, draft.date, draft.question, draft.questionTyped, update]);

  return (
    <ItemForm
      form={form}
      submitLabel={`Start the ${PRODUCT_GAME_ONE[kind]}`}
      submitIcon={<Plus aria-hidden="true" />}
      onCancel={onCancel}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Product" hint="What the game is about." error={errors.title}>
          {(props) => (
            <Input
              {...props}
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="e.g. Checkout app"
            />
          )}
        </Field>
        {kind === "future" && (
          <Field label="Look back from" hint="A day in the future." error={errors.date}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={draft.date}
                onChange={(e) => update({ date: e.target.value })}
              />
            )}
          </Field>
        )}
        {kind === "future" && (
          <Field
            label="Question"
            hint="Ours names the product and the day. Change it if you like."
            error={errors.question}
            className="sm:col-span-2"
          >
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={draft.question}
                maxLength={PRODUCT_QUESTION_MAX + 20}
                onChange={(e) => update({ question: e.target.value, questionTyped: true })}
              />
            )}
          </Field>
        )}
      </div>
    </ItemForm>
  );
}
