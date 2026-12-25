"use client";

/**
 * `NumCell` is a numeric input that doesn't snap mid-edit — it holds a local
 * string draft so intermediate states like "" or "1." don't get rewritten by
 * clamping, committing on blur/Enter and reverting on invalid input: text
 * that isn't a number ("5-", which the browser reports as an empty box) or a
 * number under the minimum leaves the saved one as it was. The Velocity
 * Summary's typed numbers use it.
 *
 * With `zeroAsBlank`, 0 shows as an empty field (its placeholder says what
 * that means) and an emptied field commits 0: in the review's typed numbers
 * 0 is a field nobody filled in, never "0 points done".
 */

import { useEffect, useState, type ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const shown = (v: number, zeroAsBlank: boolean) => (zeroAsBlank && v === 0 ? "" : String(v));

export function NumCell({
  value,
  onCommit,
  min = 0,
  max,
  className,
  id,
  ariaLabel,
  zeroAsBlank = false,
  placeholder,
}: {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  className?: string;
  id?: string;
  ariaLabel?: string;
  zeroAsBlank?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(() => shown(value, zeroAsBlank));
  useEffect(() => setDraft(shown(value, zeroAsBlank)), [value, zeroAsBlank]);
  const commit = (el: HTMLInputElement) => {
    const n = Number(draft);
    if (el.validity?.badInput) {
      // The draft reads "" already, so React sees no change to a blank value:
      // the box is put back by hand.
      el.value = shown(value, zeroAsBlank);
      setDraft(shown(value, zeroAsBlank));
    } else if (Number.isFinite(n) && n >= min) {
      const next = Math.min(max ?? Infinity, n);
      onCommit(next);
      // Show what was kept (a clamped value, or a typed 0 as the blank it
      // means) even when it equals the stored one and no new value arrives.
      setDraft(shown(next, zeroAsBlank));
    } else {
      setDraft(shown(value, zeroAsBlank));
    }
  };
  return (
    <Input
      id={id}
      type="number"
      min={min}
      max={max}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={className}
      aria-label={ariaLabel}
    />
  );
}

/** A sprint is held in 2000 to 2099: "0026" is a year typed short ("26"). */
const yearProblem = (day: string) => (day && !/^20\d\d-/.test(day) ? "Check the year." : null);

/**
 * The review's date. A date still being typed, or whose year is a typo,
 * stays in the box and saves nothing: with a part missing the browser reports
 * it as blank, and leaving the box there cleared the saved date without a
 * word. Leaving the box says what to fix (the Release Planner's rule).
 */
export function ReviewDateField({
  label,
  hint,
  value,
  onCommit,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** The stored day, "YYYY-MM-DD", or "" for none. */
  value: string;
  onCommit: (day: string) => void;
  className?: string;
}) {
  // What the box holds while it can't be saved; null while it shows `value`.
  const [held, setHeld] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A saved date (Undo, another tab) replaces what was held.
  useEffect(() => {
    setHeld(null);
    setError(null);
  }, [value]);
  return (
    <Field label={label} hint={hint} error={error ?? undefined} className={className}>
      {(props) => (
        <Input
          {...props}
          type="date"
          value={held ?? value}
          onChange={(e) => {
            const day = e.target.value;
            if (yearProblem(day) || (!day && e.currentTarget.validity?.badInput)) {
              setHeld(day);
              return;
            }
            setHeld(null);
            setError(null);
            onCommit(day);
          }}
          onBlur={(e) => {
            // Half a date typed where none was saved is blank before and after,
            // with no change event: the box itself says so.
            if (e.currentTarget.validity?.badInput) {
              setError("Finish the date, or clear it.");
              return;
            }
            setError(held ? yearProblem(held) : null);
            if (held === "") {
              // Its last part was cleared: again no change event.
              setHeld(null);
              onCommit("");
            }
          }}
        />
      )}
    </Field>
  );
}
