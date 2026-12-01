"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { Validation } from "@/lib/utils/form";

interface Draft {
  text: string;
}

/**
 * One line of text, checked before it is saved: blank is an error, so is
 * a line past `max`, and so is whatever `problem` says (a branch the tree
 * has already). Nothing reaches `onSave` until it passes.
 */
export function validateText(
  d: Draft,
  opts: { max: number; blank: string; problem?: (text: string) => string | null }
): Validation<{ text: string }, "text"> {
  const text = d.text.replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, errors: { text: opts.blank } };
  if (text.length > opts.max) {
    return { ok: false, errors: { text: `Keep it to ${opts.max} characters or fewer.` } };
  }
  const problem = opts.problem?.(text);
  if (problem) return { ok: false, errors: { text: problem } };
  return { ok: true, values: { text } };
}

/**
 * A one-field form: "Add idea", "Add branch", "Rename" and the like. The
 * store's own refusal (`onSave` returning a sentence) shows under the
 * field and keeps what was typed; an edit form (with `onCancel`) takes
 * focus when it opens, since the button that opened it is gone.
 */
export function TextForm({
  label,
  hideLabel,
  placeholder,
  hint,
  submitLabel,
  submitIcon,
  max,
  blank,
  problem,
  initial = "",
  onSave,
  onCancel,
  disabled,
  className,
}: {
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  hint?: ReactNode;
  submitLabel: string;
  submitIcon?: ReactNode;
  max: number;
  /** The error for a blank line ("Write the idea."). */
  blank: string;
  problem?: (text: string) => string | null;
  initial?: string;
  /** Save a valid line; return a sentence when the store refused it. */
  onSave: (text: string) => string | null | void;
  onCancel?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  // The store's last refusal, until the line changes.
  const [refused, setRefused] = useState<string | null>(null);
  const form = useItemForm<Draft, { text: string }, "text">({
    initial: { text: initial },
    validate: (d) => validateText(d, { max, blank, problem }),
    onSave: (v) => {
      const said = onSave(v.text);
      const no = typeof said === "string" && said ? said : null;
      setRefused(no);
      // Kept as typed when the store refused it (the sentence shows instead);
      // an add form empties for the next line.
      if (!no && !onCancel) form.reset();
    },
    resetOnSave: false,
  });
  const { formRef } = form;
  useEffect(() => {
    if (onCancel) formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    // Only when an edit form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formRef]);
  return (
    <fieldset disabled={disabled} className={className ? `min-w-0 ${className}` : "min-w-0"}>
      <legend className="sr-only">{label}</legend>
      <ItemForm form={form} submitLabel={submitLabel} submitIcon={submitIcon} onCancel={onCancel}>
        <Field
          label={label}
          hideLabel={hideLabel}
          hint={hint}
          error={form.errors.text ?? refused ?? undefined}
        >
          {(props) => (
            <Input
              {...props}
              value={form.draft.text}
              maxLength={max + 20}
              onChange={(e) => {
                setRefused(null);
                form.update({ text: e.target.value });
              }}
              placeholder={placeholder}
            />
          )}
        </Field>
      </ItemForm>
    </fieldset>
  );
}
