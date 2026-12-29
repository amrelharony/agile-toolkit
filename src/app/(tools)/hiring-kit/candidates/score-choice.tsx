"use client";

import { useId } from "react";
import { ToggleGroup, type ToggleOption } from "@/components/ui/toggle-group";
import { NOT_ASKED, type ScoreChoice } from "@/lib/hiring/candidates/model";
import { HIRING_SCORE_LABELS } from "@/lib/hiring/model";
import { SCORE_ART } from "../hiring-art";

const OPTIONS: ToggleOption<ScoreChoice>[] = [
  ...HIRING_SCORE_LABELS.map((s) => ({
    value: String(s.value) as ScoreChoice,
    label: String(s.value),
    ariaLabel: `${s.value}, ${s.label}`,
    description: s.label,
    art: SCORE_ART[String(s.value) as ScoreChoice],
  })),
  { value: "na", label: NOT_ASKED, art: SCORE_ART.na },
];

/**
 * A question's score on the scoring guide, 1 to 4, or "Not asked": one
 * radio group named "Score for question N", each score named with its
 * label ("3, Clear evidence"), the chosen one's label shown under it. The
 * wrapper carries `data-scale-invalid` so a failed Submit focuses it first.
 */
export function ScoreChoicePicker({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: ScoreChoice | undefined;
  onChange: (value: ScoreChoice) => void;
  error?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = error ? `${id}-error` : undefined;
  const chosen = HIRING_SCORE_LABELS.find((s) => String(s.value) === value);
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-scale-invalid={error ? "true" : undefined}>
      <span className="text-sm text-text" aria-hidden="true">
        {label}
      </span>
      <ToggleGroup
        label={label}
        options={OPTIONS}
        value={value ?? null}
        onValueChange={onChange}
        // Five in a row on a phone too.
        className="flex max-w-md flex-nowrap [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-0.5"
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
      />
      <p id={hintId} className="text-xs text-sub">
        {chosen ? chosen.label : value === "na" ? "No score: it wasn't asked." : "Not scored yet."}
      </p>
      {error && (
        <p id={errorId} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
