"use client";

/**
 * A prioritization method's inputs as form controls, from the method
 * registry's own definition (lib/prioritization/methods): each scale is a
 * ScalePicker with its meanings and a Clear, a number a labelled input, a
 * choice a segmented control, a date a date input and a person the roster
 * PersonPicker. Nothing starts filled in: an unset input is blank until
 * picked, and an off-scale value a row already held stays on offer as
 * "Custom".
 *
 * The method tools' add and edit forms (MethodTool) and the hub's row
 * editor use it, so the same input reads the same everywhere.
 */

import { useEffect, useId, useRef } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, focusFirstOption } from "@/components/ui/toggle-group";
import { ScalePicker } from "@/components/shared/scale-picker";
import { PersonPicker } from "@/components/team/person-picker";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import type { FormErrors } from "@/lib/utils/form";
import { toNumber } from "@/lib/prioritization/methods/fields";
import type { MethodInput, PrioritizationMethod, Values } from "@/lib/prioritization/methods";

/** What a tool draws an input with. The input's words, roles and keys stay as they are. */
export interface MethodInputArt {
  /** What a scale measures, before its label. */
  label?: InkDrawing;
  /** A picture for every option, by its id or its step's value: they become tiles. */
  options?: Readonly<Record<string, InkDrawing>>;
  /** How the options are laid out, e.g. "grid grid-cols-2 sm:grid-cols-4". */
  optionsClassName?: string;
  /** Print what each option of a choice means under its word (tiles only). */
  showMeanings?: boolean;
}

export interface MethodInputsProps {
  method: PrioritizationMethod;
  /** The draft, by input key; undefined = not set. Number inputs hold what was typed. */
  draft: Values;
  update: (patch: Values) => void;
  errors: FormErrors<string>;
  /** Off-scale values the stored row held, kept on offer as "Custom". */
  custom?: Values;
  size?: "sm" | "md";
  /** Only these inputs, in this order (default: every input of the method). */
  only?: readonly string[];
  /** Labels to use instead of the method's (a tool's own wording). */
  labels?: Readonly<Record<string, string>>;
  /**
   * Mark the inputs the method requires (default true). False for a form
   * where every input may be left blank: the hub's score editor, where a
   * blank method saves as Not scored.
   */
  requiredCue?: boolean;
  /** Drawings, by input key. */
  art?: Readonly<Record<string, MethodInputArt>>;
  className?: string;
}

const formatFor = (input: MethodInput): ((v: number) => string) =>
  input.kind === "scale" && input.format === "pct"
    ? (v) => `${v}%`
    : input.kind === "scale" && input.format === "x"
      ? (v) => `${v}x`
      : String;

/** The inputs to render, in order, each as this draft asks it (`forDraft`). */
function shown(method: PrioritizationMethod, draft: Values, only?: readonly string[]) {
  const byKey = new Map(method.inputs.map((i) => [i.key, i]));
  const inputs = only ? only.map((k) => byKey.get(k)) : method.inputs;
  return inputs
    .map((i) => (i?.forDraft ? i.forDraft(draft) : i))
    .filter((i): i is MethodInput => !!i);
}

export function MethodInputs({
  method,
  draft,
  update,
  errors,
  custom,
  size = "md",
  only,
  labels,
  requiredCue = true,
  art,
  className,
}: MethodInputsProps) {
  return (
    <div className={cn("grid grid-cols-1 gap-4", className)}>
      {shown(method, draft, only).map((input) => (
        <MethodInputControl
          key={input.key}
          input={input}
          label={labels?.[input.key] ?? input.label}
          value={draft[input.key]}
          custom={custom?.[input.key]}
          error={errors[input.key]}
          size={size}
          required={requiredCue && !input.optional}
          art={art?.[input.key]}
          onChange={(v) => update({ [input.key]: v })}
        />
      ))}
    </div>
  );
}

/** One input as its control. */
export function MethodInputControl({
  input,
  label = input.label,
  value,
  custom,
  error,
  size = "md",
  required = !input.optional,
  art,
  onChange,
}: {
  input: MethodInput;
  label?: string;
  value: number | string | undefined;
  custom?: number | string | undefined;
  error?: string;
  size?: "sm" | "md";
  /** Marked required (default: unless the method's input is optional). */
  required?: boolean;
  art?: MethodInputArt;
  onChange: (value: number | string | undefined) => void;
}) {
  switch (input.kind) {
    case "scale":
      return (
        <ScalePicker
          className="@container"
          label={label}
          art={art?.label}
          steps={
            art?.options
              ? input.steps.map((s) => ({ ...s, art: art.options?.[String(s.value)] }))
              : input.steps
          }
          value={toNumber(value) ?? null}
          custom={toNumber(custom) ?? null}
          format={formatFor(input)}
          onValueChange={(v) => onChange(v)}
          onClear={() => onChange(undefined)}
          hint={input.hint}
          error={error}
          size={size}
          // Where a long scale doesn't fit on one row it wraps as even ones, never 9 + 1.
          optionsClassName={cn(
            input.steps.length > 7 && "grid grid-cols-5 @[25rem]:inline-flex",
            input.steps.length === 7 && "grid grid-cols-4 @[21rem]:inline-flex",
            art?.optionsClassName
          )}
        />
      );
    case "number":
      return (
        <Field
          label={input.unit ? `${label} (${input.unit})` : label}
          hint={input.hint}
          error={error}
          required={required}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="decimal"
              min={input.min}
              max={input.max}
              step={input.step ?? "any"}
              value={value === undefined ? "" : String(value)}
              onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
            />
          )}
        </Field>
      );
    case "choice":
      return (
        <ChoiceControl
          label={label}
          hint={input.hint}
          error={error}
          size={size}
          required={required}
          options={input.options}
          art={art}
          value={typeof value === "string" ? value : undefined}
          onChange={onChange}
        />
      );
    case "date":
      return (
        <Field label={label} hint={input.hint} error={error} required={required}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={typeof value === "string" ? value : ""}
              onChange={(e) => onChange(e.target.value || undefined)}
            />
          )}
        </Field>
      );
    case "person":
      return (
        <PersonPicker
          label={label}
          hint={input.hint}
          error={error}
          required={required}
          value={typeof value === "string" ? value : ""}
          onChange={(name) => onChange(name.trim() ? name : undefined)}
        />
      );
  }
}

/**
 * A choice input: a segmented control with its label, hint, error and a
 * Clear. A required one shows Field's marker by its label and is
 * aria-required, as a Field's control is.
 */
function ChoiceControl({
  label,
  hint,
  error,
  size,
  required = false,
  options,
  art,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  error?: string;
  size: "sm" | "md";
  required?: boolean;
  options: readonly { id: string; label: string; meaning?: string }[];
  art?: MethodInputArt;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = error ? `${id}-error` : undefined;
  const rootRef = useRef<HTMLDivElement>(null);
  // ToggleGroup has no aria-required of its own, so its radio group gets
  // it here (the group element stays the same one across renders).
  useEffect(() => {
    const group = rootRef.current?.querySelector('[role="radiogroup"]');
    if (required) group?.setAttribute("aria-required", "true");
    else group?.removeAttribute("aria-required");
  }, [required]);
  return (
    <div
      ref={rootRef}
      className="flex min-w-0 flex-col gap-1.5"
      data-scale-invalid={error ? "true" : undefined}
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        {/* The radio group carries the same name; this is the visible label. */}
        <span className="text-sm text-text" aria-hidden="true">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </span>
        {value !== undefined && (
          <button
            type="button"
            onClick={() => {
              onChange(undefined);
              // This button goes with the choice: its focus stays in the group.
              focusFirstOption(rootRef.current);
            }}
            aria-label={`Clear ${label}`}
            className="min-touch-coarse rounded text-xs text-sub underline-offset-2 hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Clear
          </button>
        )}
      </div>
      <ToggleGroup
        label={label}
        size={size}
        className={cn("flex-wrap", art?.optionsClassName)}
        showDescriptions={art?.showMeanings}
        options={options.map((o) => ({
          value: o.id,
          label: o.label,
          description: o.meaning,
          art: art?.options?.[o.id],
        }))}
        value={value ?? null}
        onValueChange={(v) => onChange(v)}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
      />
      <p id={hintId} className="text-xs text-sub">
        {hint}
      </p>
      {error && (
        <p id={errorId} className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
