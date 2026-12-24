import type { PromptDefinition } from "./types";
import {
  buildPreamble,
  latestNote,
  newestFirst,
  sanitizePromptCell,
  wrapUserContent,
} from "./prompt-utils";
import type { ModelCard, Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
import { modelCardShortIds } from "../model-cards/short-ids";

export function generateModelCardPrompts(
  data: { items: ModelCard[] },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.items.length === 0) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // All six card fields are user-typed long-form descriptions —
  // sanitize each cell and wrap the joined block. Training data is among
  // them: the preamble says cards document it, and a review that could not
  // see it would call it missing. Each card is headed by its model and the
  // ID the page shows on it (worked out over every card, as the page does):
  // two cards under one name are a model's revisions, and the review has to
  // say which one it means.
  const ids = modelCardShortIds(data.items);
  // The latest five, in the order the page lists them.
  const recent = new Set(newestFirst(data.items, (c) => c.updatedAt).slice(0, 5));
  const latest = data.items.filter((c) => recent.has(c));
  const body = wrapUserContent(
    latest
      .map(
        (c) =>
          `### ${sanitizePromptCell(c.modelName, 80)} ` +
          `(ID ${sanitizePromptCell(ids.get(c.id) ?? c.id, 80)})\n` +
          `- Use: ${sanitizePromptCell(c.intendedUse ?? "—", 300)}\n` +
          `- Training data: ${sanitizePromptCell(c.trainingData ?? "—", 300)}\n` +
          `- Eval: ${sanitizePromptCell(c.evaluation ?? "—", 300)}\n` +
          `- Limitations: ${sanitizePromptCell(c.limitations ?? "—", 300)}\n` +
          `- License: ${sanitizePromptCell(c.license ?? "—", 200)}`
      )
      .join("\n\n")
  );
  return [
    {
      id: "card-completeness",
      title: "Model Card Completeness",
      description: "Identify gaps and missing risk disclosures across model cards.",
      prompt:
        buildPreamble(
          "Model Card Builder",
          "It documents each model's intended use, training data, evaluation, limitations, and license."
        ) +
        `## Cards\n\n${body}\n${latestNote(latest.length, data.items.length, "cards")}` +
        context +
        `\n## Questions\n\n` +
        `Name each card by its model and ID.\n\n` +
        `1. Which cards are missing critical information (esp. limitations / biases)?\n` +
        `2. Are intended-use statements specific enough to prevent misuse?\n` +
        `3. Are licenses commercially compatible with our use case?\n` +
        `4. Recommend additional sections for higher-risk models.\n` +
        `5. Draft missing 'Limitations' text for any card that lacks it.`,
    },
  ];
}
