"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { isIsoDate } from "@/lib/sprints/calendar";

/** With no other floor: a half-typed year ("0202-12-30") is a real day too. */
const EARLIEST = "2000-01-01";

/**
 * The day something was done: backdatable, never after today (`max`) nor
 * before `min`. The field shows what is typed, because a day typed part by
 * part passes through ones that are out of range (in January, "12" is next
 * December; a year goes through "0002-…"), and saves only a day in range;
 * leaving it on one out of range puts the saved day back.
 *
 * Used by the 1:1 Tracker and the Onboarding Tracker.
 */
export function PastDayInput({
  value,
  min = EARLIEST,
  max,
  label,
  onCommit,
  className,
}: {
  value: string;
  min?: string;
  max: string;
  label: string;
  onCommit: (day: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const inRange = (d: string) => isIsoDate(d) && d <= max && d >= min;
  return (
    <Input
      type="date"
      value={draft}
      min={min}
      max={max}
      aria-label={label}
      aria-invalid={draft !== value && !inRange(draft) ? true : undefined}
      onChange={(e) => {
        const day = e.target.value;
        setDraft(day);
        if (inRange(day) && day !== value) onCommit(day);
      }}
      onBlur={() => setDraft(value)}
      className={className}
    />
  );
}
