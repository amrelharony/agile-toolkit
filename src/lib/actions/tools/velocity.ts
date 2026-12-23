/**
 * Velocity Tracker — tool-local actions.
 *
 * Category: Metrics & Dashboards (squad S2)
 * Agent surface: tool.velocity.*
 *
 * Read/compute over the SYNCED sprint entity (workspace.sprint.*), so an
 * agent that creates sprints via workspace.sprint.create can immediately
 * compute the numbers the Velocity page shows. The page's numbers come from
 * the shared libs and so do these: `velocity` is lib/sprints/metrics
 * velocity() (the last 3 finished sprints by END date), `sayDo` its graded
 * predictability() (90–110% = met, window 6) and `perPersonDay` lib/sprints/
 * capacity velocityPerPersonDay() over the sprints' own capacity plans.
 *
 * The older fields stay for callers that read them, now over the finished
 * sprints in end-date order (they used to follow store order): `average`
 * (every finished sprint), `rollingAverage` (last 3), `trend` (Mann-Kendall),
 * `predictability` (a CV-based CONSISTENCY score, not the page's say/do; from
 * the sprints put at the next one's length, as the page's Spread is),
 * `commitmentReliability` (% that met or beat the commitment, pass/fail) and
 * `forecastNext`, the page's own forecast (lib/sprints/next-sprint). Callers may pass an explicit `velocities` array to
 * compute ad-hoc (a what-if) without reading the workspace; it carries no
 * commitment or capacity, so those come back null.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities } from "../server-store";
import { mannKendall } from "@/lib/analytics/trend-test";
import {
  DEFAULT_PREDICTABILITY_WINDOW,
  DEFAULT_VELOCITY_WINDOW,
  countsForVelocity,
  predictability,
  sprintsByEndDate,
  velocity,
  type SayDoGrade,
} from "@/lib/sprints/metrics";
import { pointsAtNextLength, type PointsAtNextLength } from "@/lib/sprints/at-next-length";
import { normalizeCadence, type CeremonyCadence } from "@/lib/sprints/cadence";
import { velocityPerPersonDay, type PerPersonDay } from "@/lib/sprints/capacity";
import { comingSprint, comparablePoints, nextSprint } from "@/lib/sprints/next-sprint";
import {
  CEREMONY_CADENCE_ID,
  type CapacityPlan,
  type CeremonyCadenceDoc,
  type Sprint,
} from "@/lib/stores/workspace-types";

const KIND_SPRINT = "workspace:sprint";
/** MUST match registerCollection("capacityPlan", …) in workspace-store.ts. */
const KIND_CAPACITY = "workspace:capacityPlan";
const KIND_CADENCE = "workspace:ceremonyCadence";

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Finished sprints → parallel velocity + committed series, oldest first by end date. */
function seriesFrom(sprints: Sprint[], cadence: CeremonyCadence) {
  const done = sprintsByEndDate(sprints.filter(countsForVelocity));
  return {
    velocities: done.map((s) => s.pointsCompleted ?? 0),
    committed: done.map((s) => (Number.isFinite(s.pointsPlanned) ? s.pointsPlanned : 0)),
    // What the trend is read from: per working day when the lengths differ.
    comparable: comparablePoints(done, sprints, cadence).values,
    // What the consistency is read from, in points, as the page's Spread is.
    atNext: pointsAtNextLength(done, sprints, cadence),
  };
}

/** Commitment reliability — % of the sprints with a commitment that met or
 *  beat it (pass/fail; the graded say/do is `sayDo`). Null when none has one
 *  (an explicit `velocities` array, sprints brought in from a tracker): a
 *  sprint that promised nothing didn't keep a promise. */
function reliabilityOf(velocities: number[], committed: number[] | null): number | null {
  if (!committed || committed.length !== velocities.length) return null;
  let considered = 0;
  let met = 0;
  for (let i = 0; i < velocities.length; i++) {
    if (committed[i] <= 0) continue;
    considered++;
    if (velocities[i] >= committed[i]) met++;
  }
  return considered > 0 ? Math.round((met / considered) * 100) : null;
}

/** An explicit `velocities` array as finished sprints, oldest first, without dates. */
const sprintsFromArray = (velocities: number[]): Sprint[] =>
  velocities.map((p, i) => ({
    id: `v${i + 1}`,
    name: `Sprint ${i + 1}`,
    startDate: "",
    endDate: "",
    // A 0 in the list is a sprint that finished nothing, not one without points.
    pointsPlanned: p === 0 ? 1 : 0,
    pointsCompleted: p,
    status: "completed",
  }));

type NextSprintDates = Pick<Sprint, "startDate" | "endDate">;

function computeMetrics(
  velocities: number[],
  committed: number[] | null,
  sprints: Sprint[],
  {
    next,
    cadence,
    comparable = velocities,
    atNext = { points: velocities, days: null, at: null },
  }: {
    next?: NextSprintDates;
    cadence?: CeremonyCadence;
    comparable?: number[];
    atNext?: PointsAtNextLength;
  } = {}
) {
  const n = velocities.length;
  const commitmentReliability = reliabilityOf(velocities, committed);
  if (n === 0) {
    return {
      count: 0,
      average: 0,
      rollingAverage: 0,
      trend: "none" as const,
      trendSignificant: false,
      predictability: 0,
      predictabilityWorkingDays: null as number | null,
      commitmentReliability,
      forecastNext: null as null | ForecastOut,
      velocities,
    };
  }
  const sum = velocities.reduce((a, b) => a + b, 0);
  const average = sum / n;
  const last3 = velocities.slice(-3);
  const rollingAverage = last3.reduce((a, b) => a + b, 0) / last3.length;
  const mean = atNext.points.reduce((a, b) => a + b, 0) / n;
  const variance = atNext.points.reduce((a, v) => a + (v - mean) ** 2, 0) / n;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  // Velocity consistency: 100 = perfectly steady; lower = noisier.
  // Coefficient-of-variation based, clamped to [0, 100].
  const consistency = Math.max(0, Math.min(100, Math.round((1 - cv) * 100)));
  const mk = mannKendall(comparable); // needs ≥5 points, else trend "none"
  // No range, no forecast: that takes four sprints, as on the page.
  const fc = nextSprint(sprints, { next, cadence });
  const forecastNext: ForecastOut | null =
    fc && fc.low80 !== null && fc.high80 !== null
      ? {
          yHat: fc.points,
          lower80: fc.low80,
          upper80: fc.high80,
          pointsPerWorkingDay: fc.byLength ? Math.round(fc.byLength.perDay * 100) / 100 : null,
          workingDays: fc.byLength ? fc.byLength.days : null,
        }
      : null;
  return {
    count: n,
    average: round1(average),
    rollingAverage: round1(rollingAverage),
    trend: mk.trend,
    trendSignificant: mk.significant,
    predictability: consistency,
    predictabilityWorkingDays: atNext.days,
    commitmentReliability,
    forecastNext,
    velocities,
  };
}

interface ForecastOut {
  yHat: number;
  lower80: number;
  upper80: number;
  /** Set when the sprints' lengths differ: yHat is this pace times `workingDays`. */
  pointsPerWorkingDay: number | null;
  workingDays: number | null;
}

interface SayDoOut {
  perSprint: {
    sprintId: string;
    name: string;
    committed: number;
    completed: number;
    pct: number;
    grade: SayDoGrade;
  }[];
  met: number;
  close: number;
  missed: number;
  over: number;
  considered: number;
  /** % of them that met it (90–110%); null with none. */
  metPct: number | null;
  meanPct: number | null;
  window: number;
}

/** The page's numbers, from the shared libs (see the file comment). */
function sharedNumbers(sprints: Sprint[], plans: CapacityPlan[]) {
  const v = velocity(sprints, { window: DEFAULT_VELOCITY_WINDOW });
  const p = predictability(sprints, { window: DEFAULT_PREDICTABILITY_WINDOW });
  const byId = new Map(sprints.map((s) => [s.id, s]));
  const sayDo: SayDoOut = {
    perSprint: p.sprints.map((s) => ({
      sprintId: s.sprintId,
      name: s.name,
      committed: byId.get(s.sprintId)?.pointsPlanned ?? 0,
      completed: byId.get(s.sprintId)?.pointsCompleted ?? 0,
      pct: s.pct,
      grade: s.grade,
    })),
    ...p.byGrade,
    considered: p.count,
    metPct: p.pct,
    meanPct: p.meanSayDoPct,
    window: DEFAULT_PREDICTABILITY_WINDOW,
  };
  const pd = velocityPerPersonDay(sprints, plans, { window: DEFAULT_VELOCITY_WINDOW });
  return {
    velocity: {
      average: v.average,
      count: v.count,
      window: DEFAULT_VELOCITY_WINDOW,
      sprintIds: v.sprintIds,
      ...(v.unpointed ? { unpointed: v.unpointed } : {}),
    },
    sayDo: sayDo as SayDoOut | null,
    perPersonDay: pd as { average: number | null; count: number; perSprint: PerPersonDay[] } | null,
  };
}

/** For an explicit array: the shared velocity over it (oldest first), no say/do or capacity. */
function sharedFromArray(velocities: number[]) {
  const v = velocity(sprintsFromArray(velocities), { window: DEFAULT_VELOCITY_WINDOW });
  return {
    velocity: {
      average: v.average,
      count: v.count,
      window: DEFAULT_VELOCITY_WINDOW,
      sprintIds: [] as string[],
    },
    sayDo: null,
    perPersonDay: null,
  };
}

function compute(sprints: Sprint[], plans: CapacityPlan[], cadence: CeremonyCadence) {
  const { velocities, committed, comparable, atNext } = seriesFrom(sprints, cadence);
  // The sprint the page's forecast is for.
  const next = comingSprint(sprints, cadence);
  return {
    ...computeMetrics(velocities, committed, sprints, { next, cadence, comparable, atNext }),
    ...sharedNumbers(sprints, plans),
  };
}

const computeFromArray = (velocities: number[]) => ({
  ...computeMetrics(velocities, null, sprintsFromArray(velocities)),
  ...sharedFromArray(velocities),
});

const paramsSchema = z.object({
  velocities: z
    .array(z.number())
    .optional()
    .describe(
      "Explicit per-sprint completed points (oldest→newest) to compute on. Omit to use the finished sprints from the workspace."
    ),
});

// ──────── tool.velocity.compute ────────
registry.register({
  id: "tool.velocity.compute",
  toolId: "tool.velocity",
  name: "compute",
  category: "read",
  description:
    "Velocity as the Velocity page shows it, from the workspace's finished sprints (status completed with pointsCompleted), oldest first by END date — or from an explicit `velocities` array. Params: {velocities?: number[]}. Returns the page's numbers: velocity {average (mean completed points of the last 3 finished sprints by end date; null with none), count, window: 3, sprintIds, unpointed? (with no average: how many sprints were closed with no points planned or done, as a team that doesn't estimate does)}; sayDo {perSprint: {sprintId, name, committed, completed, pct, grade: met (90–110%) | close (70–90%) | missed (<70%) | over (>110%)}[], met, close, missed, over, considered, metPct, meanPct, window: 6} over the latest 6 pointed sprints (null for an explicit array); perPersonDay {average (Σ points ÷ Σ available person-days over the last 3 finished sprints that have their own capacity plan, 2 dp; null with none), count, perSprint: {sprintId, points, personDays, perDay}[]} (null for an explicit array). Also the older fields: count, average (every finished sprint), rollingAverage (last 3), trend (up/down/none, Mann-Kendall; by points per working day when sprint lengths differ), trendSignificant, predictability (0-100 velocity CONSISTENCY, coefficient-of-variation based — not the page's say/do; when sprint lengths differ, each sprint's points are first put at the next one's length), predictabilityWorkingDays (that length; null when lengths are alike), commitmentReliability (0-100, % of the sprints with a commitment that met or beat it, pass/fail; null when none has one and for an explicit array), forecastNext {yHat (the page's forecast: the velocity, or, when sprint lengths differ by more than a tenth, points per working day × the next sprint's working days), lower80, upper80 (80% prediction interval, from the spread of the last 6 at most), pointsPerWorkingDay, workingDays (both null when lengths are alike)} | null under 4 sprints, velocities. Quote averages from 3 sprints, spread from 5, a forecast from 4 and a trend from 6 (MIN_SAMPLE). Read only.",
  paramsSchema,
  handler: async (params) => {
    if (params.velocities) {
      return computeFromArray(params.velocities);
    }
    const ws = useWorkspaceStore.getState();
    return compute(
      ws.sprints ?? [],
      ws.capacityPlans ?? [],
      normalizeCadence((ws.ceremonyCadences ?? []).find((d) => d.id === CEREMONY_CADENCE_ID))
    );
  },
  mcpHandler: async (params, ctx) => {
    if (params.velocities) {
      return computeFromArray(params.velocities);
    }
    const [sprints, plans, cadence] = await Promise.all([
      serverListEntities<Sprint>(ctx.userId, KIND_SPRINT),
      serverListEntities<CapacityPlan>(ctx.userId, KIND_CAPACITY),
      serverGetEntity<CeremonyCadenceDoc>(ctx.userId, KIND_CADENCE, CEREMONY_CADENCE_ID),
    ]);
    return compute(sprints, plans, normalizeCadence(cadence));
  },
});
