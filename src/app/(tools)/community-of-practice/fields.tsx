"use client";

/**
 * The kit's small form pieces: a native select at the phone size (shrinking
 * only for a mouse at md+, as an Input does), wired to a Field's label.
 */

import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** A native select at the phone size, shrinking only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm";

export function SelectField<V extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  error,
  hideLabel,
  disabled,
  className,
}: {
  label: string;
  value: V | "";
  options: readonly { value: V | ""; label: string }[];
  onChange: (value: V) => void;
  hint?: string;
  error?: string;
  hideLabel?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      className={cn("min-w-0", className)}
    >
      {(props) => (
        <select
          {...props}
          className={SELECT_CLASS}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as V)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
