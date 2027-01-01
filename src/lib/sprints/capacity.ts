/**
 * The capacity maths, pure, so the Capacity Planner and the Sprint Planning
 * flow agree to the hour (moved here from the planner's folder so both
 * import it from lib).
 *
 * A person's effective hours are their working days (sprint days minus
 * days off) × availability × hours per day × focus factor × (1 − ceremony
 * overhead).
 */

import type {
  CapacityMember,
  CapacityConfig,
  CapacityPlan,
  Sprint,
} from "@/lib/stores/workspace-types";
import {
  cadenceCalendar,
  comparableDays,
  usualSprintDays,
  type CeremonyCadence,
  type SprintDays,
} from "./cadence";
import { velocity, type VelocityOptions } from "./metrics";

/**
 * A Capacity Planner example row: an `example-` id, the rule of
 * components/tool-frame/example-data isExampleId (a test holds the two
 * together). Not imported from there: that is a "use client" module, and
 * in the MCP route handler its exports are client references that throw
 * when an agent action calls them (as lib/flow notes).
 */
const isExampleId = (id: string | null | undefined) =>
  typeof id === "string" && id.startsWith("example-");

export type CapacityMemberInput = Pick<CapacityMember, "availability" | "daysOff">;
export type CapacityConfigInput = Pick<
  CapacityConfig,
  "sprintDays" | "ceremonyOverhead" | "focusFactor" | "hoursPerDay"
>;

/** MUST match CP_ID in capacity-planner-client.tsx and actions/tools/capacity-planner.ts. */
export const CAPACITY_PLAN_ID = "capacity-planner:current";

export function effectiveHours(member: CapacityMemberInput, config: CapacityConfigInput): number {
  const workingDays = Math.max(config.sprintDays - member.daysOff, 0);
  return (
    workingDays *
    (member.availability / 100) *
    config.hoursPerDay *
    config.focusFactor *
    (1 - config.ceremonyOverhead / 100)
  );
}

/**
 * The days off that fall in the sprint: what the hours take off. Days off
 * past a sprint shortened under them don't count, so the card, tile and
 * export say what the hours use, not the days typed.
 */
export function appliedDaysOff(
  member: Pick<CapacityMember, "daysOff">,
  config: Pick<CapacityConfig, "sprintDays">
): number {
  return Math.min(Math.max(member.daysOff, 0), Math.max(config.sprintDays, 0));
}

export interface CapacitySummary {
  perMember: { id: string; name: string; effectiveHours: number }[];
  totalHours: number;
  avgAvailability: number;
  totalDaysOff: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The plan's totals, as the planner's summary cards show them. */
export function planCapacity(plan: Pick<CapacityPlan, "members" | "config">): CapacitySummary {
  const perMember = plan.members.map((m) => ({
    id: m.id,
    name: m.name,
    effectiveHours: round1(effectiveHours(m, plan.config)),
  }));
  const totalHours = round1(perMember.reduce((sum, m) => sum + m.effectiveHours, 0));
  const avgAvailability =
    plan.members.length > 0
      ? round1(plan.members.reduce((sum, m) => sum + m.availability, 0) / plan.members.length)
      : 0;
  const totalDaysOff = plan.members.reduce((sum, m) => sum + appliedDaysOff(m, plan.config), 0);
  return { perMember, totalHours, avgAvailability, totalDaysOff };
}

/** The per-sprint plan's id; without a sprint, the `capacity-planner:current` fallback. */
export function capacityPlanIdFor(sprintId?: string | null): string {
  return sprintId ? `capacity-planner:sprint:${sprintId}` : CAPACITY_PLAN_ID;
}

/**
 * The plan for `sprintId`: its own plan when one was made, else the
 * `capacity-planner:current` fallback (which every team had before plans
 * were per sprint), else undefined.
 */
export function findCapacityPlan<P extends Pick<CapacityPlan, "id">>(
  plans: readonly P[] | undefined,
  sprintId?: string | null
): { plan: P; perSprint: boolean } | undefined {
  const list = plans ?? [];
  if (sprintId) {
    const own = list.find((p) => p.id === capacityPlanIdFor(sprintId));
    if (own) return { plan: own, perSprint: true };
  }
  const fallback = list.find((p) => p.id === CAPACITY_PLAN_ID);
  return fallback ? { plan: fallback, perSprint: false } : undefined;
}

/** A member with nothing typed in: the blank row older plans started with. */
export function isBlankMember(m: Pick<CapacityMember, "name" | "role" | "description">): boolean {
  return !m.name?.trim() && !m.role?.trim() && !m.description?.trim();
}

/**
 * The plan with only the members who count: a blank row is nobody. Older
 * plans started with an unnamed row at 100%, which Sprint Planning counted
 * as a person with full hours while the planner said there was no team;
 * every tool now leaves it out of the totals and the forecast. The same
 * object when there is nothing to leave out.
 */
export function countedPlan<P extends Pick<CapacityPlan, "members" | "config">>(plan: P): P {
  return plan.members.some(isBlankMember)
    ? { ...plan, members: plan.members.filter((m) => !isBlankMember(m)) }
    : plan;
}

/**
 * What a sprint's first own plan keeps of the general plan that stood in for
 * it: the people with their availability and days off, and the settings, so
 * one change doesn't drop the rest of the team. Example and blank rows stay
 * behind; null when the general plan holds nobody but the example team.
 */
export function fromGeneralPlan(
  general: Pick<CapacityPlan, "members" | "config">
): Pick<CapacityPlan, "members" | "config"> | null {
  const people = countedPlan(general).members;
  const members = people.filter((m) => !isExampleId(m.id));
  return people.length > 0 && members.length === 0
    ? null
    : { members, config: { ...general.config } };
}

/* ── Person-days ────────────────────────────────────────────────────── */

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The person-days a plan's team had: each member's working days (the
 * plan's sprint days, which already leave out team holidays, minus their
 * days off) times their availability. A blank row is nobody, and the
 * Capacity Planner's example rows (`example-` ids) don't count, unless
 * `includeExamples` (a tool's own in-memory example). To one decimal.
 */
export function availablePersonDays(
  plan: Pick<CapacityPlan, "members" | "config">,
  opts: { includeExamples?: boolean } = {}
): number {
  return round1(exactPersonDays(plan, opts));
}

/** The same, unrounded: a share of a small team's few days is worked out on these. */
function exactPersonDays(
  plan: Pick<CapacityPlan, "members" | "config">,
  { includeExamples = false }: { includeExamples?: boolean } = {}
): number {
  const days = Number.isFinite(plan.config?.sprintDays) ? plan.config.sprintDays : 0;
  let total = 0;
  for (const m of plan.members ?? []) {
    if (isBlankMember(m)) continue;
    if (!includeExamples && isExampleId(m.id)) continue;
    const off = Number.isFinite(m.daysOff) ? m.daysOff : 0;
    const share = Number.isFinite(m.availability) ? Math.max(0, m.availability) / 100 : 0;
    total += Math.max(days - off, 0) * share;
  }
  return total;
}

/* ── Points forecast ─────────────────────────────────────────────────── */

/** The capacity a sprint is measured against: what the team's velocity was earned with. */
export interface NormalSprint {
  /**
   * "past": the average of the finished sprints velocity is taken from, each
   * by its own capacity plan. "usual": a stand-in while one of them has no
   * plan, this plan's people at the availability typed for them (someone at
   * 0% is away, not usually at 0%), over the team's usual sprint with no
   * days off.
   */
  from: "past" | "usual";
  /** Its person-days, to one decimal. */
  personDays: number;
  /** "past": how many finished sprints it averages; 0 for "usual". */
  sprints: number;
  /** "usual": its working days (an average of past sprints' can have a fraction); null for "past". */
  days: number | null;
  /**
   * True when the forecast counts a last day that a plan's own length leaves
   * out, as the length from Monday-to-Friday dates does.
   */
  lastDay?: boolean;
}

export interface PointsForecast {
  /** This sprint's person-days as a share of a normal sprint's (0..1+), or null with nothing to measure. */
  ratio: number | null;
  /** Velocity scaled by that share, rounded to a whole point; null without both. */
  points: number | null;
  /** This sprint's person-days, over `days`; null without a ratio. */
  personDays: number | null;
  /**
   * The working days this sprint is counted at, to one decimal: the plan's
   * own, unless the dates say otherwise (`planLength`). Null without a ratio.
   */
  days: number | null;
  /** What `ratio` is a share of; null without a ratio. */
  normal: NormalSprint | null;
}

/** Build it with `forecastContext`, so every tool measures against the same sprint. */
export interface ForecastContext {
  /** The cadence's sprint in working days (./cadence usualSprintDays); absent: the plan's own. */
  usualDays?: number;
  /** Working days in the team's week; absent: 5. */
  weekDays?: number;
  /**
   * Working days by the dates (./cadence comparableDays) of the sprint being
   * planned and of each sprint velocity is taken from, in `velocitySprintIds`
   * order; null for a sprint without real dates, and for the general plan on
   * its own.
   */
  dates?: { sprint: SprintDays | null; past: readonly (SprintDays | null)[] };
  /** True when the general plan is read: its length is no particular sprint's. */
  general?: boolean;
  /** Every capacity plan, to find the finished sprints' own. */
  plans?: readonly CapacityPlan[];
  /** The finished sprints `velocity` averages (metrics `velocity().sprintIds`). */
  velocitySprintIds?: readonly string[];
}

/**
 * What `pointsForecast` measures a plan against, from the workspace: the
 * pages, the agent action and the next-step card all build it here.
 * `velocitySprintIds` are the sprints the velocity passed with it averages.
 */
export function forecastContext({
  plans,
  sprints,
  sprintId,
  cadence,
  velocitySprintIds,
}: {
  plans: readonly CapacityPlan[] | undefined;
  sprints: readonly Sprint[] | undefined;
  /** The sprint being planned; absent for the general plan on its own. */
  sprintId?: string | null;
  cadence: Pick<CeremonyCadence, "sprintLengthDays" | "workingDays" | "holidays">;
  velocitySprintIds: readonly string[];
}): ForecastContext {
  const find = (id: string) => sprints?.find((s) => s.id === id);
  return {
    usualDays: usualSprintDays(cadence),
    weekDays: cadenceCalendar(cadence).workingDays.length,
    dates: comparableDays(
      { sprint: sprintId ? find(sprintId) : undefined, past: velocitySprintIds.map(find), sprints },
      cadence
    ),
    general: !sprintId || findCapacityPlan(plans, sprintId)?.perSprint === false,
    plans,
    velocitySprintIds,
  };
}

const mean = (values: readonly number[]) => values.reduce((a, v) => a + v, 0) / values.length;

const typedDays = (config: Pick<CapacityConfig, "sprintDays"> | undefined) =>
  Number.isFinite(config?.sprintDays) ? (config as CapacityConfig).sprintDays : 0;

/** The cadence's sprint in working days; null without a usable one. */
const cadenceDays = ({ usualDays }: ForecastContext) =>
  typeof usualDays === "number" && Number.isFinite(usualDays) && usualDays > 0 ? usualDays : null;

/** The days a usual sprint has by the finished sprints' dates; null when none has real ones. */
function datedUsual({ dates }: ForecastContext): number | null {
  const full = (dates?.past ?? []).flatMap((d) => (d ? [d.full] : []));
  return full.length > 0 ? mean(full) : null;
}

/** What new plans used to start at, whatever the sprint's length was. */
const OLD_DEFAULT_DAYS = 10;

interface PlanLength {
  /** The working days counted, out of the sprint's `full` ones. */
  days: number;
  /** True when that is the length typed and the last day, which it leaves out. */
  lastDay: boolean;
}

/**
 * A plan's length in a sprint of known days. What was typed can't be compared
 * as it is: 10 days may be the default nobody changed (`untouched`), or a
 * general plan copied into a sprint of 5. So the sprint's days decide, and
 * only a shorter length someone typed counts as fewer days. A sprint's own
 * plan starts from `sprintLength`, which leaves the last day out, so it comes
 * back on; but not to fewer whole weeks, which nobody gets by taking a day off.
 */
function planLength(
  typed: number,
  { days, full }: SprintDays,
  { untouched, general, week }: { untouched: boolean; general: boolean; week: number }
): PlanLength {
  if (typed === 0) return { days: 0, lastDay: false };
  if (untouched || typed >= full) return { days: full, lastDay: false };
  const lastDay =
    !general && full > days && (typed === days || (typed < days && typed % week !== 0));
  return { days: lastDay ? typed + full - days : typed, lastDay };
}

/** True when a finished sprint had that many days: typed again, it is the team's own length. */
const wasThatLong = ({ dates }: ForecastContext, typed: number) =>
  (dates?.past ?? []).some((d) => d?.full === typed);

/** The finished sprints velocity is taken from, by their own plans; null unless each has one. */
interface PastPlans {
  plans: CapacityPlan[];
  /** Each one's length (`planLength`). */
  lengths: PlanLength[];
}

function pastPlans(context: ForecastContext): PastPlans | null {
  const { plans, velocitySprintIds = [], dates, weekDays: week = 5 } = context;
  if (velocitySprintIds.length === 0) return null;
  const usual = datedUsual(context);
  const cadence = cadenceDays(context);
  const found = velocitySprintIds.map((id) => findCapacityPlan(plans, id));
  // One sprint without a plan and the average would describe other sprints than velocity does.
  const own = found.flatMap((f) =>
    f?.perSprint && exactPersonDays(f.plan) > 0
      ? [{ plan: f.plan, typed: typedDays(f.plan.config) }]
      : []
  );
  if (own.length < found.length) return null;
  return {
    plans: own.map(({ plan }) => plan),
    lengths: own.map(({ typed }, i) => {
      // Without dates of its own, it was as long as the others were.
      const sprint = dates?.past[i] ?? (usual === null ? null : { days: usual, full: usual });
      const untouched =
        (typed === OLD_DEFAULT_DAYS || typed === cadence) && !wasThatLong(context, typed);
      return sprint
        ? planLength(typed, sprint, { untouched, general: false, week })
        : { days: typed, lastDay: false };
    }),
  };
}

/** A plan at another length than the one typed. Someone off for all of it stays off. */
function atLength<P extends Pick<CapacityPlan, "members" | "config">>(plan: P, days: number): P {
  const typed = typedDays(plan.config);
  const away = (m: CapacityMember) => typed > 0 && m.daysOff >= typed;
  return {
    ...plan,
    members: plan.members.map((m) => (away(m) ? { ...m, daysOff: Math.max(m.daysOff, days) } : m)),
    config: { ...plan.config, sprintDays: days },
  };
}

/** What the sprints behind the velocity had on average; null when one is left with nobody. */
function pastSprint({ plans, lengths }: PastPlans): NormalSprint | null {
  const personDays = plans.map((p, i) => exactPersonDays(atLength(p, lengths[i].days)));
  return personDays.every((d) => d > 0)
    ? { from: "past", personDays: mean(personDays), sprints: plans.length, days: null }
    : null;
}

/**
 * The plan's people as they usually are: their own availability, no days
 * off, a usual sprint. Nobody is usually at 0%: that is how someone away
 * for the whole sprint gets typed, so they count as the others do.
 */
function usualSprint(
  plan: Pick<CapacityPlan, "members" | "config">,
  days: number
): NormalSprint | null {
  if (!(days > 0)) return null;
  const here = plan.members.filter((m) => m.availability > 0);
  const others = here.length > 0 ? mean(here.map((m) => m.availability)) : 100;
  const members = plan.members.map((m) => ({
    ...m,
    daysOff: 0,
    availability: m.availability > 0 ? m.availability : others,
  }));
  const personDays = exactPersonDays(atLength({ ...plan, members }, days), {
    includeExamples: true,
  });
  return { from: "usual", personDays, sprints: 0, days };
}

interface Comparison {
  /** The working days this sprint is counted at. */
  length: PlanLength;
  normal: NormalSprint;
  /** The days the sprint has, and whether its own dates or the finished sprints say so. */
  known: { sprint: SprintDays; from: "sprint" | "past" } | null;
}

/** This sprint and the normal one, their working days counted the same way. */
function compare(
  plan: Pick<CapacityPlan, "members" | "config">,
  context: ForecastContext,
  // The example team is never measured against real sprints' plans.
  past = plan.members.some((m) => isExampleId(m.id)) ? null : pastPlans(context)
): Comparison | null {
  const { dates, general = false, weekDays: week = 5 } = context;
  const typed = typedDays(plan.config);
  const cadence = cadenceDays(context);
  const seen = datedUsual(context);
  const usual = past ? mean(past.lengths.map((l) => l.days)) : (seen ?? cadence ?? typed);
  const evidence = past !== null || seen !== null;
  const own = dates?.sprint ?? null;
  const dated = seen === null ? null : own;
  const sprint =
    dated ?? (evidence && (general || typed === cadence) ? { days: usual, full: usual } : null);
  const untouched = typed === cadence && (general || !dated || !wasThatLong(context, typed));
  const length = sprint
    ? planLength(typed, sprint, { untouched, general, week })
    : // Only the cadence to go by, and nothing that says it is right: the
      // plan's own length counts, with the last day its dates leave out.
      !evidence && own && typed <= own.days
      ? planLength(typed, own, { untouched: false, general, week })
      : { days: typed, lastDay: false };
  const normal = past ? pastSprint(past) : usualSprint(plan, usual);
  if (!normal) return past ? compare(plan, context, null) : null;
  const lastDay = length.lastDay || past?.lengths.some((l) => l.lastDay);
  return {
    length,
    normal: lastDay ? { ...normal, lastDay } : normal,
    known: sprint && { sprint, from: dated ? "sprint" : "past" },
  };
}

/**
 * How many points to plan: recent velocity scaled by this sprint's
 * person-days as a share of a normal sprint's ("capacity is 85% of normal,
 * so plan about 26 points").
 *
 * Velocity already carries whatever the team usually is: a team that is
 * always at 80% earned its 30 points at 80%. So a normal sprint is never
 * "everyone at 100%", which took the 20% off a second time and told that
 * team to plan 24. It is what the sprints behind the velocity had, when each
 * of them has its own capacity plan; until then, the same people at their
 * usual availability with no days off over a usual sprint, so only days off,
 * holidays, a shorter sprint and someone away (0%) lower the points. A plan
 * with example rows is never measured against real sprints' plans. Both
 * sides count their working days the same way (`planLength`).
 *
 * Person-days are compared, as the Velocity page's points per person-day
 * are, not effective hours: hours per day, focus factor and ceremony
 * overhead are estimates a team corrects, and a corrected estimate changes
 * neither the people nor the velocity they earned. Blank rows are nobody.
 * Null without a plan with people and working hours; no points without a
 * velocity.
 */
export function pointsForecast(
  plan: Pick<CapacityPlan, "members" | "config"> | undefined,
  velocity: number | null | undefined,
  context: ForecastContext = {}
): PointsForecast {
  const none: PointsForecast = {
    ratio: null,
    points: null,
    personDays: null,
    days: null,
    normal: null,
  };
  if (!plan) return none;
  const counted = countedPlan(plan);
  const hoursADay = effectiveHours(
    { availability: 100, daysOff: 0 },
    { ...counted.config, sprintDays: 1 }
  );
  if (counted.members.length === 0 || !(hoursADay > 0)) return none;
  const compared = compare(counted, context);
  if (!compared) return none;
  const { length, normal } = compared;
  const personDays = exactPersonDays(atLength(counted, length.days), { includeExamples: true });
  // Everyone at 0%: nobody to plan for, not "no answer".
  const ratio = normal.personDays > 0 ? personDays / normal.personDays : 0;
  const points =
    typeof velocity === "number" && Number.isFinite(velocity) && velocity > 0
      ? Math.round(velocity * ratio)
      : null;
  return {
    ratio: round2(ratio),
    points,
    personDays: round1(personDays),
    days: round1(length.days),
    normal: { ...normal, personDays: round1(normal.personDays) },
  };
}

/**
 * What the share is a share of, in words: "a normal sprint", or "what your
 * last 3 sprints had on average". For "Capacity is 90% of …".
 */
export function normalSprintText(normal: Pick<NormalSprint, "from" | "sprints"> | null): string {
  if (normal?.from !== "past") return "a normal sprint";
  return normal.sprints === 1
    ? "what your last finished sprint had"
    : `what your last ${normal.sprints} finished sprints had on average`;
}

/**
 * What the forecast makes of the plan where a team could misread it, or null
 * when there is nothing to say. Shown under the forecast wherever it is read.
 *
 * - The plan's length and the sprint's dates don't agree.
 * - Without past plans to compare with, each person's availability is taken
 *   as their usual one, so lowering it for one sprint doesn't lower the points.
 * - Someone at 0% is away, so they do lower them.
 */
export function forecastHint(
  plan: Pick<CapacityPlan, "members" | "config"> | undefined,
  velocity: number | null | undefined,
  context: ForecastContext = {}
): string | null {
  const { points, ratio, normal } = pointsForecast(plan, velocity, context);
  if (!plan || ratio === null || !normal) return null;
  const counted = countedPlan(plan);
  const hints: string[] = [];
  const length = lengthHint(counted, context);
  if (length) hints.push(length);
  // Nobody here at all: that says it.
  if (normal.from === "usual" && ratio > 0) {
    // No velocity, nothing it could already include.
    if (
      points !== null &&
      counted.members.some((m) => m.availability > 0 && m.availability < 100)
    ) {
      hints.push(
        "The forecast takes each person's availability as their usual one, so your velocity already includes it. If someone is in less than usual this sprint, enter that as days off."
      );
    }
    if (counted.members.some((m) => !(m.availability > 0))) {
      hints.push("Someone at 0% counts as away this sprint, which lowers the points.");
    }
  }
  return hints.length > 0 ? hints.join(" ") : null;
}

/** "The plan has 10 working days, but the sprint's dates cover 5, so the forecast counts 5." */
function lengthHint(
  plan: Pick<CapacityPlan, "members" | "config">,
  context: ForecastContext
): string | null {
  const compared = compare(plan, context);
  if (!compared?.known) return null;
  const { length, known } = compared;
  const { days, full } = known.sprint;
  const typed = typedDays(plan.config);
  const said = `The plan has ${typed} working ${typed === 1 ? "day" : "days"}`;
  const has = round1(full);
  const cover =
    known.from === "sprint"
      ? // The planner's own note on the dates leaves the last day out.
        `the sprint's dates cover ${has}${full > days ? " with the last day" : ""}`
      : context.velocitySprintIds?.length === 1
        ? `your last finished sprint had ${has}`
        : `your last finished sprints had ${has} on average`;
  // The last day alone is said beside the share (`NormalSprint.lastDay`).
  if (!length.lastDay && Math.abs(typed - length.days) >= 0.5) {
    return `${said}, but ${cover}, so the forecast counts ${round1(length.days)}.`;
  }
  // A week or more fewer: time off, or a length from before the sprints got longer.
  const week = context.weekDays ?? 5;
  const fewer = full - length.days;
  return typed > 0 && (fewer >= week || (fewer > 0 && typed % week === 0))
    ? `${said} and ${cover}, so the forecast counts a shorter sprint. If it isn't one, update the plan's sprint length.`
    : null;
}

/* ── Velocity per available person-day ───────────────────────────────── */

export interface PerPersonDay {
  sprintId: string;
  /** Completed points. */
  points: number;
  personDays: number;
  /** Points per available person-day, to two decimals. */
  perDay: number;
}

export interface VelocityPerPersonDay {
  /** The finished sprints in the window that had their own capacity plan, oldest first. */
  perSprint: PerPersonDay[];
  /** Σ points ÷ Σ person-days over them, to two decimals; null with none. */
  average: number | null;
  /** How many sprints went into it. */
  count: number;
}

/**
 * Completed points per available person-day, over the finished sprints in
 * velocity's window (`opts`, as `velocity` takes it) that had their own
 * capacity plan. The `capacity-planner:current` fallback isn't that
 * sprint's plan, so it doesn't count; nor does a plan with no person-days.
 * The average is a ratio of sums, so a short sprint doesn't weigh as much
 * as a full one.
 */
export function velocityPerPersonDay(
  sprints: readonly Sprint[],
  plans: readonly CapacityPlan[] | undefined,
  { includeExamples = false, ...opts }: VelocityOptions & { includeExamples?: boolean } = {}
): VelocityPerPersonDay {
  const v = velocity(sprints, opts);
  const perSprint: PerPersonDay[] = [];
  v.sprintIds.forEach((sprintId, i) => {
    const found = findCapacityPlan(plans, sprintId);
    if (!found?.perSprint) return;
    const personDays = availablePersonDays(found.plan, { includeExamples });
    if (!(personDays > 0)) return;
    const points = v.points[i];
    perSprint.push({ sprintId, points, personDays, perDay: round2(points / personDays) });
  });
  const days = perSprint.reduce((a, p) => a + p.personDays, 0);
  const done = perSprint.reduce((a, p) => a + p.points, 0);
  return {
    perSprint,
    average: perSprint.length > 0 && days > 0 ? round2(done / days) : null,
    count: perSprint.length,
  };
}
