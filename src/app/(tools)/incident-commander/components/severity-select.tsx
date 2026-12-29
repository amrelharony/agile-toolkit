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
import { InkArt } from "@/components/ink/ink-art";
import { cn } from "@/lib/utils";
import { SEVERITY_LABEL, SEVERITY_MATRIX } from "../constants";
import type { Severity } from "../types";
import { SEVERITY_ART } from "./incident-art";

export function SeveritySelect({
  id,
  label,
  value,
  onChange,
  picture = true,
  className,
}: {
  /** The id a visible label points at. */
  id?: string;
  /** Its name where no label is visible. */
  label?: string;
  value: Severity;
  onChange: (severity: Severity) => void;
  /** Its drawing beside the closed value too, where the box has room for it. */
  picture?: boolean;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Severity)}>
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn("bg-surface border-border", className)}
      >
        <SelectValue>
          <span className="flex items-center gap-2">
            {picture && <InkArt drawing={SEVERITY_ART[value]} still className="h-6 w-6 shrink-0" />}
            {SEVERITY_LABEL[value]}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {SEVERITY_MATRIX.map((m) => (
          <SelectItem key={m.sev} value={m.sev}>
            <span className="flex items-center gap-2">
              <InkArt drawing={SEVERITY_ART[m.sev]} still className="h-7 w-7 shrink-0" />
              <span>
                {SEVERITY_LABEL[m.sev]}: {m.effect}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
