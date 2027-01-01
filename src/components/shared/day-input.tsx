"use client";

import { useEffect, useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { cn } from "@/lib/utils";
import { unreadableMessage } from "@/lib/utils/form";

export interface DayInputProps {
  /** The field's accessible name (the label is visually hidden). */
  label: string;
  /** The stored day, "YYYY-MM-DD", or "" for none. */
  value: string;
  /** Called with a day `validate` accepted, once the edit ends. */
  onCommit: (day: string) => void;
  /** A rejected complete day can be retried together with a related date edit. */
  onRejectedDay?: (day?: string) => void;
  /** Why a day can't be saved, or null. An emptied field arrives as "". */
  validate: (day: string) => string | null;
  /** The date picker's bounds; `validate` still checks a typed day. */
  min?: string;
  max?: string;
  /** A line under the field that also describes it. */
  hint?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
}

/**
 * A stored day edited in place, saved when the field is left or on Enter,
 * never on each change: typing a year passes through 0002, 0020 and 0202,
 * which each saved an edit (re-sorting the list, or briefly changing the
 * team's level) or cleared the field mid-typing. A day `validate` refuses
 * isn't saved: the stored one stays, and the reason shows under the field
 * (an alert, so it is announced) until the day is fixed. A day with a part
 * missing reads as "" to the page, the same as a cleared field: it is never
 * saved as one. Escape puts the stored day back.
 *
 * Used by the Maturity, ADKAR, Skills Matrix and Coaching Studio pages.
 */
export function DayInput({
  label,
  value,
  onCommit,
  onRejectedDay,
  validate,
  min,
  max,
  hint,
  disabled,
  className,
  inputClassName,
}: DayInputProps) {
  const [draft, setDraft] = useTypedDraft(value);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setError(null), [value, disabled]);
  // Closing the field drops a half-typed day: nobody could finish it there.
  useEffect(() => {
    if (disabled) setDraft(value);
  }, [disabled, value, setDraft]);

  const commit = (el: HTMLInputElement) => {
    if (el.validity?.badInput) {
      setError(validate("") ?? unreadableMessage(el));
      return;
    }
    if (draft === value) {
      setError(null);
      return;
    }
    const why = validate(draft);
    setError(why);
    onRejectedDay?.(why ? draft : undefined);
    if (!why) onCommit(draft);
  };

  return (
    <Field
      label={label}
      hideLabel
      hint={hint}
      error={error ?? undefined}
      className={cn("gap-1", className)}
    >
      {(props) => (
        <Input
          {...props}
          type="date"
          min={min}
          max={max}
          disabled={disabled}
          className={inputClassName}
          value={draft}
          onChange={(e) => {
            onRejectedDay?.();
            setDraft(e.target.value);
            // Once refused, the message follows the typing, so a fixed day clears it.
            if (error) setError(e.target.value === value ? null : validate(e.target.value));
          }}
          onBlur={(e) => commit(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(e.currentTarget);
            } else if (e.key === "Escape") {
              e.preventDefault();
              // A half-typed day over an empty one leaves the draft at "": React sees no
              // change, so the box is put back by hand.
              onRejectedDay?.();
              e.currentTarget.value = value;
              setDraft(value);
              setError(null);
            }
          }}
        />
      )}
    </Field>
  );
}
