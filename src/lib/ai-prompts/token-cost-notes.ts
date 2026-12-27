import type { PromptDefinition } from "./types";
import { sanitizePromptCell } from "./prompt-utils";
import { formatSignedCostUsd } from "../llm/pricing";
import { isCostUnknown, unknownCosts, unknownCostText } from "../token-cost/spend";
import {
  earlyPaceText,
  fewDaysWithSpend,
  isOverBudget,
  projectSpend,
  recentDailySpend,
  recentSpendText,
  rowsInWindow,
  WINDOW_DAYS,
} from "../token-cost/window";
import type { TokenSpend } from "../stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * What the Token-Cost Tracker's page says beside its totals, put into its AI
 * prompts as well. The prompt's own totals add up all time beside a monthly
 * budget, and count a run without a known cost as $0.
 */
export function addSpendNotes(
  prompts: PromptDefinition[],
  items: readonly TokenSpend[],
  monthlyBudgetUsd: number,
  today: string = todayLocalISO()
): PromptDefinition[] {
  if (prompts.length === 0) return prompts;
  const notes = windowNotes(items, monthlyBudgetUsd, today) + unknownNotes(items, today);
  return prompts.map((p) => ({ ...p, prompt: beforeQuestions(p.prompt, notes) }));
}

function windowNotes(
  items: readonly TokenSpend[],
  monthlyBudgetUsd: number,
  today: string
): string {
  const heading = `\n## The Last ${WINDOW_DAYS} Days, Which the Monthly Budget Covers\n\n`;
  const rows = rowsInWindow(items, WINDOW_DAYS, today);
  const closing = `\nThe totals and features above cover all time. Compare only these ${WINDOW_DAYS} days with the budget.\n`;
  if (rows.length === 0) return `${heading}Nothing was logged in these days.\n${closing}`;

  const projection = projectSpend(items, today);
  const { spentUsd, projectedUsd, daysCounted } = projection;
  if (daysCounted === 0) {
    return `${heading}No cost is known for what was logged in these days.\n${closing}`;
  }
  const recent = recentDailySpend(items, today);
  const few = fewDaysWithSpend(items, today);
  const byFeature: Record<string, number> = {};
  for (const x of rows) {
    if (isCostUnknown(x) || !Number.isFinite(x.costUsd)) continue;
    byFeature[x.feature] = (byFeature[x.feature] ?? 0) + x.costUsd;
  }
  const features = Object.entries(byFeature)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([f, cost]) => `- ${sanitizePromptCell(f, 60)}: ${formatSignedCostUsd(cost)}`);
  const lines = [
    `Spent: ${formatSignedCostUsd(spentUsd)}. Projected for the next ${WINDOW_DAYS} days: ${formatSignedCostUsd(projectedUsd)}, from an average over ${daysCounted} ${daysCounted === 1 ? "day" : "days"}. Monthly budget: ${formatSignedCostUsd(monthlyBudgetUsd)}.`,
    ...(few !== null && isOverBudget(projectedUsd, monthlyBudgetUsd)
      ? [earlyPaceText(projection, few, monthlyBudgetUsd)]
      : []),
    ...(recent === null ? [] : [recentSpendText(recent, monthlyBudgetUsd)]),
    ...(features.length > 0 ? ["", ...features] : []),
  ];
  return `${heading}${lines.join("\n")}\n${closing}`;
}

function unknownNotes(items: readonly TokenSpend[], today: string): string {
  const unknown = unknownCosts(items);
  if (!unknown) return "";
  // The prompt's own totals cover all time, its projection only these days.
  const recent = unknownCosts(rowsInWindow(items, WINDOW_DAYS, today))?.runs ?? 0;
  const days = `in the last ${WINDOW_DAYS} days`;
  const some =
    recent === 0 ? `, not ${days}` : `, ${recent.toLocaleString("en-US")} of them ${days}`;
  const when = recent === unknown.runs ? ` ${days}` : some;
  return (
    `\n## Runs Without a Known Cost\n\n` +
    `${unknownCostText(unknown, (m) => sanitizePromptCell(m, 60), when)} ` +
    `The amounts above count them as $0, but they weren't free. ` +
    `Say that their cost is missing; don't call those models or features cheap.\n`
  );
}

/** Data belongs above the questions; at the end when a prompt has none. */
function beforeQuestions(prompt: string, notes: string): string {
  const at = prompt.indexOf("\n## Questions");
  return at < 0 ? prompt + notes : prompt.slice(0, at) + notes + prompt.slice(at);
}
