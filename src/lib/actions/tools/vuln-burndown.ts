/**
 * Vulnerability Burn-Down — tool-local actions.
 *
 * Category: Security & Compliance (squad S9)
 * Tool:     Track open vulnerabilities by severity with SLA aging.
 *
 * Agent surface: tool.vuln_burndown.*
 * Backing CRUD : workspace.vuln_burndown.* (auto-generated). Singleton: one
 *                VulnBurndown document (vulns[]) under a fixed id.
 *
 *   1. list_state  — totals + bySeverity + byStatus + open + overdue (past
 *                    SLA) counts.
 *   2. add_vuln    — log a vulnerability (openedAt → today, status → open).
 *   3. set_status  — move a vuln through its lifecycle; stamps resolvedAt
 *                    when it becomes "resolved".
 *
 * Entity kind "workspace:vulnBurndown" + the fixed VB_ID match
 * vuln-burndown-client.tsx, so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import { todayIso } from "@/lib/sprints/series";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { vulnSummary } from "@/lib/vulns/burndown";
import type {
  VulnBurndown,
  Vulnerability,
  VulnSeverity,
  VulnStatus,
} from "@/lib/stores/workspace-types";

const KIND_VULN = "workspace:vulnBurndown";
// MUST match VB_ID in vuln-burndown-client.tsx.
const VB_ID = "vulnBurndown:current";

const SEVERITIES = ["critical", "high", "medium", "low"] as const;
const SeveritySchema = z.enum(SEVERITIES);
const STATUSES = ["open", "in_progress", "resolved", "accepted"] as const;
const StatusSchema = z.enum(STATUSES);

const ws = () => useWorkspaceStore.getState();

function emptyDoc(): VulnBurndown {
  return { id: VB_ID, vulns: [] };
}

function browserDoc(): VulnBurndown | null {
  return (ws().vulnBurndowns ?? []).find((d) => d.id === VB_ID) ?? null;
}

function summarize(doc: VulnBurndown | null) {
  const vulns = doc?.vulns ?? [];
  const bySeverity: Record<VulnSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const byStatus: Record<VulnStatus, number> = {
    open: 0,
    in_progress: 0,
    resolved: 0,
    accepted: 0,
  };
  for (const v of vulns) {
    if (v.severity in bySeverity) bySeverity[v.severity] += 1;
    if (v.status in byStatus) byStatus[v.status] += 1;
  }
  // The page's own numbers (lib/vulns/burndown).
  const s = vulnSummary(vulns, todayIso());
  return {
    exists: doc !== null,
    total: vulns.length,
    bySeverity,
    byStatus,
    openCount: s.active,
    overdueCount: s.overdue,
    exploitedCount: s.exploited,
    longDeadlineCount: s.longDeadlines,
    medianDaysToFix: s.fixTime.medianDays,
    deadlines: s.deadlines,
    last28Days: s.recent,
    vulns,
  };
}

// ──────── tool.vuln_burndown.list_state ────────
registry.register({
  id: "tool.vuln_burndown.list_state",
  toolId: "tool.vuln_burndown",
  name: "list_state",
  category: "read",
  description:
    "Summarise the vulnerability burndown. Returns {exists, total, bySeverity: {critical, high, medium, low}, byStatus: {open, in_progress, resolved, accepted}, openCount (not resolved/accepted), overdueCount (active + past SLA), exploitedCount (active + known to be exploited: fix these first), longDeadlineCount (of those, how many have more days than the risk suggests, 14 or 3 when internet-facing, so they can be late without counting as overdue), medianDaysToFix (half are fixed within this many days, counting the ones still open; null below 5, or while over half are open), deadlines {due (their deadline has passed), kept (fixed in time)}, last28Days {found, fixed}, vulns}. Accepted risks are left out of the last three.",
  paramsSchema: z.object({}),
  handler: async () => summarize(browserDoc()),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<VulnBurndown>(ctx.userId, KIND_VULN, VB_ID);
    return summarize(doc ?? null);
  },
});

// ──────── tool.vuln_burndown.add_vuln ────────
registry.register({
  id: "tool.vuln_burndown.add_vuln",
  toolId: "tool.vuln_burndown",
  name: "add_vuln",
  category: "write",
  requiresConfirmation: false,
  description:
    "Log a vulnerability. severity is critical|high|medium|low; status defaults to 'open'; slaTargetDays is the remediation SLA window; openedAt defaults to today. exploited marks one known to be exploited in the wild (CISA KEV), exposed one on a system that faces the internet. Creates the doc if absent. Returns {added: true, id}, or {added: false, reason: 'invalid_date'} when openedAt isn't a YYYY-MM-DD day up to today.",
  paramsSchema: z.object({
    severity: SeveritySchema,
    slaTargetDays: z.number().int().min(0),
    status: StatusSchema.optional(),
    cve: z.string().max(50).optional(),
    owner: z.string().max(200).optional(),
    description: z.string().max(2000).optional(),
    openedAt: z.string().optional().describe("The day it was found, YYYY-MM-DD; default today."),
    exploited: z.boolean().optional(),
    exposed: z.boolean().optional(),
  }),
  handler: async (params) => {
    if (invalidDay(params.openedAt)) return { added: false, reason: "invalid_date" };
    const base = browserDoc() ?? emptyDoc();
    const vuln = newVuln(params);
    ws().upsertVulnBurndown({ ...base, id: VB_ID, vulns: [...base.vulns, vuln] });
    return { added: true, id: vuln.id };
  },
  mcpHandler: async (params, ctx) => {
    if (invalidDay(params.openedAt)) return { added: false, reason: "invalid_date" };
    const base = (await serverGetEntity<VulnBurndown>(ctx.userId, KIND_VULN, VB_ID)) ?? emptyDoc();
    const vuln = newVuln(params);
    await serverUpsertEntity<VulnBurndown>(ctx.userId, KIND_VULN, {
      ...base,
      id: VB_ID,
      vulns: [...base.vulns, vuln],
    });
    return { added: true, id: vuln.id };
  },
});

// ──────── tool.vuln_burndown.set_status ────────
registry.register({
  id: "tool.vuln_burndown.set_status",
  toolId: "tool.vuln_burndown",
  name: "set_status",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set a vulnerability's status (open | in_progress | resolved | accepted). Stamps resolvedAt with today when it becomes 'resolved', also when a reopened one is fixed again. Returns {updated: false} when the doc or vuln id is unknown.",
  paramsSchema: z.object({
    vulnId: z.string(),
    status: StatusSchema,
  }),
  handler: async (params) => {
    const next = applyStatus(browserDoc(), params.vulnId, params.status);
    if (!next) return { updated: false };
    ws().upsertVulnBurndown(next);
    return { updated: true };
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<VulnBurndown>(ctx.userId, KIND_VULN, VB_ID);
    const next = applyStatus(base ?? null, params.vulnId, params.status);
    if (!next) return { updated: false };
    await serverUpsertEntity<VulnBurndown>(ctx.userId, KIND_VULN, next);
    return { updated: true };
  },
});

/** A day up to today: a later one, or no day at all, would have no age. */
const invalidDay = (day: string | undefined) =>
  day !== undefined && (isoDayNumber(day) === null || day > todayIso());

function newVuln(params: {
  severity: VulnSeverity;
  slaTargetDays: number;
  status?: VulnStatus;
  cve?: string;
  owner?: string;
  description?: string;
  openedAt?: string;
  exploited?: boolean;
  exposed?: boolean;
}): Vulnerability {
  return {
    id: crypto.randomUUID(),
    cve: params.cve,
    severity: params.severity,
    status: params.status ?? "open",
    slaTargetDays: params.slaTargetDays,
    owner: params.owner,
    description: params.description,
    openedAt: params.openedAt ?? todayIso(),
    ...(params.status === "resolved" ? { resolvedAt: todayIso() } : {}),
    ...(params.exploited ? { exploited: true } : {}),
    ...(params.exposed ? { exposed: true } : {}),
  };
}

function applyStatus(
  doc: VulnBurndown | null,
  vulnId: string,
  status: VulnStatus
): VulnBurndown | null {
  if (!doc || !doc.vulns.some((v) => v.id === vulnId)) return null;
  return {
    ...doc,
    vulns: doc.vulns.map((v) => {
      if (v.id !== vulnId) return v;
      return {
        ...v,
        status,
        // Already resolved keeps its date; fixed again after a reopen is fixed today.
        resolvedAt: status !== "resolved" || v.status === "resolved" ? v.resolvedAt : todayIso(),
      };
    }),
  };
}
