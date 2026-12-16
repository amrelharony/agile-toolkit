/**
 * Vector Store Inventory — a collection's embedding dimension. Every
 * embedding has at least one dimension, so the page's Add,
 * `tool.vector_store_inventory.add_collection` and the generic
 * `workspace.vector_collection.create` / `.update` all take a whole number
 * above 0, by this one rule. The page used to save a blank or 0 as 0, which
 * the agent refused, so one record was valid through one surface only, and
 * an unknown dimension looked like a real 0.
 */

import { z } from "zod";

/** Whether `n` is an embedding dimension: a whole number above 0. */
export function isVectorDim(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n > 0;
}

/** The dimension as the agent verbs take it. */
export const VectorDimSchema = z
  .number()
  .int()
  .positive()
  .describe("The embedding's dimensionality: a whole number above 0 (e.g. 1536).");

/** What the page, and the generic CRUD's refusal, say about a dimension that isn't one. */
export function vectorDimError(raw: string): string {
  return raw.trim() === ""
    ? "Dimension is required: the embedding's vector size (e.g. 1536)."
    : `Dimension must be a whole number above 0 (got "${raw}").`;
}

/** The page's Dimension field read by the rule: the number, or the message to show. */
export function parseVectorDim(
  raw: string
): { ok: true; dim: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  const n = Number(trimmed);
  if (trimmed !== "" && String(n) === trimmed && isVectorDim(n)) return { ok: true, dim: n };
  return { ok: false, error: vectorDimError(raw) };
}
