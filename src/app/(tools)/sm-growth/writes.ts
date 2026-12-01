/**
 * Scrum Master Growth's writes to the workspace store: each patches the
 * stored row (so a field another tool or a later change adds survives),
 * stamps it, and checks it still fits a row before writing. The page's
 * components share these; Amr's verbs have their own (lib/actions/tools).
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ENTITY_ROW_MAX_BYTES,
  type AssessmentRound,
  type SmAudit,
  type SmGrowthStep,
} from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { toast } from "@/lib/utils/toast";

export const ws = () => useWorkspaceStore.getState();

/** Said when a write would pass a stored row's size. */
export const TOO_BIG = "This is too big to save. Shorten or remove some lines. Nothing was saved.";

/** The Undo toasts' ids, so no two actions' toasts merge. */
export const SM_TOAST_IDS = {
  checkDeleted: "sm-growth-check-deleted",
  auditSaved: "sm-growth-audit-saved",
  auditDeleted: "sm-growth-audit-deleted",
  stepAdded: "sm-growth-step-added",
  stepDeleted: "sm-growth-step-deleted",
  exampleCleared: "sm-growth-example-cleared",
} as const;

/** Whether `row` fits a stored row; says so when it doesn't. */
export function fits(row: unknown): boolean {
  if (jsonBytes(row) <= ENTITY_ROW_MAX_BYTES) return true;
  toast.error(TOO_BIG);
  return false;
}

const stamped = <T extends { updatedAt: string }>(row: T): T => ({
  ...row,
  updatedAt: new Date().toISOString(),
});

export const storedRound = (id: string): AssessmentRound | undefined =>
  (ws().assessmentRounds ?? []).find((r) => r.id === id);

export const storedAudit = (id: string): SmAudit | undefined =>
  (ws().smAudits ?? []).find((a) => a.id === id);

export const storedStep = (id: string): SmGrowthStep | undefined =>
  (ws().smGrowthSteps ?? []).find((s) => s.id === id);

/** Writes `fn` of the stored round; the round as it was, or null when nothing was written. */
export function patchRound(
  id: string,
  fn: (r: AssessmentRound) => AssessmentRound
): AssessmentRound | null {
  const before = storedRound(id);
  if (!before) return null;
  const next = stamped(fn(before));
  if (!fits(next)) return null;
  ws().upsertAssessmentRound(next);
  return before;
}

/** Writes `fn` of the stored audit; the audit as it was, or null when nothing was written. */
export function patchAudit(id: string, fn: (a: SmAudit) => SmAudit): SmAudit | null {
  const before = storedAudit(id);
  if (!before) return null;
  const next = stamped(fn(before));
  if (!fits(next)) return null;
  ws().upsertSmAudit(next);
  return before;
}

/** Writes `fn` of the stored step; the step as it was, or null when nothing was written. */
export function patchStep(id: string, fn: (s: SmGrowthStep) => SmGrowthStep): SmGrowthStep | null {
  const before = storedStep(id);
  if (!before) return null;
  const next = stamped(fn(before));
  if (!fits(next)) return null;
  ws().upsertSmGrowthStep(next);
  return before;
}
