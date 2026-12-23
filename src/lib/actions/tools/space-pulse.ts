/**
 * SPACE Pulse — tool-local actions.
 *
 * Category: Engineering Excellence (squad S7)
 * Tool:     Quarterly self-rated SPACE survey (satisfaction, performance,
 *           activity, communication, efficiency).
 *
 * Agent surface: tool.space_pulse.*
 * Backing CRUD : workspace.space_pulse.* (auto-generated). Singleton: one
 *                SpacePulse document (scores[]) under a fixed id.
 *
 *   1. list_state — scores + latest (the newest quarter, as the page's cards
 *                   and radar read it) + how many pulses the page flags +
 *                   per-dimension averages + overall.
 *   2. add_score  — record a quarterly SPACE score (each dimension 1..5),
 *                   filed as the page files it (lib/space-pulse/score): only
 *                   a YYYY-Q1..Q4 quarter, canonicalised, one pulse per
 *                   quarter.
 *
 * Entity kind "workspace:spacePulse" + the fixed SP_ID match
 * space-pulse-client.tsx, so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import type { SpacePulse, SpaceScore } from "@/lib/stores/workspace-types";
import {
  QUARTER_FORMAT_MESSAGE,
  QUARTER_INPUT,
  QUARTER_YEAR_MESSAGE,
  canonicalQuarter,
  isPulseQuarter,
  pulseTimeline,
  withSpaceScore,
} from "@/lib/space-pulse/score";

const KIND_SPACE = "workspace:spacePulse";
// MUST match SP_ID in space-pulse-client.tsx.
const SP_ID = "spacePulse:current";

const DIMS = ["satisfaction", "performance", "activity", "communication", "efficiency"] as const;

const ws = () => useWorkspaceStore.getState();

const round2 = (n: number) => Math.round(n * 100) / 100;

function emptyDoc(): SpacePulse {
  return { id: SP_ID, scores: [] };
}

function browserDoc(): SpacePulse | null {
  return (ws().spacePulses ?? []).find((d) => d.id === SP_ID) ?? null;
}

function summarize(doc: SpacePulse | null) {
  const scores = doc?.scores ?? [];
  const avg = (sel: (s: SpaceScore) => number) =>
    scores.length ? round2(scores.reduce((a, s) => a + sel(s), 0) / scores.length) : 0;
  const averages = {
    satisfaction: avg((s) => s.satisfaction),
    performance: avg((s) => s.performance),
    activity: avg((s) => s.activity),
    communication: avg((s) => s.communication),
    efficiency: avg((s) => s.efficiency),
  };
  const overall = scores.length
    ? round2(DIMS.reduce((a, d) => a + averages[d], 0) / DIMS.length)
    : 0;
  // Latest as the page's cards and radar read it (audit E10/T054): the
  // newest quarter placed in time, not the pulse stored last, which can be a
  // flagged "2026-Q5" or an older quarter logged after a newer one.
  const { dated, undated } = pulseTimeline(scores);
  return {
    exists: doc !== null,
    total: scores.length,
    undated: undated.length,
    latest: dated[dated.length - 1] ?? null,
    averages: { ...averages, overall },
    scores,
  };
}

// ──────── tool.space_pulse.list_state ────────
registry.register({
  id: "tool.space_pulse.list_state",
  toolId: "tool.space_pulse",
  name: "list_state",
  category: "read",
  description:
    "Summarise the SPACE pulse. Returns {exists, total, undated, latest (| null), averages: {satisfaction, performance, activity, communication, efficiency, overall} (1..5), scores}. latest is the pulse with the newest quarter, as the page's cards and radar read it, not the one stored last; null when no pulse has a YYYY-Q1..Q4 quarter from 1900 to 2200. undated counts the pulses whose quarter isn't one (an older write's \"2026-Q5\"), which the page flags and leaves out of its cards and radar. total, averages and scores (in stored order) cover every stored pulse.",
  paramsSchema: z.object({}),
  handler: async () => summarize(browserDoc()),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<SpacePulse>(ctx.userId, KIND_SPACE, SP_ID);
    return summarize(doc ?? null);
  },
});

const addParams = z.object({
  // Only YYYY-Q1..Q4 (any case), the form the page's picker writes: "2026-Q5"
  // sorted after 2026-Q4 and became the latest pulse (audit E10/T054), as a
  // well-formed "9999-Q4" would, so the year is 1900 to 2200 too.
  quarter: z
    .string()
    .trim()
    .regex(QUARTER_INPUT, QUARTER_FORMAT_MESSAGE)
    .refine((q) => !QUARTER_INPUT.test(q) || isPulseQuarter(canonicalQuarter(q)), {
      message: QUARTER_YEAR_MESSAGE,
    }),
  satisfaction: z.number().int().min(1).max(5),
  performance: z.number().int().min(1).max(5),
  activity: z.number().int().min(1).max(5),
  communication: z.number().int().min(1).max(5),
  efficiency: z.number().int().min(1).max(5),
  description: z.string().max(2000).optional(),
});

/**
 * The doc with the score added and what add_score answers. Same rules as the
 * page's Add pulse: the quarter (YYYY-Q1..Q4, which the schema checks) is
 * trimmed and upper-cased, and a quarter that already has a pulse has it
 * replaced (every one, when an older write left two).
 */
function applyAddScore(base: SpacePulse, params: z.infer<typeof addParams>) {
  const quarter = canonicalQuarter(params.quarter);
  const score: SpaceScore = {
    id: crypto.randomUUID(),
    quarter,
    satisfaction: params.satisfaction,
    performance: params.performance,
    activity: params.activity,
    communication: params.communication,
    efficiency: params.efficiency,
    description: params.description?.trim() || undefined,
  };
  const next = withSpaceScore(base.scores, score);
  return {
    doc: { ...base, id: SP_ID, scores: next.scores },
    result: {
      added: true as const,
      id: score.id,
      quarter,
      replaced: next.replaced.map((x) => x.id),
    },
  };
}

// ──────── tool.space_pulse.add_score ────────
registry.register({
  id: "tool.space_pulse.add_score",
  toolId: "tool.space_pulse",
  name: "add_score",
  category: "write",
  requiresConfirmation: false,
  description:
    'Record a quarterly SPACE score, as the page\'s Add pulse does. Each dimension is 1 (low) … 5 (high). quarter must be YYYY-Q1..Q4 (the year, a dash, Q1 to Q4) with a year from 1900 to 2200, the form the page\'s quarter picker writes: anything else ("2026-Q5", "Q1 2026", "9999-Q4") is refused and nothing is saved. It is stored trimmed and upper-cased ("2026-q1" → "2026-Q1"). One pulse per quarter: a score for a quarter that already has one replaces it, in its place. Stored quarters match in any case ("2026-q1" is 2026-Q1), and a quarter an older write left with two pulses keeps only this one. Creates the doc if absent. Returns {added: true, id, quarter (as stored), replaced (the ids of the scores it replaced, [] when none)}.',
  paramsSchema: addParams,
  handler: async (params) => {
    const { doc, result } = applyAddScore(browserDoc() ?? emptyDoc(), params);
    ws().upsertSpacePulse(doc);
    return result;
  },
  mcpHandler: async (params, ctx) => {
    const base = (await serverGetEntity<SpacePulse>(ctx.userId, KIND_SPACE, SP_ID)) ?? emptyDoc();
    const { doc, result } = applyAddScore(base, params);
    await serverUpsertEntity<SpacePulse>(ctx.userId, KIND_SPACE, doc);
    return result;
  },
});
