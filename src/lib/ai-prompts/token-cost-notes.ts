import type { PromptDefinition } from "./types";
import { sanitizePromptCell } from "./prompt-utils";
import { unknownCosts, unknownCostText } from "../token-cost/spend";
import type { TokenSpend } from "../stores/workspace-types";

/**
 * What the Token-Cost Tracker's page says beside its totals, put into its AI
 * prompts as well: an assistant that reads only the amounts takes a run
 * without a known cost for a free one.
 */
export function addSpendNotes(
  prompts: PromptDefinition[],
  items: readonly TokenSpend[]
): PromptDefinition[] {
  const unknown = unknownCosts(items);
  if (!unknown) return prompts;
  const notes =
    `\n## Runs Without a Known Cost\n\n` +
    `${unknownCostText(unknown, (m) => sanitizePromptCell(m, 60))} ` +
    `The amounts above count them as $0, but they weren't free. ` +
    `Say that their cost is missing; don't call those models or features cheap.\n`;
  return prompts.map((p) => ({ ...p, prompt: beforeQuestions(p.prompt, notes) }));
}

/** Data belongs above the questions; at the end when a prompt has none. */
function beforeQuestions(prompt: string, notes: string): string {
  const at = prompt.indexOf("\n## Questions");
  return at < 0 ? prompt + notes : prompt.slice(0, at) + notes + prompt.slice(at);
}
