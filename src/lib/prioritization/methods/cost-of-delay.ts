/**
 * Cost of Delay, scored as CD3 (Reinertsen): cost of delay per week ÷
 * duration in weeks. The urgency profile sets the lane the item is
 * ordered in:
 *
 *   1. expedite: do it now, whatever its CD3;
 *   2. fixed date: by the date it must land, earliest first;
 *   3. standard: by CD3, highest first;
 *   4. intangible: by CD3, after the rest.
 *
 * A fixed date goes ahead of the standard work only when it has to start:
 * `arrange` lays the queue out one item at a time from today and fits
 * standard work in while every date can still be met. Ahead of it
 * whatever the date, a certificate due in a year held up a $50,000 a week
 * fix by two weeks.
 *
 * The duration floor is half a week: forms refuse less, a legacy smaller
 * value counts as 0.5 and says so. Rows from before CD3 hold a per-week
 * cost and the weeks delayed (`weeksDelayed`, `totalCost`) with no
 * duration: they read as "Not scored: add a duration", and the old total
 * stays on the row for reference. A row with a cost and a duration but no
 * profile yet has a CD3 and no lane (ordered after the standard lane).
 */

import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import {
  formatNumber,
  inputErrors,
  notScored,
  put,
  toChoice,
  toDay,
  toNumber,
  toValidation,
} from "./fields";
import type {
  BucketDef,
  MethodInput,
  MethodScore,
  PrioritizationMethod,
  RowFields,
  Values,
} from "./types";

export const COD_URGENCIES = ["expedite", "fixed_date", "standard", "intangible"] as const;
export type CodUrgency = (typeof COD_URGENCIES)[number];

export const COD_URGENCY_LABEL: Record<CodUrgency, string> = {
  expedite: "Expedite",
  fixed_date: "Fixed date",
  standard: "Standard",
  intangible: "Intangible",
};

export const COD_URGENCY_MEANING: Record<CodUrgency, string> = {
  expedite: "The cost is huge and immediate: drop other work and do it now.",
  fixed_date: "The cost jumps on a date (a launch, a regulation): start in time to land by it.",
  standard: "The cost grows steadily with every week it waits.",
  intangible: "Little cost now, more later (tech debt, a platform change).",
};

/** The smallest duration a CD3 divides by, in weeks. */
export const COD_DURATION_MIN = 0.5;

/** Lane order: expedite first; a row without a profile goes after the standard lane. */
const LANE_ORDER: Record<CodUrgency | "none", number> = {
  expedite: 0,
  fixed_date: 1,
  standard: 2,
  none: 3,
  intangible: 4,
};

const BUCKETS: readonly BucketDef[] = COD_URGENCIES.map((id, order) => ({
  id,
  label: COD_URGENCY_LABEL[id],
  meaning: COD_URGENCY_MEANING[id],
  order,
  tone:
    id === "expedite"
      ? "danger"
      : id === "fixed_date"
        ? "warning"
        : id === "standard"
          ? "accent"
          : "muted",
}));

const INPUTS: readonly MethodInput[] = [
  {
    key: "perWeekUsd",
    kind: "number",
    label: "Cost of delay per week ($)",
    hint: "What a week of waiting costs: revenue lost, cost incurred or value missed.",
    missing: "Enter the cost of delay per week.",
    min: 0,
    unit: "$ per week",
  },
  {
    key: "durationWeeks",
    kind: "number",
    label: "Duration (weeks of work)",
    hint: "How long it takes to deliver, half a week at least.",
    missing: "Enter the duration.",
    min: COD_DURATION_MIN,
    step: 0.5,
    unit: "weeks",
  },
  {
    key: "urgency",
    kind: "choice",
    label: "Urgency profile",
    hint: "How the cost of waiting behaves over time.",
    missing: "Pick an urgency profile.",
    options: COD_URGENCIES.map((id) => ({
      id,
      label: COD_URGENCY_LABEL[id],
      meaning: COD_URGENCY_MEANING[id],
    })),
  },
  {
    key: "fixedDate",
    kind: "date",
    label: "Date it must land by",
    hint: "For a fixed date: the day the cost jumps.",
    missing: "Enter the date it must land by.",
    optional: true,
  },
];

/** CD3 of a cost per week and a duration, the duration at least half a week. */
export function cd3(perWeekUsd: number, durationWeeks: number): number {
  return Math.max(0, perWeekUsd) / Math.max(COD_DURATION_MIN, durationWeeks);
}

// Durations are weeks, not indivisible calendar days. Accumulate the
// timeline in integer milliseconds and round only the dates we publish.
const DAY_MS = 86_400_000;
const durationMs = (weeks: number) => Math.round(Math.max(0, weeks) * (7 * DAY_MS));
const dated = (day: number) => (day >= -719162 && day <= 2932896 ? isoFromDayNumber(day) : null);

/**
 * The latest day work can start and still land by `fixedDate`: the date
 * less the duration, in whole days (a partial day counts). Null without both.
 */
export function latestStart(
  fixedDate: string | undefined,
  durationWeeks: number | undefined
): string | null {
  const day = isoDayNumber(toDay(fixedDate) ?? null);
  if (day === null || durationWeeks === undefined || !Number.isFinite(durationWeeks)) return null;
  return dated(day - Math.ceil(durationMs(durationWeeks) / DAY_MS));
}

function read(fields: Values | undefined): Values {
  return {
    perWeekUsd: toNumber(fields?.perWeekUsd),
    durationWeeks: toNumber(fields?.durationWeeks),
    urgency: toChoice(COD_URGENCIES, fields?.urgency),
    fixedDate: toDay(fields?.fixedDate),
    // Read-only legacy: weeks delayed, for the old total shown as a note.
    weeksDelayed: toNumber(fields?.weeksDelayed),
  };
}

function write(fields: RowFields | undefined, v: Values): RowFields {
  // totalCost stays as it is, for reference; so does weeksDelayed (or the
  // one an agent from before CD3 still sends), never part of the score.
  const out: RowFields = { ...fields };
  put(out, "weeksDelayed", toNumber(v.weeksDelayed) ?? toNumber(fields?.weeksDelayed));
  put(out, "perWeekUsd", toNumber(v.perWeekUsd));
  put(out, "durationWeeks", toNumber(v.durationWeeks));
  const urgency = toChoice(COD_URGENCIES, v.urgency);
  put(out, "urgency", urgency);
  put(out, "fixedDate", urgency === "fixed_date" ? toDay(v.fixedDate) : undefined);
  return out;
}

const dayOf = (v: unknown): number | null => isoDayNumber(typeof v === "string" ? v : null);

/** Earliest first, none last. */
const byDay = (a: unknown, b: unknown): number => {
  const x = dayOf(a);
  const y = dayOf(b);
  if (x === y) return 0;
  return x === null ? 1 : y === null ? -1 : x - y;
};

/**
 * The queue as one team works it, one item at a time from `today`:
 * expedites first, then standard work by CD3 for as long as it's done in
 * time for the dates, then the dates. The last moment the dates can wait
 * for is worked back from the last of them, since each needs the ones
 * before it out of the way. They go in the order they must land, which
 * keeps the worst miss as small as any order can (earliest due date first,
 * https://en.wikipedia.org/wiki/Single-machine_scheduling).
 *
 * A date that can't be made any more, because it has passed or because its
 * own weeks no longer fit before it, goes by CD3 with the rest: the jump is
 * coming whatever is done, and from then on each week costs the same as for
 * standard work. Kept first, a launch four weeks late at $1,000 a week
 * pushed a $50,000 a week rule past a date it could still make.
 */
function arrange(
  results: readonly MethodScore[],
  today: string
): { index: number; extra?: MethodScore["extra"] }[] {
  const now = (dayOf(today) ?? 0) * DAY_MS;
  const duration = (i: number) => {
    const weeks = results[i].extra?.durationWeeks;
    return durationMs(typeof weeks === "number" ? weeks : 0);
  };
  const due = (i: number) => (dayOf(results[i].extra?.fixedDate) as number) * DAY_MS;
  const expedites: number[] = [];
  const dates: number[] = [];
  const undated: number[] = [];
  const missed: number[] = [];
  const late: number[] = [];
  const others: number[] = [];
  results.forEach((r, i) => {
    if (r.bucket === "expedite") expedites.push(i);
    else if (r.bucket !== "fixed_date") others.push(i);
    else if (dayOf(r.extra?.fixedDate) === null) undated.push(i);
    else if (due(i) < now) missed.push(i);
    else if (now + duration(i) > due(i)) late.push(i);
    else dates.push(i);
  });
  const cd3Of = (i: number) => results[i].sortKey ?? 0;
  const standard = (i: number) => results[i].bucket === "standard";
  const gone = [...missed, ...late];
  const byCd3 = [...gone, ...others.filter(standard)].sort((a, b) => cd3Of(b) - cd3Of(a) || a - b);
  const rest = [...undated, ...byCd3, ...others.filter((i) => !standard(i))];

  // The latest start of each date that keeps it and every later one in time.
  const startBy: number[] = [];
  for (let k = dates.length - 1; k >= 0; k--) {
    startBy[k] = Math.min(due(dates[k]), startBy[k + 1] ?? Infinity) - duration(dates[k]);
  }

  const out: { index: number; extra?: MethodScore["extra"] }[] = [];
  let finish = now;
  for (const i of expedites) {
    out.push({ index: i });
    finish += duration(i);
  }
  let k = 0;
  let waited = false;
  /**
   * Whether the top of the other work goes before the next date. It never
   * makes a date late. One that is late whatever is done holds it up only
   * when waiting costs more there (two dates that clash next autumn aren't a
   * reason to leave a $50,000 a week fix until then). The next one goes first
   * even so, as working on two at once can still save it, unless the other
   * work is a date that can't be made either.
   */
  const fitsFirst = () => {
    if (rest.length === 0) return false;
    const top = rest[0];
    let done = finish;
    for (let j = k; j < dates.length; j++) {
      done += duration(dates[j]);
      if (done + duration(top) <= due(dates[j])) continue;
      const lateAnyway = done > due(dates[j]);
      if (!lateAnyway || (j === k && !gone.includes(top))) return false;
      if (cd3Of(top) <= cd3Of(dates[j])) return false;
    }
    return true;
  };
  while (k < dates.length || rest.length > 0) {
    if (fitsFirst()) {
      const i = rest.shift() as number;
      finish += duration(i);
      out.push(
        missed.includes(i)
          ? { index: i, extra: { missed: true } }
          : late.includes(i)
            ? {
                index: i,
                extra: {
                  late: true,
                  doneOn: dated(Math.ceil(finish / DAY_MS)),
                  daysLate: Math.ceil((finish - due(i)) / DAY_MS),
                },
              }
            : { index: i }
      );
      waited = true;
      continue;
    }
    const i = dates[k];
    finish += duration(i);
    out.push({
      index: i,
      extra: {
        // Out of reach with the ones after it: its own latest start is what's left to aim for.
        startBy:
          startBy[k] >= now
            ? dated(Math.floor(startBy[k] / DAY_MS))
            : (results[i].extra?.latestStart ?? null),
        doneOn: dated(Math.ceil(finish / DAY_MS)),
        daysLate: Math.max(0, Math.ceil((finish - due(i)) / DAY_MS)),
        waits: waited,
      },
    });
    k++;
  }
  return out;
}

const laneOf = (s: MethodScore): number =>
  LANE_ORDER[(toChoice(COD_URGENCIES, s.bucket) ?? "none") as CodUrgency | "none"];

export const COST_OF_DELAY: PrioritizationMethod = {
  id: "cost-of-delay",
  toolId: "cost-of-delay",
  label: "Cost of Delay",
  embedded: false,
  inputs: INPUTS,
  buckets: BUCKETS,
  read,
  write,
  validate(draft) {
    const errors = inputErrors(INPUTS, draft);
    if (toChoice(COD_URGENCIES, draft.urgency) !== "fixed_date") {
      // The other profiles don't show the date: one left wrong there would
      // block the save with nothing on screen to say why.
      delete errors.fixedDate;
    } else if (!errors.fixedDate && toDay(draft.fixedDate) === undefined) {
      errors.fixedDate = "Enter the date it must land by.";
    }
    const duration = toNumber(draft.durationWeeks);
    if (!errors.durationWeeks && duration !== undefined && duration < COD_DURATION_MIN) {
      errors.durationWeeks = "Duration is at least half a week.";
    }
    const values = { ...draft };
    if (toChoice(COD_URGENCIES, draft.urgency) !== "fixed_date") delete values.fixedDate;
    return toValidation(values, errors);
  },
  evaluate(v) {
    const r = read(v);
    const perWeek = r.perWeekUsd as number | undefined;
    const duration = r.durationWeeks as number | undefined;
    const weeksDelayed = r.weeksDelayed as number | undefined;
    const urgency = (r.urgency as CodUrgency | undefined) ?? null;
    const legacyTotal =
      perWeek !== undefined && weeksDelayed !== undefined
        ? Math.max(0, perWeek) * Math.max(0, weeksDelayed)
        : null;
    const missing: string[] = [];
    if (perWeek === undefined) missing.push("perWeekUsd");
    if (duration === undefined || duration <= 0) missing.push("durationWeeks");
    if (missing.length > 0) {
      return { ...notScored(missing), bucket: urgency, extra: { totalCost: legacyTotal } };
    }
    const score = cd3(perWeek as number, duration as number);
    const warnings: string[] = [];
    if ((duration as number) < COD_DURATION_MIN) {
      warnings.push(`Duration ${duration} is below half a week and counts as 0.5. Edit it.`);
    }
    if (!urgency) warnings.push("No urgency profile yet: pick one to place it in a lane.");
    const start =
      urgency === "fixed_date" ? latestStart(r.fixedDate as string | undefined, duration) : null;
    return {
      score,
      bucket: urgency,
      sortKey: score,
      missing: [],
      warnings,
      extra: {
        ...(urgency === "fixed_date"
          ? { fixedDate: (r.fixedDate as string | undefined) ?? null }
          : {}),
        durationWeeks: duration as number,
        latestStart: start,
        totalCost: legacyTotal,
        lane: laneOf({ bucket: urgency } as MethodScore),
      },
    };
  },
  arrange,
  /** Lanes in order; a fixed date by the day it must land (undated last), the rest by CD3. */
  compare(a, b) {
    const lane = laneOf(a) - laneOf(b);
    if (lane !== 0) return lane;
    if (a.bucket === "fixed_date") {
      const day =
        byDay(a.extra?.fixedDate, b.extra?.fixedDate) ||
        byDay(a.extra?.latestStart, b.extra?.latestStart);
      if (day !== 0) return day;
    }
    return (b.sortKey ?? 0) - (a.sortKey ?? 0);
  },
  format: (score, extra = 0) => formatNumber(score, 2 + extra),
};
