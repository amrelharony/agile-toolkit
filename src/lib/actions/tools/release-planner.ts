/**
 * Release Planner — tool-local actions.
 *
 * Category: Sprint Planning & Estimation (squad S1 — calculator)
 * Agent surface: tool.release_planner.*
 *
 * Nothing is saved (plan D2: calculators expose compute_*). The forecast runs
 * the same seeded Monte Carlo as the page (lib/sprints/release-forecast):
 * sprints that delivered 0 are drawn like any other, percentiles use the
 * nearest-rank rule, and a run that never finishes ranks last instead of
 * being dropped — so an agent and the page give the same numbers. It takes
 * what the page takes, too: the same scope after the change
 * (effectiveScope), at least MIN_SAMPLE.forecast velocities, and the page's
 * sprint lengths and scope changes. Both read the team's saved working week
 * and holidays (hence the server read) unless the caller passes its own.
 *
 * throughput_forecast is the page's "count items" mode
 * (lib/sprints/throughput-forecast): items finished per week, typed or read
 * off a board (so it has a server read too), into when N items are done,
 * how many fit by a date, and the cut line through features in order.
 */

import { z } from "zod";
import { registry } from "../registry";
import { serverGetEntity, serverListEntities } from "../server-store";
import {
  SCOPE_CHANGE_PCT,
  SPRINT_LENGTH_DAYS,
  chanceWithin,
  daysOffAhead,
  deliverableIn,
  effectiveScope,
  finishDate,
  periodShares,
  simulateRelease,
  sprintsUntil,
} from "@/lib/sprints/release-forecast";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  RECORD_HISTORY_WEEKS,
  defaultWeeksAhead,
  forecastRecord,
} from "@/lib/sprints/forecast-record";
import {
  DEFAULT_WINDOW,
  FEATURE_ITEMS_MAX,
  FEATURES_MAX,
  MAX_WEEKS,
  featuresAfterChange,
  itemsAfterChange,
  throughputForecast,
  weeklyThroughput,
} from "@/lib/sprints/throughput-forecast";
import { cardItems, storyItems } from "@/lib/flow";
import { coverageText } from "@/lib/analytics/min-sample";
import {
  DEFAULT_CALENDAR,
  MAX_HOLIDAYS,
  normalizeCalendar,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";
import { todayIso } from "@/lib/sprints/series";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  CEREMONY_CADENCE_ID,
  KANBAN_BOARD_ID,
  type CeremonyCadenceDoc,
  type KanbanBoard,
  type KanbanCard,
  type Story,
} from "@/lib/stores/workspace-types";

const IsoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** The team's working week and holidays: the day a sprint ends, and the days off ahead. */
const CalendarParams = {
  workingDays: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .optional()
    .describe(
      "Weekdays the team works, 0 = Sunday … 6 = Saturday (default: its saved week, else Monday to Friday)."
    ),
  holidays: z
    .array(IsoDay)
    .max(MAX_HOLIDAYS)
    .optional()
    .describe(
      "Team holidays (default: the saved ones; [] for none). A sprint ahead that loses days to them delivers that much less."
    ),
};

const ForecastParams = z.object({
  backlogPoints: z.number().min(0).describe("Remaining scope in story points."),
  velocities: z
    .array(z.number().min(0))
    .min(
      MIN_SAMPLE.forecast,
      `Pass at least ${MIN_SAMPLE.forecast} past sprints: the page doesn't forecast from fewer.`
    )
    .describe(
      `Completed points of past sprints, at least ${MIN_SAMPLE.forecast} (as on the page), e.g. the last 6–8. Sprints that delivered 0 count: they are real history.`
    ),
  scopeChangePct: z
    .number()
    .min(SCOPE_CHANGE_PCT.min)
    .max(SCOPE_CHANGE_PCT.max)
    .optional()
    .describe(
      `Expected scope change, as a percent of the backlog, ${SCOPE_CHANGE_PCT.min} to ${SCOPE_CHANGE_PCT.max} as on the page (default 0; negative to cut).`
    ),
  scopeBufferPct: z
    .number()
    .min(0)
    .max(SCOPE_CHANGE_PCT.max)
    .optional()
    .describe("Older name for scopeChangePct; used when scopeChangePct is absent."),
  iterations: z
    .number()
    .int()
    .min(100)
    .max(50000)
    .optional()
    .describe("Monte-Carlo iterations (default 10000)."),
  startDate: IsoDay.optional().describe(
    "When the first forecast sprint starts, for dates: a finish date is the last working day of its sprint."
  ),
  sprintLengthDays: z
    .number()
    .int()
    .min(SPRINT_LENGTH_DAYS.min)
    .max(SPRINT_LENGTH_DAYS.max)
    .optional()
    .describe(
      `Calendar days per sprint, ${SPRINT_LENGTH_DAYS.min} to ${SPRINT_LENGTH_DAYS.max} as on the page.`
    ),
  targetDate: IsoDay.optional().describe(
    "Answer 'by this date?': the chance of finishing and the scope deliverable by then (deliverable.cappedAt is set past 500 sprints: the answers cover only that many)."
  ),
  ...CalendarParams,
});

type ForecastInput = z.infer<typeof ForecastParams>;

export function releaseForecast(
  params: ForecastInput,
  calendar: WorkingCalendar = normalizeCalendar(params)
) {
  const change = params.scopeChangePct ?? params.scopeBufferPct ?? 0;
  // The page's scope after the change, to the tenth it forecasts; 0 when nothing is left.
  const effectiveBacklog = effectiveScope(params.backlogPoints, change) ?? 0;
  const velocities = params.velocities.filter((v) => Number.isFinite(v) && v >= 0);
  const avgVelocity =
    velocities.length > 0
      ? Math.round((velocities.reduce((a, b) => a + b, 0) / velocities.length) * 10) / 10
      : 0;
  const { startDate, sprintLengthDays: length, targetDate } = params;
  const datesKnown = Boolean(startDate && length);
  const options = {
    ...(params.iterations ? { iterations: params.iterations } : {}),
    // Without dates there is nothing to say which sprint a holiday falls in.
    ...(datesKnown
      ? { shares: periodShares(startDate as string, length as number, calendar) }
      : {}),
  };
  const forecast = simulateRelease(effectiveBacklog, velocities, options);

  // Nothing left to deliver takes no sprints; no history means we can't say.
  const done = !(effectiveBacklog > 0);
  const finite = forecast ? Array.from(forecast.runs).filter(Number.isFinite) : [];
  const sprints = done
    ? { p50: 0, p75: 0, p85: 0, p95: 0 }
    : {
        p50: forecast?.p50 ?? null,
        p75: forecast?.p75 ?? null,
        p85: forecast?.p85 ?? null,
        p95: forecast?.p95 ?? null,
      };
  const dateAt = (n: number | null) =>
    datesKnown && n !== null
      ? finishDate(startDate as string, n, length as number, calendar)
      : null;

  let target: {
    date: string;
    sprints: number;
    chance: number;
    deliverable: { p50: number; p85: number; cappedAt?: number } | null;
  } | null = null;
  if (datesKnown && targetDate) {
    const n = sprintsUntil(startDate as string, targetDate, length as number, calendar);
    target = {
      date: targetDate,
      sprints: n,
      // Nothing left is done by any date, as the 0 sprints and the start-day finish say.
      // Else the page's share of runs, unrounded: rounded to 0.001 first, a
      // 0.9148 the page shows as 91% read 92%.
      chance: done ? 1 : forecast ? chanceWithin(forecast, n) : 0,
      deliverable: deliverableIn(velocities, n, options),
    };
  }

  const lastDate = [dateAt(sprints.p95 ?? sprints.p85), target?.date ?? null]
    .filter((d): d is string => d !== null)
    .sort()
    .pop();

  return {
    effectiveBacklog,
    avgVelocity,
    sampleSize: velocities.length,
    sprints,
    unfinishedRuns: forecast?.unfinished ?? 0,
    minSprints: done ? 0 : finite.length > 0 ? finite[0] : null,
    maxSprints: done ? 0 : finite.length > 0 ? finite[finite.length - 1] : null,
    finishDates: datesKnown
      ? { p50: dateAt(sprints.p50), p85: dateAt(sprints.p85), p95: dateAt(sprints.p95) }
      : null,
    target,
    daysOff: lastDate ? daysOffAhead(startDate as string, lastDate, calendar) : null,
    note: coverageText(velocities.length, ["sprint", "sprints"]),
  };
}

// ──────── tool.release_planner.forecast ────────

/** The page's point forecast on the team's saved week and holidays, or on the caller's. */
async function releaseForecastAction(boards: BoardRead, params: ForecastInput) {
  const saved = params.workingDays && params.holidays ? null : await boards.cadence();
  return releaseForecast(
    params,
    normalizeCalendar({
      workingDays: params.workingDays ?? saved?.workingDays ?? DEFAULT_CALENDAR.workingDays,
      holidays: params.holidays ?? saved?.holidays ?? [],
    })
  );
}

registry.register({
  id: "tool.release_planner.forecast",
  toolId: "tool.release_planner",
  name: "forecast",
  category: "read",
  description:
    "Monte-Carlo release forecast, the same as the Release Planner page: how many sprints a backlog needs at the team's past velocities (at least 4, as on the page; 0-point sprints count). Returns {effectiveBacklog (after the scope change, to a tenth of a point), avgVelocity, sampleSize, sprints: {p50, p75, p85, p95} (null when that many runs never finish), unfinishedRuns, minSprints, maxSprints, finishDates: {p50, p85, p95} (with startDate + sprintLengthDays), target: {date, sprints, chance (0–1), deliverable: {p50, p85} points} (with targetDate), daysOff: {days, text} | null (working days the team's holidays take out of the sprints ahead), note (how rough the 85% and 95% answers are on under 10 sprints: pass it on) | null}. Read only.",
  paramsSchema: ForecastParams,
  handler: async (params) => releaseForecastAction(browserBoards, params),
  mcpHandler: async (params, ctx) => releaseForecastAction(serverBoards(ctx.userId), params),
});

// ──────── tool.release_planner.throughput_forecast ────────

const KIND_STORY = "workspace:story";
const KIND_KANBAN = "workspace:kanbanBoard";
const KIND_CADENCE = "workspace:ceremonyCadence";

interface BoardRead {
  stories: () => Promise<Story[]>;
  cards: () => Promise<KanbanCard[]>;
  /** The team's saved working week, for the day a week ends. */
  cadence: () => Promise<Pick<CeremonyCadenceDoc, "workingDays" | "holidays"> | null>;
}

const browserBoards: BoardRead = {
  stories: async () => useWorkspaceStore.getState().stories ?? [],
  cards: async () =>
    (useWorkspaceStore.getState().kanbanBoards ?? []).find((b) => b.id === KANBAN_BOARD_ID)
      ?.cards ?? [],
  cadence: async () =>
    (useWorkspaceStore.getState().ceremonyCadences ?? []).find(
      (d) => d.id === CEREMONY_CADENCE_ID
    ) ?? null,
};

const serverBoards = (userId: string): BoardRead => ({
  stories: () => serverListEntities<Story>(userId, KIND_STORY),
  cards: async () =>
    (await serverGetEntity<KanbanBoard>(userId, KIND_KANBAN, KANBAN_BOARD_ID))?.cards ?? [],
  cadence: () => serverGetEntity<CeremonyCadenceDoc>(userId, KIND_CADENCE, CEREMONY_CADENCE_ID),
});

const ThroughputParams = z.object({
  source: z
    .enum(["typed", "sprint", "flow"])
    .optional()
    .describe(
      "Where the weekly throughput comes from: 'typed' (weeklyThroughput), 'sprint' (stories finished on the Sprint board) or 'flow' (Flow board cards). Default: typed when weeklyThroughput is given, else the Sprint board when it has finished stories, else the Flow board."
    ),
  weeklyThroughput: z
    .array(z.number().int().min(0).max(100_000))
    .max(MAX_WEEKS)
    .optional()
    .describe("Items finished per week, oldest first. Quiet weeks count: pass them as 0."),
  weeks: z
    .union([z.literal(8), z.literal(12), z.literal(26), z.literal(52)])
    .optional()
    .describe("Complete weeks of a board's history to replay: 8, 12 (default), 26 or 52."),
  items: z
    .number()
    .int()
    .min(1)
    .max(100_000)
    .optional()
    .describe("Items left to finish: answers 'when will they be done?'."),
  startDate: IsoDay.optional().describe(
    "The forecast's first day (default today). A date is the last day of its week the team works, on the saved working week."
  ),
  targetDate: IsoDay.optional().describe(
    "Answers 'how many items by this date?' and draws the features' cut line (howMany.cappedAt is set past 520 weeks: the counts cover only that many)."
  ),
  features: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        items: z
          .number()
          .int()
          .min(1)
          .max(FEATURE_ITEMS_MAX)
          .optional()
          .describe(
            "Leave out when nobody has counted it yet. Its row is then unknown: true, with no date, and the rows after it are notBefore: true, their dates the earliest possible and inByTarget null unless even that is late."
          ),
      })
    )
    .max(FEATURES_MAX)
    .optional()
    .describe("Features in build order, each with its item count, for the cut line."),
  scopeChangePct: z
    .number()
    .min(-90)
    .max(300)
    .optional()
    .describe(
      "Expected change of the item counts, in percent: items split and new ones turn up (default 0, none). The counts in the answer are after it."
    ),
  iterations: z.number().int().min(100).max(50000).optional().describe("Runs (default 10000)."),
  today: IsoDay.optional().describe(
    "Today, for the boards' complete weeks (the week in progress isn't counted); default the server's today."
  ),
});

/** The page's item forecast for the params, reading a board when the throughput isn't typed. */
export async function throughputForecastAction(
  boards: BoardRead,
  params: z.infer<typeof ThroughputParams>
) {
  const today = params.today ?? todayIso();
  const start = params.startDate ?? today;
  let source = params.source ?? (params.weeklyThroughput ? "typed" : undefined);
  let finished: { doneOn: string | null }[] = [];
  if (source !== "typed") {
    const [stories, cards] = await Promise.all([boards.stories(), boards.cards()]);
    const fromStories = storyItems(stories).filter((i) => i.doneOn !== null);
    const fromCards = cardItems(cards).filter((i) => i.doneOn !== null);
    source ??= fromStories.length > 0 ? "sprint" : "flow";
    finished = source === "sprint" ? fromStories : fromCards;
  }
  const calendar = normalizeCalendar(await boards.cadence());
  const weeks =
    source === "typed"
      ? (params.weeklyThroughput ?? []).map((value, i) => ({ label: `Week ${i + 1}`, value }))
      : weeklyThroughput(finished, today, params.weeks ?? DEFAULT_WINDOW, calendar);
  const change = params.scopeChangePct ?? null;
  const own = featuresAfterChange(
    (params.features ?? []).map((f) => f.items ?? 0),
    change
  );
  const forecast = throughputForecast({
    samples: weeks.map((w) => w.value),
    items: params.items === undefined ? null : itemsAfterChange(params.items, change),
    start,
    target: params.targetDate ?? null,
    features: (params.features ?? []).map((f, i) => ({
      name: f.name,
      items: own[i],
      unknown: f.items === undefined,
    })),
    calendar,
    ...(params.iterations ? { iterations: params.iterations } : {}),
  });
  // The page's record: a board's whole history, each forecast reading `weeks` of it.
  const history =
    source === "typed" ? weeks : weeklyThroughput(finished, today, RECORD_HISTORY_WEEKS, calendar);
  const record = forecastRecord(history, {
    ahead: defaultWeeksAhead(history.length),
    ...(source === "typed" ? {} : { window: params.weeks ?? DEFAULT_WINDOW }),
  });
  return {
    source,
    start,
    weeks,
    ...forecast,
    trackRecord: record,
    note: forecast.enough ? coverageText(forecast.weeksUsed, ["week", "weeks"]) : null,
  };
}

registry.register({
  id: "tool.release_planner.throughput_forecast",
  toolId: "tool.release_planner",
  name: "throughput_forecast",
  category: "read",
  description:
    "The Release Planner's item-count forecast: a seeded Monte Carlo over items finished per week (complete ISO weeks; quiet weeks count as 0 and are drawn like any other, a week that was all holidays isn't), the same numbers as the page. Throughput is typed (weeklyThroughput) or read off the Sprint board's finished stories or the Flow board's cards. Answers 'when will N items be done?' (items), 'how many by a date?' (targetDate) and the cut line through features in build order (features), all from the same runs: for the same items, a P85 date on or before the target, howMany.p85 reaching them and their cut-line row above the line go together, and a feature added at the end leaves the rows above it unchanged. Returns {source, start, weeks: {label, value}[], weeksUsed, enough (4+ weeks, one with a finish), notEnough ('few-weeks' | 'nothing-finished' | null), average (items a week), when: {items, weeks {p50, p85, p95} (null when that share doesn't finish within 520 weeks), dates {p50, p85, p95}, histogram {weeks, count}[], unfinished, chance (0–1 by targetDate, rounded down to 3 decimals: 0.85 or more exactly when dates.p85 is on or before targetDate) | null} | null, howMany: {target, weeks, p50, p85, p95 (at least this many items in 50/85/95% of runs), histogram {items, count}[]} | null, cutLine: {target, rows {name, items, cumulative, weeks, p50Date, p85Date, inByTarget}[], above (features done by the target in 85% of runs) | null} | null, trackRecord: {ahead (weeks), checks {from, to, weeksUsed, p50, p85, finished}[], met50, met85, expected50, expected85, verdict ('too-few' | 'holds' | 'too-hopeful' | 'too-careful')}: the same forecast made at past dates from the weeks before each, against what was finished; quote its verdict when someone asks how far to trust the forecast}, daysOff: {days, text} | null (working days the team's holidays take out of the weeks ahead), note (how rough the 85% and 95% answers are on under 10 weeks: pass it on) | null}. Read only.",
  paramsSchema: ThroughputParams,
  handler: async (params) => throughputForecastAction(browserBoards, params),
  mcpHandler: async (params, ctx) => throughputForecastAction(serverBoards(ctx.userId), params),
});
