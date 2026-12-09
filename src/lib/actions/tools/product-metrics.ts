/**
 * Product Metrics — tool-local actions.
 *
 * Category: Outcomes & Pulse (tools plan, phase 2)
 *
 * Agent surface: tool.product_metrics.*
 * Backing CRUD : workspace.product_metric.* (the Phase 43 entity the page
 *                and the EBM Dashboard read). These verbs keep the page's
 *                rules (lib/product-metrics/model `metricRuleProblems`): one
 *                North Star, at most five inputs, one metric per funnel
 *                stage and per HEART feature and category, at most 60.
 *
 *   1. list_state        — the North Star with its inputs, HEART by feature,
 *                          the funnel's latest period, every metric's latest
 *                          reading, change, progress and trend, the verdict.
 *   2. add_reading       — one dated reading on a metric (a second on the
 *                          same day replaces the first).
 *   3. add_funnel_period — one day's counts for the funnel stages at once.
 *   4. set_north_star    — make a metric the North Star (the old one becomes
 *                          a plain metric first).
 *   5. suggest_metrics   — read only: the page's own templates for a
 *                          framework (Ask Amr's answer without AI).
 *
 * All act on the user's own data, so all are offered to a visitor's Amr.
 * The page logs history; these verbs don't.
 */

import { nanoid } from "nanoid";
import { z } from "zod";
import { registry } from "../registry";
import { dateWords, detailLine, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverListEntities, serverUpsertEntity } from "../server-store";
import {
  AARRR_STAGES,
  PRODUCT_METRIC_KIND,
  PRODUCT_GOAL_KIND,
  type AarrrStage,
  type ProductGoal,
  type ProductMetric,
} from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";
import { formatMetric } from "@/lib/hypotheses/model";
import { latestCheckInDay } from "@/lib/okrs/progress";
import { productGoalLine } from "@/lib/product-goal/model";
import { isExampleId } from "@/lib/utils/example-id";
import {
  READING_ID_PREFIX,
  READING_NOTE_MAX,
  funnelView,
  heartView,
  latestReading,
  metricChange,
  metricProgress,
  metricRuleProblems,
  metricTrend,
  metricsVerdict,
  northStarView,
  previousReading,
  stageMetrics,
  usableMetrics,
  validateReading,
  withReading,
  type ReadingValues,
} from "@/lib/product-metrics/model";
import { METRIC_FRAMEWORKS, metricTemplates } from "@/lib/product-metrics/templates";

const ws = () => useWorkspaceStore.getState();

/** Where reads and writes go, in the browser or on the server. */
interface MetricsStore {
  /** Over MCP the server's day may be behind the user's (latestCheckInDay). */
  onServer: boolean;
  all(): Promise<ProductMetric[]>;
  put(rows: ProductMetric[]): Promise<void>;
  goals(): Promise<ProductGoal[]>;
}

const browserStore: MetricsStore = {
  onServer: false,
  all: async () => ws().productMetrics ?? [],
  put: async (rows) => {
    for (const r of rows) ws().upsertProductMetric(r);
  },
  goals: async () => ws().productGoals ?? [],
};

const serverStore = (userId: string): MetricsStore => ({
  onServer: true,
  all: () => serverListEntities<ProductMetric>(userId, PRODUCT_METRIC_KIND),
  put: async (rows) => {
    for (const r of rows) await serverUpsertEntity<ProductMetric>(userId, PRODUCT_METRIC_KIND, r);
  },
  goals: () => serverListEntities<ProductGoal>(userId, PRODUCT_GOAL_KIND),
});

/** One metric as list_state reads it. */
function metricSummary(m: ProductMetric) {
  const latest = latestReading(m);
  const before = previousReading(m);
  const change = metricChange(m);
  const trend = metricTrend(m);
  return {
    id: m.id,
    name: m.name,
    ...(m.definition ? { definition: m.definition } : {}),
    ...(m.unit ? { unit: m.unit } : {}),
    direction: m.direction,
    ...(m.baseline !== undefined ? { baseline: m.baseline } : {}),
    ...(m.target !== undefined ? { target: m.target } : {}),
    ...(m.owner ? { owner: m.owner } : {}),
    ...(m.role ? { role: m.role } : {}),
    ...(m.heart ? { heart: m.heart } : {}),
    ...(m.aarrr ? { aarrr: m.aarrr } : {}),
    ...(m.kva ? { kva: m.kva } : {}),
    ...(m.source ? { source: m.source } : {}),
    latest: latest ? { date: latest.date, value: latest.value } : null,
    previous: before ? { date: before.date, value: before.value } : null,
    change: change?.delta ?? null,
    better: change?.better ?? null,
    progress: metricProgress(m),
    trend: trend.word,
    readings: m.readings?.length ?? 0,
    example: isExampleId(m.id),
  };
}

async function listState(store: MetricsStore) {
  const all = usableMetrics(await store.all());
  const today = todayLocalISO();
  const { northStar, inputs } = northStarView(all);
  const funnel = funnelView(all);
  return {
    verdict: metricsVerdict(all, today),
    productGoal: productGoalLine(await store.goals()),
    northStar: northStar ? metricSummary(northStar) : null,
    inputs: inputs.map(metricSummary),
    heart: heartView(all).map((g) => ({
      feature: g.feature,
      categories: Object.fromEntries(
        Object.entries(g.rows).map(([category, m]) => [category, m ? m.id : null])
      ),
    })),
    funnel: {
      date: funnel.date,
      previousDate: funnel.previousDate,
      nested: funnel.nested,
      leakiest: funnel.leakiest,
      stages: funnel.stages.map((s) => ({
        stage: s.stage,
        metricId: s.metric?.id ?? null,
        count: s.count,
        ofBefore: s.ofBefore,
        ofAcquired: s.ofAcquired,
        change: s.change,
      })),
    },
    metrics: all.map(metricSummary),
    exampleLoaded: all.some((m) => isExampleId(m.id)),
  };
}

// ──────── tool.product_metrics.list_state ────────
registry.register({
  id: "tool.product_metrics.list_state",
  toolId: "tool.product_metrics",
  name: "list_state",
  category: "read",
  description:
    "Read Product Metrics as the page shows it. Returns {verdict, productGoal: string | null, northStar: Metric | null, inputs: Metric[], heart: {feature, categories: {happiness|engagement|adoption|retention|task-success: metricId}}[], funnel: {date (the latest day with an acquisition reading and another stage's), previousDate, nested (false when a share passes 100%: the counts don't nest), leakiest: activation|retention|null, stages: {stage, metricId, count, ofBefore (activation: of acquisition, retention: of activation, referral and revenue: of retention; 0..1), ofAcquired, change (ofBefore minus the period before's)}[]}, metrics: Metric[], exampleLoaded}. Metric = {id, name, definition?, unit?, direction, baseline?, target?, owner?, role?, heart?, aarrr?, kva?, source?, latest: {date, value} | null, previous, change (latest − previous), better (moved the right way; null when unchanged), progress (0..1 to the target, null = not measured), trend: rising|falling|flat|null (null under 6 readings), readings (count), example}. Example rows are flagged; the North Star and funnel read the team's own rows when it has any.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_p, ctx) => listState(serverStore(ctx.userId)),
});

// ──────── tool.product_metrics.add_reading ────────
const DayParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD")
  .optional()
  .describe("The day of the reading, YYYY-MM-DD. Default today. Never a later day.");

const AddReadingParams = z.object({
  metricId: z.string().min(1).max(200),
  value: z.number().finite(),
  date: DayParam,
  note: z.string().trim().max(READING_NOTE_MAX).optional(),
});

/** What add_reading writes, or why not ("invalid": the form's own check, which the verb throws). */
type ReadingPlan =
  | { reason: "not_found" | "older_than_kept" }
  | { reason: "invalid"; message: string }
  | {
      metric: ProductMetric;
      next: ProductMetric;
      readingId: string;
      reading: ReadingValues;
      replaced: boolean;
    };

/**
 * add_reading's plan: the metric with the reading added (one a day, the
 * newest 52 kept), or why not. Writes nothing: shared by the write and its
 * confirm card.
 */
function planReading(
  all: readonly ProductMetric[],
  p: z.infer<typeof AddReadingParams>,
  onServer: boolean
): ReadingPlan {
  const metric = all.find((m) => m.id === p.metricId);
  if (!metric) return { reason: "not_found" };
  const today = todayLocalISO();
  const checked = validateReading(
    { date: p.date ?? today, value: String(p.value), note: p.note ?? "" },
    latestCheckInDay(today, onServer)
  );
  if (!checked.ok) {
    return {
      reason: "invalid",
      message: `${Object.values(checked.errors).join(" ")} Nothing was saved.`,
    };
  }
  const readingId = `${READING_ID_PREFIX}${nanoid(8)}`;
  const reading = checked.values;
  const {
    metric: next,
    replaced,
    kept,
  } = withReading(
    metric,
    {
      id: readingId,
      date: reading.date,
      value: reading.value,
      ...(reading.note ? { note: reading.note } : {}),
    },
    new Date().toISOString()
  );
  if (!kept) return { reason: "older_than_kept" };
  return { metric, next, readingId, reading, replaced };
}

async function addReading(store: MetricsStore, p: z.infer<typeof AddReadingParams>) {
  const plan = planReading(await store.all(), p, store.onServer);
  if ("reason" in plan) {
    if (plan.reason === "invalid") throw new Error(plan.message);
    return { recorded: false as const, reason: plan.reason };
  }
  const { next, readingId, reading, replaced } = plan;
  await store.put([next]);
  const latest = latestReading(next);
  return {
    recorded: true as const,
    readingId,
    date: reading.date,
    replaced,
    latest: latest ? { date: latest.date, value: latest.value } : null,
    change: metricChange(next)?.delta ?? null,
  };
}

/**
 * add_reading's confirm card line, in the words of the page's reading form:
 * the metric by its name, the value with its unit, the day and the note
 * ("Metric: “Weekly teams” · Value: 42 teams · Day: 8 Dec 2026"), and when
 * the day has a reading already, that this one replaces it. Null, for the
 * arguments read one by one, when add_reading would refuse or throw (its
 * own plan).
 */
function addReadingDetail(p: z.infer<typeof AddReadingParams>): string | null {
  const plan = planReading(ws().productMetrics ?? [], p, false);
  if ("reason" in plan) return null;
  const { metric, reading, replaced } = plan;
  const fields: DetailField[] = [
    ["Metric", quotedWords(metric.name)],
    ["Value", formatMetric(reading.value, metric.unit)],
    ["Day", dateWords(reading.date) ?? reading.date],
  ];
  if (replaced) fields.push(["Replaces that day's reading", ""]);
  if (reading.note) fields.push(["Note", quotedWords(reading.note)]);
  return detailLine(fields, 4);
}

registry.register({
  id: "tool.product_metrics.add_reading",
  toolId: "tool.product_metrics",
  name: "add_reading",
  category: "write",
  description:
    "Record one dated reading on a product metric (also an EBM measure's reading). A second reading on the same day replaces the first; the newest 52 are kept, so a reading older than all 52 is not saved. The day defaults to today and can't be later. Returns {recorded: true, readingId, date, replaced, latest: {date, value}, change (latest − the reading before, or null)} or {recorded: false, reason: not_found | older_than_kept}.",
  paramsSchema: AddReadingParams,
  confirmDetail: addReadingDetail,
  handler: async (p) => addReading(browserStore, p),
  mcpHandler: async (p, ctx) => addReading(serverStore(ctx.userId), p),
});

// ──────── tool.product_metrics.add_funnel_period ────────
const Count = z.number().int().min(0);
const FunnelParams = z.object({
  date: DayParam,
  counts: z
    .object(
      Object.fromEntries(AARRR_STAGES.map((s) => [s, Count.optional()])) as Record<
        AarrrStage,
        z.ZodOptional<typeof Count>
      >
    )
    .describe(
      "People at each stage on that day: acquisition and at least one other stage (activation, retention, referral, revenue)."
    ),
});

async function addFunnelPeriod(store: MetricsStore, p: z.infer<typeof FunnelParams>) {
  const given = AARRR_STAGES.filter((s) => typeof p.counts[s] === "number");
  if (!given.includes("acquisition") || given.length < 2) {
    return {
      recorded: false as const,
      reason: "need_acquisition_and_another" as const,
    };
  }
  const all = await store.all();
  const byStage = stageMetrics(all.filter((m) => !isExampleId(m.id)));
  const missing = given.filter((s) => !byStage[s]);
  if (missing.length > 0) {
    return { recorded: false as const, reason: "no_stage_metric" as const, stages: missing };
  }
  const today = todayLocalISO();
  const date = p.date ?? today;
  const checked = validateReading(
    { date, value: "0", note: "" },
    latestCheckInDay(today, store.onServer)
  );
  if (!checked.ok) {
    throw new Error(`${Object.values(checked.errors).join(" ")} Nothing was saved.`);
  }
  const now = new Date().toISOString();
  const results = given.map((s) =>
    withReading(
      byStage[s] as ProductMetric,
      { id: `${READING_ID_PREFIX}${nanoid(8)}`, date, value: p.counts[s] as number },
      now
    )
  );
  const dropped = given.filter((_, i) => !results[i].kept);
  if (dropped.length > 0) {
    return { recorded: false as const, reason: "older_than_kept" as const, stages: dropped };
  }
  const writes = results.map((r) => r.metric);
  await store.put(writes);
  const merged = all.map((m) => writes.find((w) => w.id === m.id) ?? m);
  const funnel = funnelView(merged.filter((m) => !isExampleId(m.id)));
  return {
    recorded: true as const,
    date,
    stages: given,
    nested: funnel.nested,
    leakiest: funnel.leakiest,
  };
}

registry.register({
  id: "tool.product_metrics.add_funnel_period",
  toolId: "tool.product_metrics",
  name: "add_funnel_period",
  category: "write",
  description:
    "Record one period of the AARRR funnel: one reading on each stage's metric for the same day (default today, never later). Needs acquisition and at least one other stage, and a metric on each stage given (the team's own; set them up with workspace.product_metric.create and aarrr). Each stage keeps its newest 52 readings, so a day older than all of a stage's is not saved (older_than_kept, nothing written). Returns {recorded: true, date, stages, nested, leakiest} or {recorded: false, reason: need_acquisition_and_another | no_stage_metric | older_than_kept, stages?}.",
  paramsSchema: FunnelParams,
  handler: async (p) => addFunnelPeriod(browserStore, p),
  mcpHandler: async (p, ctx) => addFunnelPeriod(serverStore(ctx.userId), p),
});

// ──────── tool.product_metrics.set_north_star ────────
const NorthStarParams = z.object({ metricId: z.string().min(1).max(200) });

/** What set_north_star writes, or why not ("invalid": the page's rules, which the verb throws). */
type NorthStarPlan =
  | { reason: "not_found" | "already" }
  | { reason: "invalid"; message: string }
  | {
      target: ProductMetric;
      previous: ProductMetric | undefined;
      cleared: ProductMetric | null;
      next: ProductMetric;
    };

/**
 * set_north_star's plan: the metric made the North Star and the old one (of
 * the same kind, real or example) made a plain metric, or why not. Writes
 * nothing: shared by the write and its confirm card.
 */
function planNorthStar(
  all: readonly ProductMetric[],
  p: z.infer<typeof NorthStarParams>
): NorthStarPlan {
  const target = all.find((m) => m.id === p.metricId);
  if (!target) return { reason: "not_found" };
  if (target.role === "north-star") return { reason: "already" };
  const now = new Date().toISOString();
  const example = isExampleId(target.id);
  const previous = all.find(
    (m) => m.id !== target.id && m.role === "north-star" && isExampleId(m.id) === example
  );
  const cleared = previous ? { ...previous, role: undefined, updatedAt: now } : null;
  const next: ProductMetric = { ...target, role: "north-star", updatedAt: now };
  const after = all.map((m) => (m.id === cleared?.id ? cleared : m));
  const problems = metricRuleProblems(next, after);
  if (problems.length > 0) {
    return { reason: "invalid", message: `${problems.join(" ")} Nothing was saved.` };
  }
  return { target, previous, cleared, next };
}

async function setNorthStar(store: MetricsStore, p: z.infer<typeof NorthStarParams>) {
  const plan = planNorthStar(await store.all(), p);
  if ("reason" in plan) {
    if (plan.reason === "invalid") throw new Error(plan.message);
    return { set: false as const, reason: plan.reason };
  }
  const { previous, cleared, next } = plan;
  if (cleared) {
    const { role: _r, ...rest } = cleared;
    void _r;
    await store.put([rest as ProductMetric]);
  }
  await store.put([next]);
  return { set: true as const, metricId: next.id, previous: previous?.id ?? null };
}

/**
 * set_north_star's confirm card line: the metric by its name, and the North
 * Star it replaces, which becomes a plain metric ("Metric: “Weekly teams” ·
 * Replaces: “Monthly revenue”"). Null, for the arguments read one by one,
 * when set_north_star would refuse or throw (its own plan).
 */
function northStarDetail(p: z.infer<typeof NorthStarParams>): string | null {
  const plan = planNorthStar(ws().productMetrics ?? [], p);
  if ("reason" in plan) return null;
  const fields: DetailField[] = [["Metric", quotedWords(plan.target.name)]];
  if (plan.previous) fields.push(["Replaces", quotedWords(plan.previous.name)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.product_metrics.set_north_star",
  toolId: "tool.product_metrics",
  name: "set_north_star",
  category: "write",
  description:
    "Make a product metric the North Star. The current North Star becomes a plain metric first (one North Star at a time). Agree it with the user before calling: the North Star is the one number the whole product works towards. Returns {set: true, metricId, previous: metricId | null} or {set: false, reason: not_found | already}.",
  paramsSchema: NorthStarParams,
  confirmDetail: northStarDetail,
  handler: async (p) => setNorthStar(browserStore, p),
  mcpHandler: async (p, ctx) => setNorthStar(serverStore(ctx.userId), p),
});

// ──────── tool.product_metrics.suggest_metrics ────────
registry.register({
  id: "tool.product_metrics.suggest_metrics",
  toolId: "tool.product_metrics",
  name: "suggest_metrics",
  category: "read",
  description:
    "Suggest metrics without saving anything, from the page's own templates: north-star (one North Star and three inputs), heart (the five categories for a feature) or aarrr (the five funnel stages), leaving out names in existing. Returns {metrics: {name, definition?, unit?, direction, role?, heartCategory?, goal?, signal?, aarrrStage?}[]}. Save the ones the user picks with workspace.product_metric.create.",
  paramsSchema: z.object({
    framework: z.enum(METRIC_FRAMEWORKS),
    feature: z.string().trim().max(120).optional().describe("The feature a HEART set is for."),
    existing: z.array(z.string().max(200)).max(60).optional(),
  }),
  handler: async ({ framework, feature, existing }) => ({
    metrics: metricTemplates({ framework, feature, existing: existing ?? [] }),
  }),
});
