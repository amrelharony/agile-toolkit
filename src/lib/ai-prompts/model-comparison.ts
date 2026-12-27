import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable } from "./prompt-utils";
import { buildAiRecordsContext } from "./ai-records-context";
import type { ModelEntry, Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
import { MODEL_METRIC_FIELDS, MODEL_METRIC_LABELS, modelRowProblems } from "../metrics/model-entry";

/**
 * Rows whose values break the tool's rules (stored before Add model checked
 * them, or imported): the page lists them unranked, so the prompt names them
 * and asks the model not to rank on those values (an eval of 89 reads 8900%).
 * A p95 below its p50 names both, as the page does.
 */
function unrankedNote(items: ModelEntry[]): string {
  const rows = items.flatMap((m) => {
    const problems = modelRowProblems(m);
    const labels = MODEL_METRIC_FIELDS.filter((f) => problems[f]).map(
      (f) => MODEL_METRIC_LABELS[f]
    );
    return labels.length > 0 ? [`${m.name} (${labels.join(", ")})`] : [];
  });
  if (rows.length === 0) return "";
  return (
    `\nThese rows have values outside the tool's rules (prices and latencies 0 or more, ` +
    `context a whole number above 0, eval 0–1, p95 at least p50) and are not ranked on the page; ` +
    `don't rank them on those values: ` +
    `${rows.join("; ")}.\n`
  );
}

/** The table's rows at most. */
const MAX_ROWS = 20;

export function generateModelComparisonPrompts(
  data: { items: ModelEntry[] },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.items.length === 0) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // Too many for the table: the models in production, then the last ones
  // added (the store adds to the end), rather than the first twenty.
  const lastAdded = [...data.items].reverse();
  const shown =
    data.items.length > MAX_ROWS
      ? [
          ...lastAdded.filter((m) => m.status === "production"),
          ...lastAdded.filter((m) => m.status !== "production"),
        ].slice(0, MAX_ROWS)
      : data.items;
  const note =
    data.items.length > shown.length
      ? `\n(Showing ${shown.length} of ${data.items.length} models: the ones in production, then the last added)\n`
      : "";
  const rows = shown.map((m) => [
    m.name,
    m.vendor,
    m.inputCostPer1k != null ? `$${m.inputCostPer1k}` : "—",
    m.outputCostPer1k != null ? `$${m.outputCostPer1k}` : "—",
    m.contextWindow?.toLocaleString() ?? "—",
    m.latencyP95Ms ?? "—",
    m.evalScore != null ? `${(m.evalScore * 100).toFixed(0)}%` : "—",
    m.status,
  ]);
  const table = formatTable(
    ["Model", "Vendor", "In/1k", "Out/1k", "Ctx", "p95ms", "Eval", "Status"],
    rows
  );

  return [
    {
      id: "model-selection",
      title: "Model Selection Recommendation",
      description: "Recommend the best model per use case from the comparison set.",
      prompt:
        buildPreamble(
          "Model Comparison Matrix",
          "It compares LLMs across cost, latency, context window, and eval score."
        ) +
        `## Models\n\n${table}\n${note}` +
        unrankedNote(shown) +
        context +
        buildAiRecordsContext(workspace) +
        `\n## Questions\n\n` +
        `1. For high-volume / low-stakes tasks (e.g. classification), which model is best per dollar?\n` +
        `2. For low-volume / high-stakes tasks (e.g. final reasoning), which model wins on quality?\n` +
        `3. Which model has the best price/performance ratio overall?\n` +
        `4. Are we over-relying on any single vendor? What's the migration risk?\n` +
        `5. Recommend a tiering strategy: which models to use in fast path vs deep path.`,
    },
  ];
}
