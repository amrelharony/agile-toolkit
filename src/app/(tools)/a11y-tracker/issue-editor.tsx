"use client";

/**
 * The criterion field with the WCAG 2.2 list behind it, and the row's Edit
 * form: a mistyped criterion, a wrong date or severity can be put right
 * without deleting the issue.
 */

import { useId, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { A11Y_SEVERITIES, issueLabel } from "@/lib/a11y/issues";
import { WCAG_CRITERIA, criterionHint, criterionText } from "@/lib/a11y/wcag";
import { useStoredBox } from "@/hooks/use-stored-box";
import { dayNumber } from "@/lib/flow/days";
import type { A11yIssue, A11ySeverity } from "@/lib/stores/workspace-types";

/** Why the day found can't be used, or null. */
export function foundError(day: string, today: string): string | null {
  if (dayNumber(day) === null) return "Pick the day it was found.";
  return day > today ? "That day hasn't happened yet." : null;
}

/** Type a number or a name; the list offers all 86 criteria, and the line below names the one typed. */
export function CriterionInput({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  /** Why it can't be saved: said under the box. */
  error?: string;
}) {
  const list = useId();
  return (
    <>
      <Input
        id={id}
        list={list}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
        aria-invalid={error ? true : undefined}
        placeholder="1.4.3, 2.1.1..."
        className="bg-bg border-border font-data"
      />
      <datalist id={list}>
        {WCAG_CRITERIA.map((c) => (
          <option key={c.id} value={c.id}>{`${c.name}, Level ${c.level}`}</option>
        ))}
      </datalist>
      <p id={`${id}-hint`} aria-live="polite" className="min-h-4 text-xs text-sub">
        {criterionHint(value)}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </>
  );
}

export function FoundOnField({
  today,
  value,
  onChange,
}: {
  today: string;
  value: string;
  onChange: (day: string) => void;
}) {
  // No day yet in the first HTML: nothing to correct.
  return (
    <Field
      className="gap-1 pt-1 [&>label]:text-xs [&>label]:text-sub"
      label="Found on"
      error={(today && foundError(value, today)) || undefined}
    >
      {(props) => (
        <Input
          {...props}
          type="date"
          max={today}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="bg-bg border-border font-data"
        />
      )}
    </Field>
  );
}

export function IssueEditor({
  issue,
  today,
  onSave,
  onCancel,
}: {
  issue: A11yIssue;
  today: string;
  onSave: (patch: Partial<A11yIssue>) => void;
  onCancel: () => void;
}) {
  // Save writes them all: a box nobody typed in has to follow another tab.
  const [component, setComponent] = useStoredBox(issue.component);
  const [criterion, setCriterion] = useStoredBox(issue.wcagCriterion);
  const [severity, setSeverity] = useStoredBox<A11ySeverity>(issue.severity);
  const [foundOn, setFoundOn] = useStoredBox(issue.openedAt.slice(0, 10));
  const [fixedOn, setFixedOn] = useStoredBox((issue.resolvedAt ?? "").slice(0, 10));
  const [description, setDescription] = useStoredBox(issue.description ?? "");

  const resolved = issue.status === "resolved";
  const fixedError = !resolved
    ? null
    : dayNumber(fixedOn) === null
      ? "Pick the day it was fixed."
      : fixedOn > today
        ? "That day hasn't happened yet."
        : fixedOn < foundOn
          ? "The fix can't come before the day it was found."
          : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!component.trim() || !criterion.trim() || foundError(foundOn, today) || fixedError) return;
    onSave({
      component: component.trim(),
      wcagCriterion: criterionText(criterion),
      severity,
      openedAt: foundOn,
      ...(resolved ? { resolvedAt: fixedOn } : {}),
      description: description.trim() || undefined,
    });
  };

  return (
    <form
      onSubmit={submit}
      aria-label={`Edit ${issueLabel(issue)}`}
      className="grid grid-cols-1 items-start gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      <Field label="Component" error={component.trim() ? undefined : "Name the component."}>
        {(props) => (
          <Input
            {...props}
            value={component}
            onChange={(e) => setComponent(e.target.value)}
            className="bg-bg border-border"
          />
        )}
      </Field>
      <Field label="WCAG criterion" error={criterion.trim() ? undefined : "Enter a criterion."}>
        {({ id }) => <CriterionInput id={id} value={criterion} onChange={setCriterion} />}
      </Field>
      <Field label="Severity">
        {(props) => (
          <Select value={severity} onValueChange={(v) => setSeverity(v as A11ySeverity)}>
            <SelectTrigger {...props} className="bg-bg border-border capitalize">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {A11Y_SEVERITIES.map((s) => (
                <SelectItem key={s} value={s} className="capitalize">
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <FoundOnField today={today} value={foundOn} onChange={setFoundOn} />
      {resolved && (
        <Field label="Fixed on" error={fixedError ?? undefined}>
          {(props) => (
            <Input
              {...props}
              type="date"
              min={foundOn}
              max={today}
              value={fixedOn}
              onChange={(e) => setFixedOn(e.target.value)}
              className="bg-bg border-border font-data"
            />
          )}
        </Field>
      )}
      <div className="sm:col-span-2 lg:col-span-3">
        <Field label="Description">
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="bg-bg border-border text-sm"
            />
          )}
        </Field>
      </div>
      <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
        <Button type="submit" size="sm">
          Save
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
