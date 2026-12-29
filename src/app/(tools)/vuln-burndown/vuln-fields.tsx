"use client";

/**
 * The fields the add form and the row's Edit form share: its severity, the
 * day it was found, what makes it urgent (known to be exploited,
 * internet-facing) and the deadline those suggest, and the Edit form itself.
 */

import { useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useStoredBox } from "@/hooks/use-stored-box";
import { plural } from "@/lib/charts/chart-text";
import { dayNumber } from "@/lib/flow/days";
import type { Vulnerability, VulnSeverity } from "@/lib/stores/workspace-types";
import { ageDays, isActive, suggestedSla } from "@/lib/vulns/burndown";
import { pressedByKeyboard } from "@/lib/utils/focus-soon";
import { typedNumber } from "@/lib/utils/typed-number";

/**
 * What a vulnerability is called in its toasts and in its row's Status, Edit
 * and Remove controls: its CVE, else the start of its description, else its
 * severity and the day it was found, so two rows with neither differ too.
 */
export function vulnLabel(
  v: Pick<Vulnerability, "cve" | "description" | "severity" | "openedAt">
): string {
  const text = v.cve || (v.description ?? "").replace(/\s+/g, " ").trim();
  if (!text) return `${v.severity} vulnerability found ${v.openedAt.slice(0, 10)}`;
  const chars = Array.from(text);
  return chars.length > 40 ? `${chars.slice(0, 39).join("").trimEnd()}…` : text;
}

/** Why the day found can't be used, or null. */
export function foundError(day: string, today: string): string | null {
  if (dayNumber(day) === null) return "Pick the day it was found.";
  return day > today ? "That day hasn't happened yet." : null;
}

const SEVERITY_OPTIONS: { value: VulnSeverity; label: string }[] = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export function SeveritySelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: VulnSeverity;
  onChange: (severity: VulnSeverity) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as VulnSeverity)}>
      <SelectTrigger id={id} className="bg-bg border-border capitalize">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SEVERITY_OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The deadline this risk suggests. It counts from the day found, so it can be past already. */
export function SlaSuggestion({
  days,
  foundOn,
  today,
}: {
  days: number;
  foundOn: string;
  today: string;
}) {
  const past = ageDays({ status: "open", openedAt: foundOn }, today) > days;
  return (
    <span aria-live="polite">
      Suggested: {plural(days, "day")} from the day it was found{past && ", already past"}.
    </span>
  );
}

/** Takes the suggested deadline in place of a typed one. */
export function UseSlaButton({ days, onUse }: { days: number; onUse: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="link"
      onClick={onUse}
      className="h-auto justify-start p-0 text-xs min-touch-coarse"
    >
      Use {plural(days, "day")}
    </Button>
  );
}

export function RiskFields({
  idPrefix,
  today,
  foundOn,
  onFoundOn,
  exploited,
  onExploited,
  exposed,
  onExposed,
}: {
  idPrefix: string;
  today: string;
  foundOn: string;
  onFoundOn: (day: string) => void;
  exploited: boolean;
  onExploited: (v: boolean) => void;
  exposed: boolean;
  onExposed: (v: boolean) => void;
}) {
  return (
    <>
      {/* No day yet in the first HTML: nothing to correct. */}
      <Field
        className="[&>label]:text-xs [&>label]:text-sub"
        label="Found on"
        error={(today && foundError(foundOn, today)) || undefined}
      >
        {(props) => (
          <Input
            {...props}
            type="date"
            max={today}
            value={foundOn}
            onChange={(e) => onFoundOn(e.target.value)}
            className="bg-bg border-border font-data"
          />
        )}
      </Field>
      <div className="col-span-full flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <Switch id={`${idPrefix}-exploited`} checked={exploited} onCheckedChange={onExploited} />
          <Label htmlFor={`${idPrefix}-exploited`} className="text-sm text-text">
            Known to be exploited
          </Label>
        </div>
        <div className="flex items-center gap-3">
          <Switch id={`${idPrefix}-exposed`} checked={exposed} onCheckedChange={onExposed} />
          <Label htmlFor={`${idPrefix}-exposed`} className="text-sm text-text">
            Internet-facing
          </Label>
        </div>
      </div>
    </>
  );
}

export function VulnEditor({
  vuln,
  today,
  onSave,
  onCancel,
}: {
  vuln: Vulnerability;
  today: string;
  onSave: (patch: Partial<Vulnerability>) => void;
  onCancel: () => void;
}) {
  // Save writes them all: a box nobody typed in has to follow another tab.
  const [foundOn, setFoundOn] = useStoredBox(vuln.openedAt.slice(0, 10));
  const [fixedOn, setFixedOn] = useStoredBox((vuln.resolvedAt ?? "").slice(0, 10));
  const [owner, setOwner] = useStoredBox(vuln.owner ?? "");
  const [severity, setSeverity] = useStoredBox<VulnSeverity>(vuln.severity);
  const [exploited, setExploited] = useStoredBox<boolean>(vuln.exploited ?? false);
  const [exposed, setExposed] = useStoredBox<boolean>(vuln.exposed ?? false);
  // Null while the deadline is the suggested one: it then moves with the risk,
  // so one that turns out to be exploited doesn't keep its 30 days. A typed
  // deadline stays, and so does that of one already resolved or accepted.
  const active = isActive(vuln);
  const [typedSla, setTypedSla] = useStoredBox<string | null>(
    active && vuln.slaTargetDays === suggestedSla(vuln.severity, vuln)
      ? null
      : String(vuln.slaTargetDays)
  );
  const suggested = suggestedSla(severity, { exploited, exposed });
  const sla = typedSla ?? String(suggested);
  const slaInput = useRef<HTMLInputElement>(null);

  const resolved = vuln.status === "resolved";
  const days = typedNumber(sla);
  const slaError =
    sla.trim() && Number.isInteger(days) && days >= 1
      ? null
      : "Use a whole number of days, from 1.";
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
    if (foundError(foundOn, today) || slaError || fixedError) return;
    onSave({
      severity,
      openedAt: foundOn,
      ...(resolved ? { resolvedAt: fixedOn } : {}),
      slaTargetDays: days,
      owner: owner.trim() || undefined,
      exploited: exploited || undefined,
      exposed: exposed || undefined,
    });
  };

  return (
    <form
      onSubmit={submit}
      aria-label={`Edit ${vulnLabel(vuln)}`}
      className="grid grid-cols-1 items-start gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      <Field label="Severity">
        {({ id }) => <SeveritySelect id={id} value={severity} onChange={setSeverity} />}
      </Field>
      <RiskFields
        idPrefix={`edit-${vuln.id}`}
        today={today}
        foundOn={foundOn}
        onFoundOn={setFoundOn}
        exploited={exploited}
        onExploited={setExploited}
        exposed={exposed}
        onExposed={setExposed}
      />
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
      <div className="space-y-1.5">
        <Field
          label="SLA target (days)"
          hint={active && <SlaSuggestion days={suggested} foundOn={foundOn} today={today} />}
          error={slaError ?? undefined}
        >
          {(props) => (
            <Input
              {...props}
              ref={slaInput}
              inputMode="numeric"
              value={sla}
              onChange={(e) => setTypedSla(e.target.value)}
              className="bg-bg border-border font-data"
            />
          )}
        </Field>
        {active && days !== suggested && (
          <UseSlaButton
            days={suggested}
            onUse={() => {
              setTypedSla(null);
              if (pressedByKeyboard()) slaInput.current?.focus();
            }}
          />
        )}
      </div>
      <Field label="Owner">
        {(props) => (
          <Input
            {...props}
            value={owner}
            maxLength={200}
            onChange={(e) => setOwner(e.target.value)}
            className="bg-bg border-border"
          />
        )}
      </Field>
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
