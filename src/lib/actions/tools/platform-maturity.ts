/**
 * Platform Engineering Maturity — tool-local actions.
 *
 * Category: Engineering Excellence (squad S7)
 * Tool:     Self-assessment scorecard across 8 platform dimensions (1..5).
 *
 * Agent surface: tool.platform_maturity.*
 * Backing CRUD : workspace.platform_maturity.* (auto-generated). Singleton:
 *                one PlatformMaturity document under a fixed id.
 *
 *   1. list_state     — per-dimension score (null = not assessed) + note +
 *                       the average over assessed dimensions.
 *   2. set_dimension  — set one dimension's level (1..5, or null to clear it
 *                       back to not assessed) + optional note.
 *
 * Not assessed is never level 1 ("ad hoc or missing"): a partial assessment
 * used to average the unrated dimensions in as 1s (audit T057).
 *
 * The DIMENSIONS list MIRRORS the DimensionId union in
 * platform-maturity-client.tsx — the ids are the contract. Entity kind
 * "workspace:platformMaturity" + the fixed PM_ID match the client.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import type { PlatformMaturity } from "@/lib/stores/workspace-types";

const KIND_PM = "workspace:platformMaturity";
// MUST match PM_ID in platform-maturity-client.tsx.
const PM_ID = "platformMaturity:current";

/** Fixed dimension ids — MIRRORS the DimensionId union in the client. */
const DIMENSIONS = [
  "goldenPaths",
  "internalDevPlatform",
  "runbookHygiene",
  "onCallMaturity",
  "selfServiceProvisioning",
  "observabilityDefaults",
  "deploymentAutomation",
  "cognitiveLoadReduction",
] as const;
const VALID_IDS = new Set<string>(DIMENSIONS);

const ws = () => useWorkspaceStore.getState();

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Default assessment: no dimension assessed yet (matches the client). */
function emptyDoc(): PlatformMaturity {
  return {
    id: PM_ID,
    dimensions: {},
    notes: {},
  };
}

function browserDoc(): PlatformMaturity | null {
  return (ws().platformMaturities ?? []).find((d) => d.id === PM_ID) ?? null;
}

function summarize(doc: PlatformMaturity | null) {
  const dimensions = doc?.dimensions ?? {};
  const notes = doc?.notes ?? {};
  // Always report all 8 dimensions; an unset one is null (not assessed),
  // clamped into 1..5 like the page.
  const byDimension = DIMENSIONS.map((id) => {
    const v = dimensions[id];
    return {
      id,
      score: typeof v === "number" && Number.isFinite(v) ? Math.min(5, Math.max(1, v)) : null,
      note: notes[id] ?? "",
    };
  });
  const scores = byDimension.flatMap((d) => (d.score === null ? [] : [d.score]));
  const averageScore = scores.length
    ? round2(scores.reduce((a, s) => a + s, 0) / scores.length)
    : null;
  return { exists: doc !== null, assessedCount: scores.length, averageScore, byDimension };
}

// ──────── tool.platform_maturity.list_state ────────
registry.register({
  id: "tool.platform_maturity.list_state",
  toolId: "tool.platform_maturity",
  name: "list_state",
  category: "read",
  description:
    "Summarise the platform-maturity assessment. Returns {exists, assessedCount (0..8), averageScore (1..5 over the assessed dimensions only; null when none is assessed), byDimension: {id, score (1..5, or null when not assessed yet — never read null as level 1), note}[]} across the 8 fixed dimensions.",
  paramsSchema: z.object({}),
  handler: async () => summarize(browserDoc()),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<PlatformMaturity>(ctx.userId, KIND_PM, PM_ID);
    return summarize(doc ?? null);
  },
});

// ──────── tool.platform_maturity.set_dimension ────────
registry.register({
  id: "tool.platform_maturity.set_dimension",
  toolId: "tool.platform_maturity",
  name: "set_dimension",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set one dimension's maturity level (1..5), or score null to clear it back to not assessed, and optionally its note. dimensionId must be one of the 8 dimensions (see list_state). Creates the assessment if absent; the other dimensions stay as they are (not assessed in a new one). Returns {updated: false} when the dimensionId is unknown.",
  paramsSchema: z.object({
    dimensionId: z.string(),
    score: z
      .number()
      .int()
      .min(1)
      .max(5)
      .nullable()
      .describe("1..5, or null to clear the dimension back to not assessed."),
    note: z.string().max(2000).optional(),
  }),
  handler: async (params) => {
    if (!VALID_IDS.has(params.dimensionId)) return { updated: false };
    const base = browserDoc() ?? emptyDoc();
    ws().upsertPlatformMaturity(applySet(base, params));
    return { updated: true };
  },
  mcpHandler: async (params, ctx) => {
    if (!VALID_IDS.has(params.dimensionId)) return { updated: false };
    const base =
      (await serverGetEntity<PlatformMaturity>(ctx.userId, KIND_PM, PM_ID)) ?? emptyDoc();
    await serverUpsertEntity<PlatformMaturity>(ctx.userId, KIND_PM, applySet(base, params));
    return { updated: true };
  },
});

function applySet(
  base: PlatformMaturity,
  params: { dimensionId: string; score: number | null; note?: string }
): PlatformMaturity {
  const dimensions = { ...base.dimensions };
  if (params.score === null) delete dimensions[params.dimensionId];
  else dimensions[params.dimensionId] = params.score;
  return {
    ...base,
    id: PM_ID,
    dimensions,
    notes:
      params.note !== undefined ? { ...base.notes, [params.dimensionId]: params.note } : base.notes,
  };
}
