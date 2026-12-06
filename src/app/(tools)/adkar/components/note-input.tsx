"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A short stored line edited in place: saved when the field is left or on
 * Enter, never on each key, and Escape puts the stored line back. `label`
 * is the field's accessible name, unique on the page; `visibleLabel` (which
 * `label` starts with) shows above the field.
 */
export function NoteInput({
  label,
  visibleLabel,
  value,
  max,
  placeholder,
  onCommit,
  className,
}: {
  label: string;
  visibleLabel?: string;
  value: string;
  max: number;
  placeholder?: string;
  onCommit: (text: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  // A change from elsewhere (Undo, Amr, another tab) shows at once.
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const next = draft.replace(/\s+/g, " ").trim();
    if (next !== value) onCommit(next);
  };
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", className)}>
      {visibleLabel ? (
        <span aria-hidden="true" className="text-xs text-sub">
          {visibleLabel}
        </span>
      ) : null}
      <Input
        aria-label={label}
        value={draft}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            setDraft(value);
          }
        }}
      />
    </label>
  );
}
