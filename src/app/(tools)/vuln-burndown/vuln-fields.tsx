"use client";

/**
 * The fields the add form and the row's Edit form share: the day it was
 * found and what makes it urgent (known to be exploited, internet-facing),
 * and the Edit form itself, for a date, a deadline or an owner put right.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { dayNumber } from "@/lib/flow/days";
import type { Vulnerability } from "@/lib/stores/workspace-types";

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
      <Field label="Found on" error={(today && foundError(foundOn, today)) || undefined}>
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
  const [foundOn, setFoundOn] = useState(vuln.openedAt.slice(0, 10));
  const savedFix = (vuln.resolvedAt ?? "").slice(0, 10);
  const [fixedOn, setFixedOn] = useState(savedFix);
  // The row's Status stamps the day while this is open: a box nobody typed in
  // follows, or Save writes the first fix's day back over the second's.
  const shownFix = useRef(savedFix);
  useEffect(() => {
    const was = shownFix.current;
    shownFix.current = savedFix;
    setFixedOn((day) => (day === was ? savedFix : day));
  }, [savedFix]);
  const [sla, setSla] = useState(String(vuln.slaTargetDays));
  const [owner, setOwner] = useState(vuln.owner ?? "");
  const [exploited, setExploited] = useState(vuln.exploited ?? false);
  const [exposed, setExposed] = useState(vuln.exposed ?? false);

  const resolved = vuln.status === "resolved";
  const days = Number(sla.trim());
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
      <Field label="SLA target (days)" error={slaError ?? undefined}>
        {(props) => (
          <Input
            {...props}
            inputMode="numeric"
            value={sla}
            onChange={(e) => setSla(e.target.value)}
            className="bg-bg border-border font-data"
          />
        )}
      </Field>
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
