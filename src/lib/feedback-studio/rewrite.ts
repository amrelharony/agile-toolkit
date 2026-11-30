/**
 * What the Write tab offers from a rewrite: the reworded parts it can use.
 * Pure (the Write tab's rewrite panel and the tests read it).
 */

import type { FeedbackRewriteOutput } from "@/lib/ai/tasks/feedback-studio-rewrite.lite";
import { FEEDBACK_PART_MAX, feedbackPart, type FeedbackModel } from "./models";
import { unknownPlaceholder, unmaskNames } from "./names";

/** One reworded part on offer. */
export interface RewriteSuggestion {
  partId: string;
  label: string;
  text: string;
}

/**
 * The parts worth offering from an answer: known ids of this model (the
 * first answer for each), with text, every placeholder known and put back,
 * at most FEEDBACK_PART_MAX once the names are back, and different from
 * what the box holds now.
 */
export function rewriteSuggestions(
  model: FeedbackModel,
  out: FeedbackRewriteOutput,
  names: Readonly<Record<string, string>>,
  current: Readonly<Record<string, string | undefined>>
): RewriteSuggestion[] {
  const seen = new Set<string>();
  const items: RewriteSuggestion[] = [];
  for (const p of out.parts) {
    const id = p.id.trim();
    const def = feedbackPart(model, id);
    if (!def || seen.has(id)) continue;
    seen.add(id);
    const raw = p.text.trim();
    if (!raw || unknownPlaceholder(raw, names)) continue;
    const text = unmaskNames(raw, names).trim();
    if (!text || text.length > FEEDBACK_PART_MAX) continue;
    if (text === (current[id] ?? "").trim()) continue;
    items.push({ partId: id, label: def.label, text });
  }
  return items;
}
