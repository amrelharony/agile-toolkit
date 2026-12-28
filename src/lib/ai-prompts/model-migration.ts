import type { PromptDefinition } from "./types";
import { buildPreamble, sanitizePromptCell, wrapUserContent } from "./prompt-utils";
import { buildAiRecordsContext } from "./ai-records-context";
import type { Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
import { loggedPair, loggedText, missingResults, resultText } from "../model-migration/results";

interface Data {
  fromModel: string;
  toModel: string;
  evalDeltaPct: string;
  costDeltaPct: string;
  steps: { text: string; done: boolean }[];
}

export function generateModelMigrationPrompts(
  data: Data,
  workspace?: Workspace | null
): PromptDefinition[] {
  if (!data.fromModel.trim() && !data.toModel.trim()) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // From/to model names, eval/cost deltas, and step texts are all user-typed
  // and can hold pasted "ignore previous instructions" payloads. Sanitize each
  // cell and wrap the step block in <user_content> so the downstream model
  // treats them as data.
  const fromModel = sanitizePromptCell(data.fromModel, 80);
  const toModel = sanitizePromptCell(data.toModel, 80);
  // The scores logged in the LLM Eval Tracker for these two models.
  const pair = loggedPair(workspace?.llmEvals ?? [], data.fromModel, data.toModel);
  const evalChange = sanitizePromptCell(
    resultText(data.evalDeltaPct, " points", pair ? "see the logged evals" : undefined),
    60
  );
  const costChange = sanitizePromptCell(resultText(data.costDeltaPct, "%"), 60);
  const logged = pair
    ? loggedText(pair, (typed) => sanitizePromptCell(typed.trim(), 80))
    : "Logged evals: no full run of both models on one dataset";
  const missing = missingResults(data, pair);
  const stepLines = wrapUserContent(
    data.steps.map((s) => `- [${s.done ? "x" : " "}] ${sanitizePromptCell(s.text, 200)}`).join("\n")
  );
  return [
    {
      id: "migration-go-no-go",
      title: "Migration Go/No-Go",
      description: "Decide whether to ship the migration based on current evidence.",
      prompt:
        buildPreamble(
          "Model Upgrade Migration Tracker",
          "It tracks an LLM migration with its eval and cost change and a step checklist."
        ) +
        `## Migration: ${fromModel} → ${toModel}\n` +
        `Eval change: ${evalChange}\nCost change per request: ${costChange}\n${logged}\n\n## Steps\n${stepLines}\n` +
        context +
        buildAiRecordsContext(workspace) +
        `\n## Questions\n\n` +
        (missing.length === 0
          ? `1. Given the eval and cost change, recommend Go / Hold / No-Go and justify in 2 sentences.\n`
          : `1. The ${missing.join(" and ")} change ${missing.length === 1 ? "isn't" : "aren't"} recorded. Say what has to be measured before a Go / Hold / No-Go, and don't recommend Go without it.\n`) +
        `2. What incomplete steps are blockers vs nice-to-haves?\n` +
        `3. What rollback plan should be in place if a regression appears post-launch?\n` +
        `4. Are there hidden behavior changes typical for this kind of model upgrade we should regression-test?\n` +
        `5. What monitoring should we add for the first 30 days post-migration?`,
    },
  ];
}
