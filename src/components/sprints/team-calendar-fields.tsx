"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_CADENCE,
  WEEKDAY_LABEL,
  cadenceCalendar,
  pickedSprintLength,
  withWorkingDays,
  type CeremonyCadence,
} from "@/lib/sprints/cadence";
import {
  daysOffBetween,
  holidayBreaks,
  isoDayNumber,
  type HolidayBreak,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";
import { DAY_OFF } from "@/lib/ink/drawings/options/sprints";
import { sprintDates } from "@/lib/sprints/hub-view";
import type { CadenceChange } from "@/lib/sprints/use-ceremony-cadence";
import { undoable } from "@/lib/utils/undoable";

/** As tall as an Input: the two stand side by side here. */
export const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-base pointer-fine:md:text-sm text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** Monday first, as teams read a week. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** A break longer than this is more likely a typed year gone wrong. */
const MAX_BREAK_DAYS = 60;

const workingDaysOff = (n: number) => `${n} working ${n === 1 ? "day" : "days"}`;

/** "25 Dec 2026", or "24 Dec 2026 – 1 Jan 2027". */
function breakText({ from, to }: Pick<HolidayBreak, "from" | "to">): string {
  if (from !== to) return sprintDates({ startDate: from, endDate: to }) ?? `${from} – ${to}`;
  const [y, m, d] = from.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Seven weekday checkboxes; the last ticked one stays ticked. `note` says what a tick doesn't do. */
export function WeekdayChecks({
  legend,
  days,
  note,
  onChange,
}: {
  legend: string;
  days: readonly number[];
  note?: string;
  onChange: (days: number[]) => void;
}) {
  const id = useId();
  const toggle = (day: number, on: boolean) => {
    const next = on
      ? Array.from(new Set([...days, day])).sort((a, b) => a - b)
      : days.filter((d) => d !== day);
    if (next.length > 0) onChange(next);
  };
  return (
    <fieldset className="sm:col-span-2">
      <legend id={id} className="text-sm font-medium text-text">
        {legend}
      </legend>
      {/* On touch each day's label (box and name) is a 44px target; the
          rows close up so the list grows only by the taller labels. */}
      <div
        className="mt-2 flex flex-wrap gap-3 pointer-coarse:mt-0 pointer-coarse:gap-y-0"
        role="group"
        aria-labelledby={id}
        aria-describedby={note ? `${id}-note` : undefined}
      >
        {WEEK_ORDER.map((day) => (
          <label
            key={day}
            className="inline-flex items-center gap-1.5 text-sm text-text pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent)]"
              checked={days.includes(day)}
              onChange={(e) => toggle(day, e.target.checked)}
            />
            {WEEKDAY_LABEL[day]}
          </label>
        ))}
      </div>
      {note ? (
        <p id={`${id}-note`} className="mt-1.5 text-xs text-text-sub">
          {note}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * The team's calendar: how long its sprints are, the weekdays it works and
 * the days nobody does. The ideal lines, the capacity plan and every
 * forecast have counted with these since the working-day maths, but only an
 * agent could set them, so a Christmas sprint was forecast like any other.
 * Every change saves straight away.
 */
export function TeamCalendarFields({
  cadence,
  onChange,
}: {
  cadence: CeremonyCadence;
  onChange: (change: CadenceChange) => void;
}) {
  const calendar = useMemo(() => cadenceCalendar(cadence), [cadence]);
  const picked = pickedSprintLength(cadence);
  const lengths = [7, 14, 21, 28];
  if (picked !== null && !lengths.includes(picked)) lengths.push(picked);

  return (
    <>
      <Field
        label="Sprint length"
        hint={
          picked === null
            ? "Until you pick one, a new sprint is as long as your last ones."
            : "From one sprint's start to the next."
        }
      >
        {(control) => (
          <select
            {...control}
            className={SELECT_CLASS}
            value={picked === null ? "" : String(picked)}
            onChange={(e) => {
              const v = e.target.value;
              onChange(
                v === ""
                  ? {
                      sprintLengthDays: DEFAULT_CADENCE.sprintLengthDays,
                      sprintLengthSet: undefined,
                    }
                  : { sprintLengthDays: Number(v), sprintLengthSet: true }
              );
            }}
          >
            <option value="">Not set</option>
            {lengths.map((days) => (
              <option key={days} value={String(days)}>
                {days % 7 === 0 ? `${days / 7} ${days === 7 ? "week" : "weeks"}` : `${days} days`}
              </option>
            ))}
          </select>
        )}
      </Field>
      <WeekdayChecks
        legend="The team works on"
        days={calendar.workingDays}
        onChange={(workingDays) => onChange(withWorkingDays(cadence, workingDays))}
      />
      <HolidayFields
        calendar={calendar}
        onChange={(change) =>
          onChange((now) => ({ holidays: change(cadenceCalendar(now).holidays) }))
        }
      />
    </>
  );
}

/** The days nobody works: added as one day or a stretch, listed as the breaks they make. */
function HolidayFields({
  calendar,
  onChange,
}: {
  calendar: WorkingCalendar;
  /** The list as it is by then, changed: an Undo comes after other days were added or removed. */
  onChange: (change: (holidays: readonly string[]) => string[]) => void;
}) {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [error, setError] = useState<{ first?: string; last?: string }>({});
  const firstRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const announce = useAnnounce();
  const headingId = useId();
  const breaks = useMemo(() => holidayBreaks(calendar), [calendar]);

  const check = (): { days: string[] } | { first?: string; last?: string } => {
    const a = isoDayNumber(first);
    const b = last === "" ? a : isoDayNumber(last);
    if (a === null) return { first: "Pick the first day off." };
    if (b === null || b < a) return { last: "The last day off comes after the first." };
    if (b - a >= MAX_BREAK_DAYS) {
      return { last: `That is more than ${MAX_BREAK_DAYS} days: check the year.` };
    }
    // Weekends in between aren't holidays: the team doesn't work them anyway.
    const worked = daysOffBetween(first, last || first, { ...calendar, holidays: [] });
    if (worked.length === 0) {
      return { first: `The team doesn't work ${a === b ? "that day" : "those days"} anyway.` };
    }
    const days = worked.filter((day) => !calendar.holidays.includes(day));
    return days.length > 0
      ? { days }
      : { first: `${a === b ? "That day is" : "Those days are"} on the list already.` };
  };

  const add = () => {
    const result = check();
    if (!("days" in result)) {
      setError(result);
      if (result.first) firstRef.current?.focus();
      return;
    }
    onChange((now) => [...now, ...result.days]);
    announce(
      `Added ${breakText({ from: first, to: last || first })}, ${workingDaysOff(result.days.length)} off.`
    );
    setFirst("");
    setLast("");
    setError({});
    firstRef.current?.focus();
  };

  const remove = (gone: HolidayBreak, index: number) => {
    const without = (now: readonly string[]) => now.filter((day) => !gone.days.includes(day));
    undoable({
      label: `Removed ${breakText(gone)} from the holidays`,
      apply: () => onChange(without),
      revert: () => onChange((now) => [...without(now), ...gone.days]),
    });
    // The row goes: focus the one that takes its place, else the last, else the field.
    requestAnimationFrame(() => {
      const left = listRef.current?.querySelectorAll<HTMLButtonElement>("button");
      const next = left && left.length > 0 ? left[Math.min(index, left.length - 1)] : null;
      (next ?? firstRef.current)?.focus();
    });
  };

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add();
  };

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="@container/holidays sm:col-span-2 lg:col-span-4"
    >
      <p id={headingId} className="text-sm font-medium text-text">
        Team holidays
      </p>
      <p className="mt-1 text-xs text-sub">
        Days nobody works. They come out of ideal lines, capacity and forecasts.
      </p>
      <div className="mt-3 grid items-start gap-3 @[22rem]/holidays:grid-cols-[minmax(10rem,12rem)_minmax(10rem,12rem)] @[35rem]/holidays:grid-cols-[minmax(10rem,12rem)_minmax(10rem,12rem)_auto]">
        <Field label="First day off" error={error.first}>
          {(control) => (
            <Input
              {...control}
              ref={firstRef}
              type="date"
              value={first}
              onChange={(e) => {
                setFirst(e.target.value);
                setError({});
              }}
              onKeyDown={onEnter}
            />
          )}
        </Field>
        <Field label="Last day off" hint="Blank for one day" error={error.last}>
          {(control) => (
            <Input
              {...control}
              type="date"
              min={first || undefined}
              value={last}
              onChange={(e) => {
                setLast(e.target.value);
                setError({});
              }}
              onKeyDown={onEnter}
            />
          )}
        </Field>
        <Button
          type="button"
          variant="outline"
          onClick={add}
          className="justify-self-start @[35rem]/holidays:mt-[1.625rem]"
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          Add holiday
        </Button>
      </div>
      {breaks.length > 0 && (
        <ul
          ref={listRef}
          aria-label="Holidays on the list"
          className="mt-3 flex max-h-56 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border"
        >
          {breaks.map((b, i) => (
            <li key={b.from} className="flex items-center gap-3 py-1 pl-3 pr-1 text-sm text-text">
              <InkArt drawing={DAY_OFF} still className="h-9 w-9 shrink-0" />
              <span className="min-w-0 flex-1">
                {breakText(b)}{" "}
                <span className="text-sub">
                  · {b.workingDays > 0 ? workingDaysOff(b.workingDays) : "a day off anyway"}
                </span>
              </span>
              <IconButton
                label={`Remove ${breakText(b)}`}
                icon={<X className="h-4 w-4" aria-hidden="true" />}
                onClick={() => remove(b, i)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
