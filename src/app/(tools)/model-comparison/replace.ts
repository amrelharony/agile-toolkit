import type { ModelEntry } from "@/lib/stores/workspace-types";

/**
 * Add model on a model that is already in the table replaces its row, with
 * Undo. Agents write these rows too (tool.model_comparison.*,
 * tool.model_registry.*, in the agent panel or over MCP), so a replace keeps
 * what the form doesn't hold, and neither it nor its Undo overwrites a change
 * it didn't see.
 */

/** What Add model's form holds: the fields a replace writes. */
export type ModelFormFields = Pick<
  ModelEntry,
  | "name"
  | "vendor"
  | "inputCostPer1k"
  | "outputCostPer1k"
  | "contextWindow"
  | "latencyP50Ms"
  | "latencyP95Ms"
  | "evalScore"
  | "status"
>;

/**
 * The row Add model replaces: the first with the same name and the same
 * vendor. A name alone replaced another vendor's row (one model hosted
 * twice, at OpenAI and at Azure); another vendor adds a row instead.
 */
export function rowToReplace(
  list: readonly ModelEntry[],
  name: string,
  vendor: string
): ModelEntry | undefined {
  const n = name.trim();
  const v = vendor.trim();
  if (!n || !v) return undefined;
  return list.find((m) => m.name === n && m.vendor === v);
}

/**
 * The row a replace writes: the old row with the form's fields over it, so
 * what the form doesn't hold (an agent's notes, a field a later version
 * adds) stays. A field the form leaves blank is "not measured", as on a new
 * row. It carries the version the form was showing (a row stored without one
 * counts as 0), so upsertModel refuses it once the row has moved on.
 */
export function replacementRow(prior: ModelEntry, fields: ModelFormFields): ModelEntry {
  return { ...prior, ...fields, version: prior.version ?? 0 };
}

/**
 * Whether the stored row has moved on from the one the form was showing,
 * checked before the write so the page can say so instead of announcing a
 * replace that didn't happen: a newer version (upsertModel's rule, a write
 * from an older version is refused) or a row removed since (upsertModel
 * would take the replace as a new row and bring it back).
 */
export function changedSince(prior: ModelEntry, now: ModelEntry | undefined): boolean {
  return now === undefined || (now.version ?? 0) > (prior.version ?? 0);
}

/** Same values, version aside (it moves on every write); null and a missing key are both blank. */
function sameValues(a: ModelEntry, b: ModelEntry): boolean {
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  return Object.keys({ ...a, ...b }).every(
    (k) => k === "version" || (ra[k] ?? undefined) === (rb[k] ?? undefined)
  );
}

/**
 * What Undo of a replace writes: the old row exactly, at the version the
 * row holds now so upsertModel takes it. Null when the row no longer holds
 * what the replace wrote (an agent promoted it, another device edited it,
 * it was removed): Undo then leaves it as it is, since putting the old row
 * back would throw that newer change away.
 */
export function undoReplacementRow(
  prior: ModelEntry,
  wrote: ModelEntry,
  now: ModelEntry | undefined
): ModelEntry | null {
  if (!now || !sameValues(now, wrote)) return null;
  return { ...prior, version: now.version };
}
