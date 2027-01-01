/**
 * SLO & Error Budget Builder — tool-local actions.
 *
 * Category: Engineering Excellence (squad S7)
 * Tool:     Define SLI/SLO targets and track error-budget burn.
 *
 * Agent surface: tool.slo_builder.*
 * Backing CRUD : workspace.slo_builder.* (auto-generated). Singleton: one
 *                SloBuilder document (slos[] + burns[]) under a fixed id.
 *
 *   1. list_state            — per-SLO error budget + burned + remaining.
 *   2. compute_error_budget  — pure: target + windowDays → budget minutes.
 *   3. add_slo               — define an SLO.
 *   4. record_burn           — log error-minutes against an existing SLO.
 *
 * Entity kind "workspace:sloBuilder" + the fixed SB_ID match
 * slo-builder-client.tsx, so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { countWords, detailLine, percentWords, quotedWords } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import {
  fitsDailyBudget,
  budgetMinutes,
  budgetState,
  budgetStatus,
  windowOf,
  WINDOW_DAYS_MAX,
  worthReview,
} from "@/lib/slo/budget";
import { latestCheckInDay } from "@/lib/okrs/progress";
import { isIsoDate } from "@/lib/sprints/calendar";
import { todayLocalISO } from "@/lib/utils/formatters";
import type { SloBuilder, SloDefinition, SloBurn } from "@/lib/stores/workspace-types";

const KIND_SLO = "workspace:sloBuilder";
// MUST match SB_ID in slo-builder-client.tsx.
const SB_ID = "sloBuilder:current";

const ws = () => useWorkspaceStore.getState();

const round2 = (n: number) => Math.round(n * 100) / 100;

function emptyDoc(): SloBuilder {
  return { id: SB_ID, slos: [], burns: [] };
}

function browserDoc(): SloBuilder | null {
  return (ws().sloBuilders ?? []).find((d) => d.id === SB_ID) ?? null;
}

function summarize(doc: SloBuilder | null) {
  const slos = doc?.slos ?? [];
  const burns = doc?.burns ?? [];
  const today = todayLocalISO();
  // The page's own numbers (lib/slo/budget): errors older than the rolling
  // window no longer count. This used to add up every burn ever logged, so
  // an agent read a budget as burned long after the page had it back.
  const perSlo = slos.map((slo) => {
    const s = budgetState(slo, burns, today);
    return {
      sloId: slo.id,
      name: slo.name,
      target: slo.target,
      windowDays: windowOf(slo),
      budgetMinutes: round2(s.budget),
      burnedMinutes: round2(s.used),
      budgetRemainingMinutes: round2(s.left),
      // A fraction of the budget (1 = all of it). A zero budget (target 1)
      // has no room for errors, so any burned minute burns all of it (the
      // page reads "Budget burned"); it read 0 here, i.e. nothing burned.
      budgetBurnedPct: s.budget > 0 ? round2(s.used / s.budget) : s.burned ? 1 : 0,
      burnedMinutesAllTime: round2(s.usedAllTime),
      burnRate7d: s.recent.days === 7 && s.recent.rate !== null ? round2(s.recent.rate) : null,
      recentBurnRate: s.recent.rate === null ? null : round2(s.recent.rate),
      recentDays: s.recent.days,
      cappedDays: s.cappedDays,
      burnRateWindow: s.average.rate === null ? null : round2(s.average.rate),
      runsOutOn: s.runsOutOn,
      recoversOn: s.recoversOn,
      status: budgetStatus(s).label,
      largestIncident: s.biggest && {
        date: s.biggest.on,
        budgetPct: Math.round(s.biggest.pct * 10) / 10,
        review: worthReview(s),
      },
    };
  });
  return {
    exists: doc !== null,
    sloCount: slos.length,
    burnCount: burns.length,
    slos,
    perSlo,
  };
}

// ──────── tool.slo_builder.list_state ────────
registry.register({
  id: "tool.slo_builder.list_state",
  toolId: "tool.slo_builder",
  name: "list_state",
  category: "read",
  description:
    "Summarise SLOs + error-budget burn. Returns {exists, sloCount, burnCount, slos, perSlo: {sloId, name, target, windowDays, budgetMinutes, burnedMinutes, budgetRemainingMinutes, budgetBurnedPct, burnedMinutesAllTime, burnRate7d (null for windows under 7 days), recentBurnRate, recentDays, cappedDays (dates capped at 1440 min), burnRateWindow, runsOutOn, recoversOn, status, largestIncident}[]}. burnedMinutes counts the SLO's rolling window only (the last windowDays days), as the page does; burnedMinutesAllTime counts everything. A burn rate of 1 uses the whole budget in one window; runsOutOn is the date the budget runs out at the pace over recentDays (null when it lasts), recoversOn the date a burned budget has room again with no new errors. status is the page's label ('At risk' only when the budget runs out at that pace); largestIncident is the biggest single entry in the window with its share of the budget in %; its review is true when the page asks to review it (20% or more). budgetBurnedPct is burnedMinutes / budgetMinutes as a fraction (0.5 = half, above 1 = overspent); with a zero budget (target 1) it is 1 once any minute is burned, else 0.",
  paramsSchema: z.object({}),
  handler: async () => summarize(browserDoc()),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<SloBuilder>(ctx.userId, KIND_SLO, SB_ID);
    return summarize(doc ?? null);
  },
});

// ──────── tool.slo_builder.compute_error_budget ────────
// Pure: target (0..1) + windowDays → allowed error minutes over the window.
registry.register({
  id: "tool.slo_builder.compute_error_budget",
  toolId: "tool.slo_builder",
  name: "compute_error_budget",
  category: "read",
  description:
    "Compute the error budget for an SLO: (1 - target) × windowDays × 24 × 60 minutes. Returns {budgetMinutes}. Pure — no persistence.",
  paramsSchema: z.object({
    target: z.number().min(0).max(1).describe("0..1, e.g. 0.999 for 99.9%."),
    windowDays: z.number().positive().max(WINDOW_DAYS_MAX),
  }),
  handler: async (params) => ({
    budgetMinutes: round2(budgetMinutes(params)),
  }),
  // No mcpHandler — pure compute runs identically on server and client.
});

/**
 * add_slo's confirm card line, as the page's form labels it: the target as
 * the percent the form takes (it is stored 0..1, so 0.999 reads "99.9%",
 * never "0.999") and the window in days. The SLI's description comes last,
 * so the target is never the one counted in "1 more".
 */
function addSloConfirmDetail(params: {
  name: string;
  sliDescription: string;
  target: number;
  windowDays: number;
}): string {
  return detailLine([
    ["Name", quotedWords(params.name)],
    ["Target", percentWords(params.target)],
    ["Window", countWords(params.windowDays, "day")],
    ["SLI description", quotedWords(params.sliDescription)],
  ]);
}

// ──────── tool.slo_builder.add_slo ────────
registry.register({
  id: "tool.slo_builder.add_slo",
  toolId: "tool.slo_builder",
  name: "add_slo",
  category: "write",
  requiresConfirmation: false,
  description:
    "Define an SLO. target is 0..1 (e.g. 0.999); windowDays is the rolling window. Creates the doc if absent. Returns {added: true, id}.",
  paramsSchema: z.object({
    name: z.string().min(1).max(200),
    sliDescription: z.string().min(1).max(1000),
    target: z.number().min(0).max(1),
    windowDays: z.number().positive().max(WINDOW_DAYS_MAX),
    description: z.string().max(2000).optional(),
  }),
  confirmDetail: addSloConfirmDetail,
  handler: async (params) => {
    const base = browserDoc() ?? emptyDoc();
    const slo: SloDefinition = { id: crypto.randomUUID(), ...params };
    ws().upsertSloBuilder({ ...base, id: SB_ID, slos: [...base.slos, slo] });
    return { added: true, id: slo.id };
  },
  mcpHandler: async (params, ctx) => {
    const base = (await serverGetEntity<SloBuilder>(ctx.userId, KIND_SLO, SB_ID)) ?? emptyDoc();
    const slo: SloDefinition = { id: crypto.randomUUID(), ...params };
    await serverUpsertEntity<SloBuilder>(ctx.userId, KIND_SLO, {
      ...base,
      id: SB_ID,
      slos: [...base.slos, slo],
    });
    return { added: true, id: slo.id };
  },
});

// ──────── tool.slo_builder.record_burn ────────
// Refuses to record against an unknown SLO (an orphan burn would never show
// in any SLO's budget), and a day still to come, as the page's form does: it
// stayed in the log and counted in no budget until that day. Additive → no
// confirmation.
registry.register({
  id: "tool.slo_builder.record_burn",
  toolId: "tool.slo_builder",
  name: "record_burn",
  category: "write",
  requiresConfirmation: false,
  description:
    "Record error-minutes against an existing SLO (date defaults to today, never in the future). For a partial outage, send minutes × the share of requests that failed: 30 minutes at 20% is 6. Returns {added: false} when the sloId is unknown, {added: false, reason: 'future_date'} for a day still to come, {added: false, reason: 'daily_limit'} for more than 1440 effective minutes per day, else {added: true, id}.",
  paramsSchema: z.object({
    sloId: z.string(),
    errorMinutes: z.number().min(0),
    date: z
      .string()
      .refine(isIsoDate, "Use a real date as YYYY-MM-DD.")
      .optional()
      .describe("YYYY-MM-DD; defaults to today, never in the future."),
  }),
  handler: async (params) => {
    const base = browserDoc();
    if (!base || !base.slos.some((s) => s.id === params.sloId)) return { added: false };
    if (isFuture(params.date, todayLocalISO(), false)) return FUTURE;
    const burn = newBurn(params);
    if (!fitsDailyBudget(burn, base.burns)) return { added: false, reason: "daily_limit" };
    ws().upsertSloBuilder({ ...base, id: SB_ID, burns: [...base.burns, burn] });
    return { added: true, id: burn.id };
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<SloBuilder>(ctx.userId, KIND_SLO, SB_ID);
    if (!base || !base.slos.some((s) => s.id === params.sloId)) return { added: false };
    // The server's (UTC) day: an MCP agent has no locale. Its own may be a day on.
    if (isFuture(params.date, new Date().toISOString().slice(0, 10), true)) return FUTURE;
    const burn = newBurn(params);
    if (!fitsDailyBudget(burn, base.burns)) return { added: false, reason: "daily_limit" };
    await serverUpsertEntity<SloBuilder>(ctx.userId, KIND_SLO, {
      ...base,
      id: SB_ID,
      burns: [...base.burns, burn],
    });
    return { added: true, id: burn.id };
  },
});

const FUTURE = { added: false, reason: "future_date" } as const;

const isFuture = (day: string | undefined, today: string, onServer: boolean) =>
  day !== undefined && day.slice(0, 10) > latestCheckInDay(today, onServer);

function newBurn(params: { sloId: string; errorMinutes: number; date?: string }): SloBurn {
  return {
    id: crypto.randomUUID(),
    sloId: params.sloId,
    errorMinutes: params.errorMinutes,
    date: params.date ?? todayLocalISO(),
  };
}
