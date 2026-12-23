"use client";

/**
 * The severity menu of the form, the incident card and the list. Each level
 * says who is affected, since that is what tells one from the next; closed,
 * it shows the level alone.
 */

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { SEVERITY_LABEL, SEVERITY_MATRIX } from "../constants";
import type { Severity } from "../types";

export function SeveritySelect({
  id,
  label,
  value,
  onChange,
  className,
}: {
  /** The id a visible label points at. */
  id?: string;
  /** Its name where no label is visible. */
  label?: string;
  value: Severity;
  onChange: (severity: Severity) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Severity)}>
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn("bg-surface border-border", className)}
      >
        <SelectValue>{SEVERITY_LABEL[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {SEVERITY_MATRIX.map((m) => (
          <SelectItem key={m.sev} value={m.sev}>
            {SEVERITY_LABEL[m.sev]}: {m.effect}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
