"use client";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WEEKDAY_LABEL, isTime, worksOn, type CeremonyCadence } from "@/lib/sprints/cadence";
import type { CadenceChange } from "@/lib/sprints/use-ceremony-cadence";
import { CadenceCalendar } from "./cadence-calendar";
import {
  SELECT_CLASS,
  TeamCalendarFields,
  WEEK_ORDER,
  WeekdayChecks,
} from "./team-calendar-fields";

/**
 * The ceremony times: when the Daily Scrum, Review and Retro run, which
 * weekdays have a daily, and the weekly refinement slot; and the team's
 * calendar (sprint length, working days, holidays). Every change saves
 * straight away.
 */
export function CadenceForm({
  cadence,
  onChange,
}: {
  cadence: CeremonyCadence;
  onChange: (change: CadenceChange) => void;
}) {
  const time = (key: "dailyTime" | "planningTime" | "reviewTime" | "retroTime") => ({
    type: "time" as const,
    value: cadence[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      if (isTime(e.target.value)) onChange({ [key]: e.target.value });
    },
  });

  // A ceremony keeps the day it was given, but there is none on a day the team is off.
  const off = (days: readonly number[]) =>
    WEEK_ORDER.filter((day) => days.includes(day) && !worksOn(cadence, day))
      .map((day) => WEEKDAY_LABEL[day])
      .join(", ");
  const noDaily = off(cadence.dailyWeekdays);
  const noRefinement = cadence.refinement ? off([cadence.refinement.weekday]) : "";

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Daily Scrum" hint="Local time">
        {(control) => <Input {...control} {...time("dailyTime")} />}
      </Field>
      <Field label="Sprint Planning" hint="First working day of the sprint">
        {(control) => <Input {...control} {...time("planningTime")} />}
      </Field>
      <Field label="Sprint Review" hint="Last working day of the sprint">
        {(control) => <Input {...control} {...time("reviewTime")} />}
      </Field>
      <Field label="Retrospective" hint="Last working day, after the review">
        {(control) => <Input {...control} {...time("retroTime")} />}
      </Field>
      <WeekdayChecks
        legend="Daily Scrum on"
        days={cadence.dailyWeekdays}
        note={noDaily ? `None on ${noDaily}: the team is off.` : undefined}
        onChange={(dailyWeekdays) => onChange({ dailyWeekdays })}
      />
      <Field
        label="Refinement day"
        hint={
          noRefinement ? `None on ${noRefinement}: the team is off.` : "Weekly, during the sprint"
        }
      >
        {(control) => (
          <select
            {...control}
            className={SELECT_CLASS}
            value={cadence.refinement ? String(cadence.refinement.weekday) : "none"}
            onChange={(e) => {
              const v = e.target.value;
              onChange({
                refinement:
                  v === "none"
                    ? null
                    : { weekday: Number(v), time: cadence.refinement?.time ?? "11:00" },
              });
            }}
          >
            <option value="none">No fixed day</option>
            {WEEK_ORDER.map((day) => (
              <option key={day} value={String(day)}>
                {WEEKDAY_LABEL[day]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Refinement time">
        {(control) => (
          <Input
            {...control}
            type="time"
            value={cadence.refinement?.time ?? ""}
            disabled={!cadence.refinement}
            onChange={(e) => {
              if (cadence.refinement && isTime(e.target.value)) {
                onChange({ refinement: { ...cadence.refinement, time: e.target.value } });
              }
            }}
          />
        )}
      </Field>
      <TeamCalendarFields cadence={cadence} onChange={onChange} />
      <CadenceCalendar cadence={cadence} className="sm:col-span-2 lg:col-span-4" />
    </div>
  );
}
