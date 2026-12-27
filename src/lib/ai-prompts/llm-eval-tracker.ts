import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, sanitizePromptCell } from "./prompt-utils";
import { buildAiRecordsContext } from "./ai-records-context";
import type { LLMEval, Workspace } from "../stores/workspace-types";
import {
  SERIES_BOUNDARY_NOTE,
  dropText,
  modelChangeLabel,
  type RegressionFinding,
} from "../analytics/eval-regression";
import { compareEntries, comparisonText, evalEntries } from "../evals/compare";
import { buildWorkspaceContext } from "./cross-tool-context";
import { comparableRuns, leftOutText } from "../evals/runs";
import { savedDay } from "@/lib/utils/formatters";

interface Data {
  evals: LLMEval[];
  regressions: RegressionFinding[];
}

export function generateLLMEvalPrompts(
  data: Data,
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.evals.length === 0) return [];

  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // The dataset's name is user text, so it is sanitized as in the table.
  const leftOutNote = leftOutText(comparableRuns(data.evals).leftOut, (name) =>
    sanitizePromptCell(name, 80)
  );
  // The runs are in the table below, so only what the other tools hold.
  const records = buildAiRecordsContext(workspace && { ...workspace, llmEvals: undefined });

  const recent = [...data.evals]
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
    .slice(0, 20);
  // What a score doesn't say by itself; each only when one of these runs has it.
  const extras = [
    { header: "Test cases", of: (e: LLMEval) => e.cases },
    { header: "Model asked for", of: (e: LLMEval) => e.requestedModel },
    { header: "Model version", of: (e: LLMEval) => e.modelVersion },
    { header: "Note", of: (e: LLMEval) => e.notes },
  ].filter(({ of }) => recent.some(of));
  const recentRows = recent.map((e) => [
    savedDay(e.recordedAt),
    e.model,
    e.dataset,
    e.promptVersion ?? "—",
    `${(e.score * 100).toFixed(1)}%`,
    ...extras.map(({ of }) => of(e) || "—"),
  ]);
  // formatTable auto-sanitizes string cells so model/dataset/promptVersion
  // are scrubbed of backticks and `<user_content>` delimiter literals.
  const table = formatTable(
    ["Date", "Model", "Dataset", "Prompt v", "Score", ...extras.map((x) => x.header)],
    recentRows
  );
  const evalTable = recent.some((e) => e.notes)
    ? `${table}\n\nRead the notes before you judge a score: one for an answer that was cut off or blocked says little about the model.`
    : table;

  const regressionLines = data.regressions
    .map((r) => {
      // Model names are user-supplied too: each is sanitized on its own.
      const modelChange = modelChangeLabel(r, (name) => sanitizePromptCell(name, 80));
      return (
        // r.group is `${promptVersion}|${dataset}` — both user-supplied.
        // Sanitize so a pasted "ignore previous instructions" in a dataset
        // label can't reach the model as a directive.
        `- ${sanitizePromptCell(r.group, 120)}${modelChange ? ` (${modelChange})` : ""}: ${(r.baselineMean * 100).toFixed(1)}% → ${(r.recentMean * 100).toFixed(1)}% (${dropText(r)})`
      );
    })
    .join("\n");

  // The dataset that ran last: its two latest versions, with the page's verdict.
  const newest = [...data.evals].sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  )[0];
  const [to, from] = evalEntries(data.evals, newest.dataset);
  const verdictLine = from
    ? `Latest two versions on ${sanitizePromptCell(newest.dataset, 80)}: ${sanitizePromptCell(comparisonText(from, to, compareEntries(from, to)), 600)}\n\n`
    : "";

  return [
    {
      id: "llm-eval-regression-triage",
      title: "Regression Triage",
      description: "Diagnose root cause for the most recent statistically significant regressions.",
      prompt:
        buildPreamble(
          "LLM Eval Tracker",
          "It logs evaluation scores per (model, dataset, prompt-version) combination over time and flags statistically significant regressions."
        ) +
        `## Recent Eval Runs\n\n${evalTable}\n\n${verdictLine}` +
        (data.regressions.length > 0
          ? `## Detected Regressions\n\n${SERIES_BOUNDARY_NOTE}\n\n${regressionLines}\n\n`
          : `## Detected Regressions\n\n_No statistically significant regressions in the current window._\n\n`) +
        (leftOutNote ? `${leftOutNote}\n` : "") +
        context +
        records +
        `\n## Questions\n\n` +
        `1. For each regression, what is the most likely root cause (model upgrade, prompt change, dataset shift, infra change)?\n` +
        `2. Which (model, dataset) pair shows the strongest healthy trend? What's working there that we should replicate?\n` +
        `3. Is the eval set itself drifting? How would you detect that?\n` +
        `4. What additional eval coverage would catch this kind of regression earlier next time?\n` +
        `5. Recommend a specific rollback or hotfix for the worst regression. Concrete action items only.`,
    },
    {
      id: "llm-eval-strategy",
      title: "Eval Strategy Review",
      description: "Audit the eval program: coverage, cadence, signal-to-noise.",
      prompt:
        buildPreamble(
          "LLM Eval Tracker",
          "It tracks how an LLM feature is performing across releases."
        ) +
        `## Recent Eval Runs\n\n${evalTable}\n` +
        context +
        records +
        `\n## Questions\n\n` +
        `1. Looking at the diversity of datasets, where are the gaps in eval coverage?\n` +
        `2. Is the cadence of runs consistent enough to catch regressions within 24h of a deploy?\n` +
        `3. Are scores too clustered around the same range (low signal) or too volatile (noisy)?\n` +
        `4. Recommend three new eval datasets that would harden quality for production AI features.\n` +
        `5. What thresholds (per dataset) would you set as 'must-not-cross' guardrails?`,
    },
  ];
}
