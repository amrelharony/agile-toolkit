/**
 * AI Feature Spec — the p95 latency budget. The field is free text (people
 * write "1500", "1500 ms" or "under 2 s"), but when it starts with a number
 * that number is the budget, and a p95 of 0 ms or less can't be met. The
 * page flags it, `tool.ai_feature_spec.update_spec` refuses it, and
 * list_state doesn't count it as filled, all by this one rule.
 */

export const LATENCY_BUDGET_MESSAGE = "Latency budget must be more than 0 ms, e.g. 1500.";

/** What's wrong with the typed budget, or null when there's nothing to say. */
export function latencyBudgetProblem(text: string): string | null {
  // A leading number, with a hyphen or a minus sign before it if negative.
  const m = /^\s*([-\u2212]?)\s*(\d+(?:\.\d+)?)/.exec(text);
  if (!m) return null;
  const n = Number(m[2]) * (m[1] ? -1 : 1);
  return n > 0 ? null : LATENCY_BUDGET_MESSAGE;
}
