/**
 * The SLE in Kanban's Definition of Workflow, read for the Cycle Time
 * Analyzer's SLE tab, which offers it as its own setting. A stored or
 * synced row is read defensively, keeping an SLE only as Kanban's reader
 * (lib/kanban/workflow `normalizeWorkflowDefinition`) keeps it: whole days
 * from 1 to 365 at one of the shared percentiles. This reads the one field
 * rather than load that module, the definition's whole engine, with the
 * page (a test holds the two readers to the same answers).
 */

import { WORKFLOW_DEFINITION_ID, type WorkflowDefinition } from "@/lib/stores/workspace-types";
import { SLE_PERCENTILES, type SlePercentile } from "./types";

/** An SLE target's days, as the page's Target (days) and the definition both take them. */
export const SLE_TARGET_DAYS = { min: 1, max: 365 } as const;

/** The Definition of Workflow's SLE: `pct` percent of items finish within `days`. */
export interface WorkflowSle {
  days: number;
  pct: SlePercentile;
  /** The board the definition describes, when it names one. */
  board?: "sprint" | "flow";
}

/** The team's Definition of Workflow's SLE, or null when it has none (or none that reads). */
export function workflowSle(
  defs: readonly WorkflowDefinition[] | null | undefined
): WorkflowSle | null {
  const def = (Array.isArray(defs) ? defs : []).find(
    (d: unknown) =>
      typeof d === "object" && d !== null && (d as { id?: unknown }).id === WORKFLOW_DEFINITION_ID
  );
  const sle: unknown = def?.sle;
  if (typeof sle !== "object" || sle === null) return null;
  const { days, pct } = sle as { days?: unknown; pct?: unknown };
  if (
    typeof days !== "number" ||
    !Number.isInteger(days) ||
    days < SLE_TARGET_DAYS.min ||
    days > SLE_TARGET_DAYS.max
  ) {
    return null;
  }
  if (!(SLE_PERCENTILES as readonly unknown[]).includes(pct)) return null;
  const board = def?.board === "sprint" || def?.board === "flow" ? def.board : undefined;
  return { days, pct: pct as SlePercentile, ...(board ? { board } : {}) };
}
