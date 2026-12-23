/**
 * Reading and writing the spend log: what a run costs, and which rows have no
 * known cost. The run panel, the Token-Cost Tracker, its AI prompt and the
 * agent's list_state all go through here, so they say the same.
 *
 * Unknown isn't free. A row whose cost isn't known keeps its tokens, says so in
 * `costUnknown`, and has 0 in `costUsd` only so that every sum still adds up.
 *
 * Pure: no store and no browser.
 */

import { estimateCostUsd, MODELS_BY_PROVIDER } from "@/lib/llm/pricing";
import type { ProviderId } from "@/lib/llm/types";
import type { TokenSpend } from "@/lib/stores/workspace-types";

/** How the feature of a run logged by the run panel starts. */
export const RUN_PREFIX = "BYOK: ";

const PROVIDERS = Object.keys(MODELS_BY_PROVIDER) as ProviderId[];

/**
 * The cost fields of the row a run leaves. `model` is the one that answered,
 * because that one is billed: without a price of its own the cost is unknown,
 * whatever the model asked for costs. Token counts below 0 weren't reported.
 */
export function runCost(
  provider: ProviderId,
  model: string,
  usage: { inputTokens: number; outputTokens: number }
): Pick<TokenSpend, "costUsd" | "costUnknown"> {
  const reported = usage.inputTokens >= 0 && usage.outputTokens >= 0;
  const cost = estimateCostUsd(
    provider,
    model,
    Math.max(0, usage.inputTokens),
    Math.max(0, usage.outputTokens)
  );
  if (cost === null || (!reported && !isFree(provider, model))) {
    return { costUsd: 0, costUnknown: true };
  }
  return { costUsd: cost };
}

function isFree(provider: ProviderId, model: string, on?: string): boolean {
  return estimateCostUsd(provider, model, 1, 1, { promptTokens: 0, on }) === 0;
}

/**
 * True for a row whose cost isn't known. A row somebody gave a cost since is
 * known, whatever its mark says; one that was given 0 has `false` there.
 */
export function isCostUnknown(row: TokenSpend): boolean {
  if (row.costUsd !== 0) return false;
  if (row.costUnknown !== undefined) return row.costUnknown;
  // Before the mark existed, a run on a model without a price was saved at
  // exactly 0, like one on a free model.
  return (
    row.feature.startsWith(RUN_PREFIX) &&
    row.inputTokens + row.outputTokens > 0 &&
    !PROVIDERS.some((p) => isFree(p, row.model, row.date))
  );
}

/** What the price table makes of a run's tokens, or null when it can't tell. */
function tableCost(row: TokenSpend): number | null {
  // A run that was answered used both kinds. A count that wasn't reported is
  // saved as 0, and without it the amount would be too low.
  if (!(row.inputTokens > 0 && row.outputTokens > 0)) return null;
  for (const p of PROVIDERS) {
    const cost = estimateCostUsd(p, row.model, row.inputTokens, row.outputTokens, { on: row.date });
    if (cost !== null) return cost;
  }
  return null;
}

export interface RunsToCost {
  runs: TokenSpend[];
  /** What the price table makes of them together; null when it can't tell. */
  tableUsd: number | null;
}

/**
 * The runs the next typed cost is for, or null when every cost is known. Those
 * the table can cost by now come first, by themselves, so that their amount can
 * be filled in; then all the others at once.
 */
export function runsToCost(rows: readonly TokenSpend[]): RunsToCost | null {
  const unknown = rows.filter(isCostUnknown);
  if (unknown.length === 0) return null;
  const inTable = unknown.filter((x) => tableCost(x) !== null);
  if (inTable.length === 0) return { runs: unknown, tableUsd: null };
  return { runs: inTable, tableUsd: inTable.reduce((sum, x) => sum + (tableCost(x) ?? 0), 0) };
}

/**
 * One cost for all those runs, shared out by their tokens: by what these cost
 * in the table, or by their number when it doesn't have the model. By id.
 */
export function shareCost({ runs, tableUsd }: RunsToCost, costUsd: number): Map<string, number> {
  const weights = runs.map((x) => (tableUsd ? tableCost(x)! : x.inputTokens + x.outputTokens));
  const total = weights.reduce((sum, w) => sum + w, 0);
  return new Map(
    runs.map((x, i) => [x.id, total > 0 ? weights[i] * (costUsd / total) : costUsd / runs.length])
  );
}

export interface UnknownCosts {
  runs: number;
  /** The models of those runs, the one with the most runs first. */
  models: { model: string; runs: number }[];
}

/** The rows without a known cost, counted; null when there are none. */
export function unknownCosts(rows: readonly TokenSpend[]): UnknownCosts | null {
  const byModel = new Map<string, number>();
  let runs = 0;
  for (const row of rows) {
    if (!isCostUnknown(row)) continue;
    runs++;
    byModel.set(row.model, (byModel.get(row.model) ?? 0) + 1);
  }
  if (runs === 0) return null;
  const models = Array.from(byModel, ([model, n]) => ({ model, runs: n }));
  return { runs, models: models.sort((a, b) => b.runs - a.runs) };
}

/** "1 run", "1,200 runs". */
export function runsText(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? "run" : "runs"}`;
}

/** The text names this many models and counts the rest. */
const NAMED_MODELS = 3;

/**
 * "1,200 runs on my-model", or with each model's share when there are several.
 * `when` goes right behind the runs, e.g. " in the last 30 days".
 */
export function runsOnText(
  { runs, models }: UnknownCosts,
  show: (model: string) => string = (m) => m,
  when = ""
): string {
  if (models.length === 1) return `${runsText(runs)} on ${show(models[0].model)}${when}`;
  const named = models.length > NAMED_MODELS ? models.slice(0, NAMED_MODELS - 1) : models;
  const rest = models.slice(named.length);
  const parts = named.map((m) => `${m.runs.toLocaleString("en-US")} on ${show(m.model)}`);
  if (rest.length > 0) {
    const n = rest.reduce((sum, m) => sum + m.runs, 0);
    parts.push(`${n.toLocaleString("en-US")} on ${rest.length} other models`);
  }
  return `${runsText(runs)}${when}: ${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "Cost unknown for 1,200 runs on my-model.", with `show` and `when` as in runsOnText. */
export function unknownCostText(
  unknown: UnknownCosts,
  show?: (model: string) => string,
  when?: string
): string {
  return `Cost unknown for ${runsOnText(unknown, show, when)}.`;
}
