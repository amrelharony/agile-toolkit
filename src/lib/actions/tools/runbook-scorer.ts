/**
 * Runbook Scorer — tool-local actions.
 *
 * Category: Incidents & Reliability (squad S8)
 * Tool:     Hygiene scoring (freshness / completeness / tested) across runbooks.
 *
 * Agent surface: tool.runbook_scorer.*
 * Backing CRUD : workspace.runbook_scorer.* (auto-generated). Singleton: one
 *                RunbookScorer document (runbooks[]) under a fixed id.
 *
 *   1. list_state     — runbooks + total + scoredCount + avgHygiene.
 *   2. add_runbook    — add a runbook; scores left out stay unscored.
 *   3. score_runbook  — patch freshness/completeness/testedRecently by id;
 *                       null clears a field back to not scored.
 *   4. remove_runbook — delete a runbook by id.
 *
 * Hygiene = (freshness + completeness + (testedRecently ? 5 : 1)) / 3, matching
 * runbook-scorer-client.tsx, and only once all three are answered. A new
 * runbook used to get 3 / 3 / untested, indistinguishable from a real rating
 * (audit E20/T062). Entity kind "workspace:runbookScorer" + the fixed RS_ID
 * match the client, so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import type { RunbookScorer, Runbook, ScoreValue } from "@/lib/stores/workspace-types";
import { withFreshness } from "@/lib/runbooks/freshness";
import { todayIso } from "@/lib/sprints/series";

const KIND_RS = "workspace:runbookScorer";
// MUST match RS_ID in runbook-scorer-client.tsx.
const RS_ID = "runbookScorer:current";

const ws = () => useWorkspaceStore.getState();

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Hygiene once all three answers are in; null while any is unscored. Pass it withFreshness's reading. */
function hygiene(r: Runbook): number | null {
  if (r.freshness === undefined || r.completeness === undefined) return null;
  if (r.testedRecently === undefined) return null;
  return (r.freshness + r.completeness + (r.testedRecently ? 5 : 1)) / 3;
}

function emptyDoc(): RunbookScorer {
  return { id: RS_ID, runbooks: [] };
}

function browserDoc(): RunbookScorer | null {
  return (ws().runbookScorers ?? []).find((d) => d.id === RS_ID) ?? null;
}

function summarize(doc: RunbookScorer | null) {
  // As the page reads them: the freshness of today, not the stored one.
  const today = todayIso();
  const runbooks = (doc?.runbooks ?? []).map((r) => withFreshness(r, today));
  const scores = runbooks.flatMap((r) => {
    const h = hygiene(r);
    return h === null ? [] : [h];
  });
  const avgHygiene = scores.length
    ? round2(scores.reduce((a, h) => a + h, 0) / scores.length)
    : null;
  return {
    exists: doc !== null,
    total: runbooks.length,
    scoredCount: scores.length,
    avgHygiene,
    staleCount: runbooks.filter((r) => r.freshness !== undefined && r.freshness < 3).length,
    runbooks,
  };
}

// ──────── tool.runbook_scorer.list_state ────────
registry.register({
  id: "tool.runbook_scorer.list_state",
  toolId: "tool.runbook_scorer",
  name: "list_state",
  category: "read",
  description:
    "Summarise the runbook scorecard. Returns {exists, total, scoredCount, avgHygiene (mean of (freshness+completeness+(tested?5:1))/3 over the scoredCount runbooks with all three answered; null when none is), staleCount (freshness below 3), runbooks: {id, name, owner, freshness?, completeness?, testedRecently?, lastReviewedAt?, freshnessSetAt?}[]}. A field absent on a runbook is not scored yet — never read it as 3 or untested. freshness is today's: it falls as the review, or the day it was set by hand (freshnessSetAt), gets older; with neither day it can't go stale.",
  paramsSchema: z.object({}),
  handler: async () => summarize(browserDoc()),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<RunbookScorer>(ctx.userId, KIND_RS, RS_ID);
    return summarize(doc ?? null);
  },
});

const addParams = z.object({
  name: z.string().min(1).max(200),
  owner: z.string().max(200).optional(),
  freshness: z.number().int().min(1).max(5).optional(),
  completeness: z.number().int().min(1).max(5).optional(),
  testedRecently: z.boolean().optional(),
  description: z.string().max(2000).optional(),
});

// ──────── tool.runbook_scorer.add_runbook ────────
registry.register({
  id: "tool.runbook_scorer.add_runbook",
  toolId: "tool.runbook_scorer",
  name: "add_runbook",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a runbook. freshness/completeness (1..5) and testedRecently are optional: any left out stays not scored (no default) until score_runbook sets it, and the runbook has no hygiene until all three are set. A freshness given ages from today. Creates the scorecard if absent. Returns {added: true, id}.",
  paramsSchema: addParams,
  handler: async (params) => {
    const base = browserDoc() ?? emptyDoc();
    const runbook = newRunbook(params);
    ws().upsertRunbookScorer({ ...base, id: RS_ID, runbooks: [runbook, ...base.runbooks] });
    return { added: true, id: runbook.id };
  },
  mcpHandler: async (params, ctx) => {
    const base = (await serverGetEntity<RunbookScorer>(ctx.userId, KIND_RS, RS_ID)) ?? emptyDoc();
    const runbook = newRunbook(params);
    await serverUpsertEntity<RunbookScorer>(ctx.userId, KIND_RS, {
      ...base,
      id: RS_ID,
      runbooks: [runbook, ...base.runbooks],
    });
    return { added: true, id: runbook.id };
  },
});

const scoreParams = z.object({
  runbookId: z.string(),
  freshness: z
    .number()
    .int()
    .min(1)
    .max(5)
    .nullable()
    .optional()
    .describe("1..5, or null to clear it back to not scored."),
  completeness: z
    .number()
    .int()
    .min(1)
    .max(5)
    .nullable()
    .optional()
    .describe("1..5, or null to clear it back to not scored."),
  testedRecently: z
    .boolean()
    .nullable()
    .optional()
    .describe("true or false, or null to clear it back to not answered."),
});

// ──────── tool.runbook_scorer.score_runbook ────────
registry.register({
  id: "tool.runbook_scorer.score_runbook",
  toolId: "tool.runbook_scorer",
  name: "score_runbook",
  category: "write",
  requiresConfirmation: false,
  description:
    "Patch a runbook's freshness/completeness (1..5) and/or testedRecently by id. A field left out keeps its value; a field set to null is cleared back to not scored (not answered for testedRecently), and the runbook has no hygiene until all three are set again. A freshness set here ages from today. Returns {updated: false} when the scorecard or runbook id is unknown.",
  paramsSchema: scoreParams,
  handler: async (params) => {
    const next = applyScore(browserDoc(), params);
    if (!next) return { updated: false };
    ws().upsertRunbookScorer(next);
    return { updated: true };
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<RunbookScorer>(ctx.userId, KIND_RS, RS_ID);
    const next = applyScore(base ?? null, params);
    if (!next) return { updated: false };
    await serverUpsertEntity<RunbookScorer>(ctx.userId, KIND_RS, next);
    return { updated: true };
  },
});

// ──────── tool.runbook_scorer.remove_runbook ────────
registry.register({
  id: "tool.runbook_scorer.remove_runbook",
  toolId: "tool.runbook_scorer",
  name: "remove_runbook",
  category: "write",
  requiresConfirmation: false,
  description: "Delete a runbook by id. Returns {removed: false} when the id is unknown.",
  paramsSchema: z.object({ runbookId: z.string() }),
  handler: async (params) => {
    const next = applyRemove(browserDoc(), params.runbookId);
    if (!next) return { removed: false };
    ws().upsertRunbookScorer(next);
    return { removed: true };
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<RunbookScorer>(ctx.userId, KIND_RS, RS_ID);
    const next = applyRemove(base ?? null, params.runbookId);
    if (!next) return { removed: false };
    await serverUpsertEntity<RunbookScorer>(ctx.userId, KIND_RS, next);
    return { removed: true };
  },
});

function newRunbook(params: z.infer<typeof addParams>): Runbook {
  return {
    id: crypto.randomUUID(),
    name: params.name,
    owner: params.owner,
    // Only the answers given; the rest stay unscored.
    ...(params.freshness !== undefined
      ? { freshness: params.freshness as ScoreValue, freshnessSetAt: todayIso() }
      : {}),
    ...(params.completeness !== undefined
      ? { completeness: params.completeness as ScoreValue }
      : {}),
    ...(params.testedRecently !== undefined ? { testedRecently: params.testedRecently } : {}),
    description: params.description,
  };
}

function applyScore(
  doc: RunbookScorer | null,
  params: z.infer<typeof scoreParams>
): RunbookScorer | null {
  if (!doc || !doc.runbooks.some((r) => r.id === params.runbookId)) return null;
  return {
    ...doc,
    runbooks: doc.runbooks.map((r) => (r.id === params.runbookId ? scored(r, params) : r)),
  };
}

/**
 * The runbook with the given answers. Left out keeps a field; null drops it,
 * so a cleared answer is stored the same as one never given (as the page's
 * Clear does).
 */
function scored(r: Runbook, params: z.infer<typeof scoreParams>): Runbook {
  const next: Runbook = { ...r };
  if (params.freshness === null) {
    delete next.freshness;
    delete next.freshnessSetAt;
  } else if (params.freshness !== undefined) {
    next.freshness = params.freshness as ScoreValue;
    next.freshnessSetAt = todayIso();
  }
  if (params.completeness === null) delete next.completeness;
  else if (params.completeness !== undefined) next.completeness = params.completeness as ScoreValue;
  if (params.testedRecently === null) delete next.testedRecently;
  else if (params.testedRecently !== undefined) next.testedRecently = params.testedRecently;
  return next;
}

function applyRemove(doc: RunbookScorer | null, runbookId: string): RunbookScorer | null {
  if (!doc || !doc.runbooks.some((r) => r.id === runbookId)) return null;
  return { ...doc, runbooks: doc.runbooks.filter((r) => r.id !== runbookId) };
}
