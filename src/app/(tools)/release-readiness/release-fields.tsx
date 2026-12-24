"use client";

/**
 * A release's fields, shared by "Add a release" and the editor: its name,
 * the day it's planned to ship (required, never filled in, can be in the
 * past), an optional description and, once it has gone out, the release it
 * was an unplanned fix for. Nothing is cut short as it's typed: an over-long
 * name gets an error instead.
 */

import type { ItemFormState } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ReleaseDraft, ReleaseField } from "./form";

const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** A release that went out, as a choice in "Unplanned fix for an earlier release?". */
export interface FixableRelease {
  id: string;
  label: string;
  /** The day it first went out: nothing shipped before then was a fix for it. */
  since: string;
}

/**
 * Whether a ship was an unplanned fix for an earlier release: one pick marks
 * that one as failed and this one as rework, for the DORA Scorecard.
 */
export function FixesField({
  value,
  onChange,
  releases,
  day,
  className,
}: {
  value: string;
  onChange: (id: string) => void;
  releases: readonly FixableRelease[];
  /** The day the fix itself went out: later releases aren't offered. */
  day?: string;
  className?: string;
}) {
  const offered = releases.filter((r) => !day || r.since <= day);
  // A saved pick that can't be offered stays, so an edit never drops it unseen.
  const other =
    value === "" || offered.some((r) => r.id === value)
      ? null
      : releases.find((r) => r.id === value);
  return (
    <Field
      label="Unplanned fix for an earlier release?"
      hint="A hotfix: the DORA Scorecard then counts the earlier release as failed and this one as rework."
      className={className}
    >
      {(props) => (
        <select
          {...props}
          className={SELECT_CLASS}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">No</option>
          {offered.map((r) => (
            <option key={r.id} value={r.id}>
              Yes, for {r.label}
            </option>
          ))}
          {other !== null && (
            <option value={value}>
              Yes, for{" "}
              {other ? `${other.label}, which went out later` : "a release no longer listed"}
            </option>
          )}
        </select>
      )}
    </Field>
  );
}

export function ReleaseFields({
  form,
  label,
  fixable = [],
  shippedOn,
}: {
  form: ItemFormState<ReleaseDraft, ReleaseField>;
  /** Names the group of fields, e.g. "Edit v3.4". */
  label?: string;
  /** For one that went out: the releases it may have fixed, and its own day. */
  fixable?: readonly FixableRelease[];
  shippedOn?: string;
}) {
  const { draft, update, errors } = form;
  return (
    <div
      role="group"
      aria-label={label}
      className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]"
    >
      <Field label="Name" error={errors.name} required>
        {(props) => (
          <Input
            {...props}
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="e.g. v3.4 Checkout redesign"
          />
        )}
      </Field>
      <Field label="Planned date" error={errors.plannedDate} required>
        {(props) => (
          <Input
            {...props}
            type="date"
            className="font-data"
            value={draft.plannedDate}
            onChange={(e) => update({ plannedDate: e.target.value })}
          />
        )}
      </Field>
      <Field label="Description" error={errors.description} className="sm:col-span-2">
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            className="resize-none text-sm"
            value={draft.description}
            onChange={(e) => update({ description: e.target.value })}
            placeholder="Scope, audience, rollout plan…"
          />
        )}
      </Field>
      {(fixable.length > 0 || draft.fixes !== "") && (
        <FixesField
          value={draft.fixes}
          onChange={(fixes) => update({ fixes })}
          releases={fixable}
          day={shippedOn}
          className="sm:col-span-2"
        />
      )}
    </div>
  );
}
