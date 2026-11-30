"use client";

import { useId } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { roundDateProblem } from "@/lib/assessments/rounds";
import type { Sprint } from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import { DayField } from "../health-check/day-field";

/** A round's name, at most (the engine's ASSESSMENT_ROUND_MAX.name). */
export const ROUND_NAME_MAX = 80;

/** A native select at the phone size, shrinking only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 max-w-full rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm sm:max-w-sm";

/** What the facilitator fills in before a round: its name, day and sprint. */
export interface RoundDetails {
  name: string;
  date: string;
  sprintId?: string;
}

export interface RoundFields {
  name: string;
  date: string;
  sprintId?: string;
}

/**
 * A round's details as they are saved: the typed name, or `defaultName`
 * ("Round N", said under the field, so it is never a surprise); the day,
 * which can be backdated but not set in the future; and the sprint, if one
 * was picked. Read when a round is saved, so editing it while a room is
 * live changes nothing in the room.
 */
export function validateRoundDetails(
  d: RoundDetails,
  { today, defaultName }: { today: string; defaultName: string }
): Validation<RoundFields, "name" | "date"> {
  const name = d.name.trim();
  if (name.length > ROUND_NAME_MAX) {
    return { ok: false, errors: { name: `Keep it to ${ROUND_NAME_MAX} characters.` } };
  }
  const dateProblem = roundDateProblem(d.date, today);
  if (dateProblem) return { ok: false, errors: { date: dateProblem } };
  return {
    ok: true,
    values: {
      name: name || defaultName,
      date: d.date,
      ...(d.sprintId ? { sprintId: d.sprintId } : {}),
    },
  };
}

/**
 * The round's details above the run panel: Round name, Taken on (never in
 * the future) and an optional sprint. With `situation` (Levels of
 * conflict, P3.1b) the name is the situation's, needed before saving, and
 * there is no sprint.
 */
export function RoundDetailsForm({
  value,
  onChange,
  today,
  defaultName,
  sprints,
  situation = false,
}: {
  value: RoundDetails;
  onChange: (next: RoundDetails) => void;
  /** Local YYYY-MM-DD; "" while prerendering, when the day field waits. */
  today: string;
  defaultName: string;
  sprints: readonly Sprint[];
  /** A coach's own view of a conflict: "The situation", required, and no sprint. */
  situation?: boolean;
}) {
  const sprintId = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-4">
      <Field
        label={situation ? "The situation" : "Round name"}
        hint={situation ? undefined : `Leave blank to call it ${defaultName}.`}
        required={situation}
        className="min-w-0 max-w-xs flex-1 basis-48"
      >
        {(props) => (
          <Input
            {...props}
            value={value.name}
            maxLength={ROUND_NAME_MAX}
            placeholder={situation ? "e.g. Release-date disagreement" : "e.g. Q3 check"}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        )}
      </Field>
      {today && (
        <DayField
          label="Taken on"
          value={value.date || today}
          max={today}
          problem={(day) => roundDateProblem(day, today)}
          onChange={(day) => onChange({ ...value, date: day })}
        />
      )}
      {!situation && sprints.length > 0 && (
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
          <label htmlFor={sprintId} className="text-xs font-medium text-sub">
            Sprint (optional)
          </label>
          <select
            id={sprintId}
            value={value.sprintId ?? ""}
            onChange={(e) => onChange({ ...value, sprintId: e.target.value || undefined })}
            className={SELECT_CLASS}
          >
            <option value="">No sprint</option>
            {sprints.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
